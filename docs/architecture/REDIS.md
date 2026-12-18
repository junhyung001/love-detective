# Redis 단일 인스턴스 · 키와 복구

키는 환경별 분리 인스턴스에서 `ld:v1:`로 시작한다. g는 내부 게스트 UUID, r은 방, t는 티켓, m은 게임, s는 A/B다. 인증용 난수는 원문으로 저장하지 않는다. TTL은 청소 수단이다. 비즈니스 만기는 저장된 절대 시각과 작업자·접근 시 검사를 사용한다.

|접미사|자료형과 값|작성 주체·수명|
|---|---|---|
|`session:<tokenDigest>`|Hash g, csrfDigest/재발급 재료, expiresAt|session, 인증 토큰 수명 24h. 잔여 15분부터 갱신한다. 진행 중에는 같은 게스트와 좌석을 유지하며 경기 종료와 분리한다.|
|`guest:<g>`|Hash activity, t/r/m, seat, revision, generation, offlineAt, leaseUntil, visitId, lastActiveAt|application, 세션 만료+15분. 연결과 활동 역참조.|
|`connections:<g>`|ZSet socketId → leaseUntil|session, 10초 하트비트로 30초 임대. 마지막 소켓 만료/소실부터 유예. 만료 멤버는 명시 정리.|
|queue, queueDue|ZSet t → FIFO 순번 / 만료 ms|matching, 전역 키 TTL 없음. 활동과 동시 ZREM. `seq` INCR로 순번 부여.|
|`ticket:<t>`|Hash g, createdAt, expiresAt, epoch, outcome|matching, 60초 유효, 종료 후 10분 정리.|
|`code:<6 digits>`|String r|room, 생성 시 SET NX PX 300000, 시작/닫기 시 r 일치 확인 후 삭제. 충돌은 새 난수 최대 5회 재시도.|
|`room:<r>`|Hash mode, status, A/B guest, code, m, lobbyDue, rematchDue, votes|room, 활성 영속. 종료·해제 뒤 10분 TTL.|
|`game:<m>`|Hash r, mode, caseId/version, allowedAnswers, privateKeyIds, correctAnswerId, start, dictionaryVersion, profile, modeEpoch, questionMode, state, reason, previousGameId|game, 활성 TTL 없음. 종료 후 아래 묶음 정책.|
|`player:<m>:<s>, found:<m>:<s>`|Hash g, stage, grade, usedTurns, submittedAt, choice, selectedIds, detached / ZSet factId → 최초 질문 순번|game, 게임과 같은 수명. 과거 방에 있던 사실만으로 다른 경기 결과를 읽지 못하도록 m마다 해당 g를 비교한다.|
|`question:<m>:<s>`|Hash requestId, nonce, gameVersion, modeEpoch, leaseUntil|질문 처리 예약 1건. 제한된 요청 처리 시간 뒤 만료. 턴·경기 수명과 독립이다.|
|`form:<case>:<version>:<rules>:ko:<digest>`|String 승인된 factId|질문 사전, 검수 표현의 HMAC 키. 활성 사전 중 일부만 캐싱하며 만료·명시 정리 시 로컬 승인본 재조회. 개인 기록과 독립이다.|
|`admission`|Hash profile, gate, epoch, reason|전역. TTL 없음. 초기 미검증과 복구 불명은 PAUSED다. 승인한 배포 구성(DICTIONARY 또는 HYBRID)을 고정한다. 정상화 후 epoch를 되돌리지 않는다.|
|`quota:<project>:<window>`|분당 요청·입력 토큰 예약과 일일 건수|실호출 전 원자 검사, 분·일 창 종료 뒤 정리. 무료 범위 불명 시 외부 요청 차단.|
|due|ZSet kind:id:generation → 절대 처리 ms|application, 만기·연결·청소 일정. 유효 버전 검증 뒤 제거.|
|`request:<g>:<uuid>`|Hash 서버 비밀키 기반 HMAC 지문과 최소 영수증(자원 ID, 처리 중·성공·실패 코드)|application, 15분. 응답 원문·잠긴 데이터 없음.|
|`result:<m>, pending`|Hash 불변 결과, 내부 참여자, digest, status, attempt / ZSet m → 재시도 ms|game, 종료와 동시에 생성. PG 확인 전 TTL 없음.|
|`limit:<scope>:<digest>`|String counter|session, 창 만료와 함께 폐기. 단기 일방향 키.|

## 질문을 처리하는 두 번의 짧은 전이

