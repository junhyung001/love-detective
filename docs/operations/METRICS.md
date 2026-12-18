# 측정 설계 · 출시 전 구현 대상

## 측정 경로

Micrometer JVM/HTTP와 앱 계측 → loopback Actuator Prometheus → Alloy 후보(30초 수집) → Grafana Cloud. 호스트 CPU·MemAvailable·디스크는 Alloy OS exporter, Redis used_memory·maxmemory·evicted_keys는 Redis exporter 통합을 사용한다. 수집기 RSS도 잰다. 외부 접근은 발신만 허용한다. [분석 이벤트](../contracts/analytics.schema.json)는 실시간 메시지와 별도다. 서버 원장은 PG, 일별 합계는 daily_statistics로 재생성한다. 집계 결과만 정해진 차원의 지표로 노출한다. Grafana에서 운영 DB를 직접 공개 조회하지 않는다.

### Grafana 대시보드 사양

단위와 목표명은 구현 전 제안이다. 실제 scrape의 이름·버킷을 확인한 뒤 적용한다. 지연은 histogram을 활성화한 경로로 제한한다. 기술 보드는 최근 1시간/30초 갱신, 업무 보드는 KST 전일과 지난 7일/일 단위다.

|패널|데이터·집계|판단과 조치|
|---|---|---|
|요청량·오류|`sum(rate(http_server_requests_seconds_count[5m]))`, status=~"5.." 비율|5분간 0.5% 이상이면 표본 수와 배포 SHA 확인|
|HTTP 지연|`histogram_quantile(0.95,sum by (le,uri)(rate(http_server_requests_seconds_bucket[5m])))`, p50/99도 병기|실제 ID 없는 경로 템플릿. 200ms 초과 5분이면 PG·GC 대조|
|자원|JVM heap 사용/최대, process RSS, OS 가용 메모리·CPU·디스크, Redis used/max·evictions, 수집기 RSS|Redis 75%, 여유 RAM 100MiB 미만 또는 eviction 발생 시 신규 진입 제한|
|실시간|`love_ws_active`, `love_ws_failures_total`, `love_rooms_active`, `love_matching_queue`, `love_matching_wait_seconds_bucket`|단절·실패율과 대기 p95 대조. 고립된 큐·60초 초과 확인|
|질문·캐시|love_questions_total{status}, love_classification_seconds_bucket{status}, love_local_only_games, love_question_errors_total{reason}|경로별 속도·반려율·사전 인식·모드 변경 확인. QUESTION_UNAVAILABLE은 저장 장애와 분리한다.|
|무료 한도|love_model_calls_total, love_model_input_tokens_total, 분당 RPM·TPM와 태평양 시간 일일 사용, love_start_paused|70/90% 경보, 한도 초과 예상 시 전송·시작 차단. 신규 허용 전 잔여 한도 확인.|
|저장·복구|`love_pending_results`, `love_oldest_pending_seconds`, PG 풀 대기·오류|최장 60초 초과 시 신규 게임 차단, 복원 훈련 절차|
|비용·수집|무료 사용량/한도, 전송량, scrape 성공, 마지막 집계 시각|일별 콘솔 대조. 70/90% 경보. 무자료는 0이 아닌 미수집으로 표시|
|사업·플레이|전일 분자와 분모를 `love_daily_count{metric,mode}`로 노출, 비율은 아래 식 사용|전일·7일 분자 합/분모 합, 최소 표본 수 병기. GA4 캠페인은 별도 보고서와 대조|

허용 레이블은 mode, 제한된 status·reason·metric, 경로 템플릿이다. 시각·사건 ID·게스트·게임·티켓·trace ID·질문·사실 ID·캐시 지문은 레이블 금지. 사건별 상세는 PG 집계의 내부 조회로 제한한다. 외부 장기 보존에 의존하지 않는다.

## 이벤트 계약과 지표 분모

v=1, 불변 eventId, occurredAtMs, source, name 및 유형별 열만 허용한다. 서버는 게스트와 분리한 임시 visitId를 첫 접속 또는 30분 무활동 뒤 재발급한다. 재연결은 30분 내 같은 방문, 방문은 사람 수와 다르다. 게임 시작 시 방문을 고정한다. CLIENT의 eventId·visitId는 내부 전송 전 중복 방지용 로컬 난수이며 서버 식별자와 조인하지 않는다.