1. 인증·좌석·INVESTIGATING·ZCARD < 9·요청 지문을 확인하고 nonce와 처리 중 영수증을 동시에 기록한다. 동일 키의 처리 중 재시도는 409 STATE_CONFLICT로 상태 재조회를 안내하며 두 번째 분류를 시작하지 않는다. 이미 성공한 같은 요청의 영수증은 FINAL_ONLY에서도 먼저 처리한다. 분류 실패·예약 만료 뒤에는 실패 코드만 보관해 같은 키로 다시 호출하지 않는다. 작업자 유실 시에도 만료된 예약과 처리 중 영수증을 비교해 해당 키를 닫는다. 종료된 판에 새 명령은 허용하지 않는다.
2. 모델이나 DB를 기다리는 동안 Lua·DB 트랜잭션·락을 점유하지 않는다. 실제 외부 전송 직전 필요한 무료량을 별도 원자 연산으로 확보하고 불명확한 전송량은 소비로 계산한다. 원문과 모델 결과는 영수증에도 넣지 않는다.
3. 완료 Lua는 gameId·참여자·인증·상태·nonce·버전·예약 만기와 분류 출처를 확인한다. 세대가 바뀌면 외부 결과를 거부한다. 제출·이탈·유예 또는 예약 만료가 앞선 좌석의 늦은 응답은 무효다. 실패 시 일치하는 예약만 풀고 이미 확보한 턴을 건드리지 않는다. 성공 시 새 사실 추가·턴·단계·영수증·자기 revision과 예약 해제를 하나로 확정한다. 기존 사실이면 기록과 revision은 그대로 둔다. 미확정 질문에 대한 자동 API 재시도 금지.
4. 외부 장애 시 admission 세대를 증가시키고 PAUSED를 기록한다. 이전 세대의 티켓은 재개 후에도 소비할 수 없다. 티켓에 등록 세대를 저장한다. 모든 시작·동의·랜덤 페어링 전이가 같은 게이트를 다시 검사한다. 활성 게임은 epoch 불일치만으로도 즉시 로컬로 제한하고 좌석별 모드 변경을 한 번 전달한다. 전체 키를 한 번에 순회하지 않는다.

## 원자성과 복구 계약

- 쓰기마다 게스트·활동·소켓·게임 버전·객체별 만기·권한·중복을 검사한다. 같은 키·정규화 본문·동일 메서드 및 경로로 성공한 명령은 효과 없이 최신 본인 상태를 돌려준다. 다른 지문은 IDEMPOTENCY_CONFLICT. 만료 후 클라이언트는 오래된 명령 재전송 금지. 자연 제약(티켓, 현재 방, 개인 종료 단계, 이미 얻은 사실, 종료 상태)은 독립 적용한다.
- Lua는 롤백 엔진이 아니다. 자료형·한도·모든 분기를 쓰기 전에 검사하고 명령 수를 제한한다. 같은 factId는 기존 기록을 사용한다. 새 사실은 확정 직전에도 INVESTIGATING과 ZCARD < 9를 검사하고 ZADD NX가 1일 때만 1턴을 더한다. 질문 수는 ZCARD로 얻고 9이면 FINAL_ONLY로 바꾼다. 매칭은 최다 32개 후보만 보고 유효 티켓을 두 게스트의 활동과 함께 제거한다. 청소도 1초 간격 최대 64개씩 처리하고 밀린 작업은 다음 주기로 이월한다. 매칭 큐 전체 순회·KEYS 금지.
- 개인 종료 Lua는 제출·포기·이탈·단절 만료 중 한 번만 COMPLETED로 바꾸고 예약을 무효화한다. 제출은 ZCARD + 1턴, 포기는 9회·10턴, 이탈·단절은 ZCARD만 사용한다. 제출 후 이탈은 detached와 현재 활동 연결만 바꾼다. 종료된 개인 등급은 덮어쓰지 않는다. 한 좌석이라도 미완료면 결과·pending을 만들지 않고 남은 좌석은 계속 진행한다.
- 같은 Lua에서 두 좌석이 모두 COMPLETED이고 게임이 ACTIVE일 때만 불변 결과·pending·방 전이·일치하는 활동의 revision을 한 번 기록한다. 매 작업은 결과를 읽어 [PG 트랜잭션](ERD.md)을 시도한다. 응답 유실과 중복 워커에도 같은 digest와 두 좌석 확인 뒤에만 STORED로 바꾸고 ZREM한다. 실패 시 1, 2, 4, … 최대 60초 + jitter로 계속 재시도한다. 60초 초과 시 경보와 새 게임 차단. 저장된 게임·개인·발견·결과는 확인 후 10분 TTL, 방 종료는 결과와 별도다. 오래된 게임 청소가 새 활동 역참조를 지우지 않게 m을 비교한다.
- Redis AOF everysec와 noeviction 후보. 쓰기 전 여유를 감시한다. 사용량 75%면 신규 입장·게임을 멈추고 종료·저장 공간을 확보한다. OOM·스크립트 오류 시 fail closed, 손상된 묶음을 정상으로 간주하지 않는다. 전역 인덱스는 복구 시 점진 SCAN으로 원본과 대조한다.
- Spring 재시작 시 신규 진입을 막고 pending·만기·세대·큐를 재검사한다. STOMP 연결 복원이 필요하다. 이미 시작된 유예는 연장하지 않는다. 남은 임대 만료부터 15초 뒤 미종료 좌석만 개인 실패, 연결 중 경과 시간만으로 게임을 끝내지 않는다. DB 미연결 시 새 판 차단, 캐시가 살아 있는 판만 계속 진행한다. 결과 공개에 필요한 버전이 없으면 503으로 재시도한다.
- Redis 복구 후 PG 확정 결과가 같은 m에 있으면 재판정하지 않고 확정본으로 닫는다. 불명확한 AOF 꼬리 유실 또는 불완전한 활성 묶음은 강제 승패 없이 무효·소속 해제·재입장 안내. PG 없는 미저장 결과의 완전 유실은 복구를 보장하지 못한다. 유실 허용 승인 전 출시 금지.

근거는 [Redis 스크립트 격리](https://redis.io/docs/latest/develop/programmability/eval-intro/)와 [AOF 내구성](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)이다. Redis와 PG 사이 원자성은 없다.