- SERVER visit_started는 방문당 1회. room_created/room_joined는 방 동작 성공 시, matching_started는 즉시 성사된 요청도 포함해 티켓당 1회. 티켓의 종결 이벤트는 `matching_completed`, `matching_cancelled`, `matching_expired` 중 하나다.
- SERVER game_started는 좌석별 1회. question_answered는 처음 확정한 개인별 사실에 한해 (gameId, seat, usedTurns)로 중복 제거한다. answer_submitted는 수락 시 좌석별 1회다. 전체 종료 시 확정된 등급에 따라 각 좌석에 종결 이벤트 하나만 기록한다. CORRECT·PERFECT·WRONG은 game_completed, GAVE_UP·LEFT·DISCONNECTED는 game_abandoned다. 제출 확정 후 나간 사람은 제출 등급을 유지한다. 진행 중 상대의 실패를 분석 이벤트로 전달하지 않는다. rematch_started는 새 게임당 1회, previousGameId로 연결한다.
- CLIENT page_view(논리 화면, 허용 채널), share_clicked(INVITE/RESULT), donation_clicked(응원 안내 진입)는 동의 후만 사용한다. page_view 자동 중복 발송을 끈다. 외부로는 이벤트명과 허용 분류만 전송한다. URL·프래그먼트·원문 referrer·계좌·사진·토큰·사용자 입력과 내부 ID는 제거한다. SDK가 자동 포함하는 URL·referrer도 홈 경로로 정제해 네트워크에서 확인한다. [GA4 이벤트](https://developers.google.com/analytics/devguides/collection/ga4/events)와 [식별 정보 지침](https://support.google.com/analytics/answer/6366371?hl=en)을 기준으로 검토한다.

|지표|KST 코호트와 식|가설|
|---|---|---|
|방문·시작률|방문 시작일 기준 game_started가 한 번 이상 있는 distinct visitId / distinct visit_started|≥60%|
|완료율|게임 시작일 기준 game_completed 좌석 수 / 시작 좌석 수. 미종료 좌석을 따로 표시하고 완료 전까지 잠정치로 둔다|≥80%|
|재대결률|종료일 기준 30초 내 다음 게임으로 이어진 distinct previousGameId / ALL_COMPLETED 게임 수. 나가기도 분모에 포함|≥30%|
|랜덤 성공률|요청일 기준 MATCHED 티켓 / MATCHED+CANCELLED+EXPIRED 티켓. 미종결은 별도 표시|≥80%|
|사건별 정답률·완벽률|사건·버전별 (PERFECT+CORRECT) 또는 PERFECT / PERFECT+CORRECT+WRONG 좌석. 제출 없는 개인 실패 제외|표본 수 병기|
|질문·소요시간|등급별 questionCount와 usedTurns 각각의 평균·분포, 제출자 elapsedMs 중앙값·p95, 판 길이는 ended_at−started_at|시간은 표시용|
|이탈|LEFT·DISCONNECTED 좌석 / 시작 좌석, 종료 원인별 usedTurns 분포. GAVE_UP은 별도 집계|구간 비교|
|공동 1등·승자 없음|종료일 기준 SHARED_FIRST 또는 NONE인 게임 수 각각 / ALL_COMPLETED 게임 수|두 결과를 분리|
|유입·공유·후원|동의한 채널별 page_view와 클릭 수, 진입 대비 클릭. 실제 입금은 별도 수동 합계|클릭 ≠ 매출|

서버 재전송은 event_id PK와 업무 단위별 중복 제거를 함께 사용한다. 매일 02:00 KST 최근 3일과 그 밖의 늦은 종료로 영향받은 시작일도 재집계, 종료 전 표본과 지연 도착은 잠정치다. 분모 0은 N/A. PG 결과·활동 이벤트 불일치 시 누락률을 함께 표시하고 보정 전 해석을 보류한다. 원시 30일, 비식별 집계 12개월 후보. 분석 실패는 유한 버퍼에서 드롭과 카운터로 격리한다. 수집 범위·동의·보존 승인이 먼저다.

## 질문 경로 품질

- 속도 제한과 형식 검사를 통과하고 한 번만 수락한 논리적 요청을 기준으로 한다. `status`는 EXACT, LOCAL, MODEL, UNKNOWN, UNAVAILABLE, REJECTED 중 하나로 끝낸다. 최초 응답의 경로를 센다. 동일 멱등 재시도는 제외한다. 같은 사실을 다시 물어본 별개 입력은 처리량에는 포함해도 새 question_answered 이벤트를 만들지 않는다.
- 운영의 **로컬 처리율**은 (EXACT + LOCAL) / (EXACT + LOCAL + MODEL + UNKNOWN + UNAVAILABLE)이다. 공급자 실제 호출률은 전송 횟수 / 같은 분모다. 로컬 전환 중의 미해결과 분류 오류는 적중으로 치지 않는다. 0건이면 N/A다. 신규 게임 차단 시간과 당시 활성 좌석도 함께 본다.
- 검수용 **정확 적중률**은 훈련·사전 제작에 쓰지 않은 정답 가능한 표본 중 올바른 사실에 로컬로 연결된 비율이다. **정밀도**는 로컬 연결 표본 중 올바른 비율이다. 미등록·반려 문장을 사실로 연결한 경우도 오탐이다. 최대 목표는 정확 적중률 95%다. 정밀도와 오탐 건수를 따로 보고한다. 운영 처리율만으로 정확도를 추론하지 않는다.
- 경로별 시간·요청 수·토큰·모드 전환·저장 지연은 집계로만 수집한다. 표준 질문·답변·개인 입력·분류 후보·내부 ID는 모니터링 태그와 GA4에 보내지 않는다.
