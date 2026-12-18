# PostgreSQL 논리 ERD

회원 테이블은 없다. 다음은 구현할 제약이며 현재 DB에 적용한 마이그레이션이 아니다.

```mermaid
erDiagram
  CASES ||--|{ FACTS : contains
  FACTS ||--|{ QUESTION_FORMS : phrasing
  CASES ||--|{ ANSWERS : offers
  CASES ||--|| SOLUTIONS : has
  ANSWERS ||--o| SOLUTIONS : identifies
  CASES ||--o{ GAME_RESULTS : version_pinned
  GAME_RESULTS ||--|{ PLAYER_RESULTS : seats
  GAME_RESULTS o|--o| GAME_RESULTS : rematch
```

모든 시각은 timestamptz UTC이며 도메인 경계에서 정수 ms로 변환한다. C는 (case_id text, version bigint>0) 복합키다. ID는 API와 같은 형식을 사용한다.

|테이블|키·필드·무결성|조회 인덱스·보존 기본안|
|---|---|---|
|cases|PK C, title, description, category, image_path, image_sha256, status, approved_at, review_digest. 승인 버전 불변.|status와 C, 승인 취소 시 신규 선별 제외. 참조 버전 물리 삭제 금지.|
|facts|PK (C,fact_id), FK C, question, reply, type. YES·NO·IRRELEVANT. 내부 분류는 사건 스키마에 맞춘다.|C별 최소 9개, KEY_EVIDENCE 정확히 2개. 핵심은 YES 또는 NO다. 사진·근거 모순은 사람 검수.|
|question_forms|PK (C,normalized_form), FK (C,fact_id) → facts. 표준 질문과 검수한 유사 표현을 함께 적재한다. 대표 여부와 승인된 중립 분류 설명은 비공개로 관리한다.|사실당 대표 1개와 유사 표현 1개 이상. NFC·공백 정규화 후 사건 버전 내 중복 금지. 사용자 원문이나 미검수 모델 결과는 적재하지 않는다.|
|answers|PK (C,answer_id), FK C, text, UNIQUE(C,text).|버전별 3개.|
|solutions|PK·FK C, correct_answer_id, explanation. FK (C,correct_answer_id) → answers.|핵심 목록은 facts에서 파생해 중복 관리하지 않는다.|
|game_results|PK game_id uuid, FK C, mode, started_at, ended_at, reason ALL_COMPLETED, winner A/B/SHARED_FIRST/NONE, digest, previous_game_id nullable UNIQUE FK self ON DELETE SET NULL.|ended_at, (case_id,version,ended_at). 원시 30일.|
|player_results|PK (game_id,seat) FK game_id, seat A/B, grade, question_count 0~9, used_turns 0~10, elapsed_ms nullable. 등급별 범위는 결과 계약과 동일.|정확히 두 행. 개인 식별자 없음. 부모와 함께 삭제.|
|analytics_events|PK event_id uuid, name, occurred_at, v, source, visit_id, room_id/ticket_id/game_id/seat 등 이벤트별 허용 열만. FK 없이 지연 도착 허용.|(name,occurred_at), (game_id,seat), (ticket_id,name). 원시 30일.|
|daily_statistics|PK (kst_date,metric,dimension), numerator, denominator, refreshed_at.|KST 일별 재계산 upsert, 비식별 집계 12개월 후 삭제.|

**저장 단위** 한 트랜잭션에서 game_id UNIQUE에 INSERT ON CONFLICT DO NOTHING, 새 행이면 player_results 둘을 삽입한다. 충돌이면 기존 digest(게임 ID·사건 버전·결과·좌석 정렬·시각의 정규형 SHA-256)와 두 행을 비교한다. 다르면 무결성 사고로 중단한다. 재대결 부모가 아직 미저장이면 자식은 재시도 큐에 남긴다. PG 확인 전 Redis를 정리하지 않는다. FK가 끊기지 않게 부모 보존 만료 시 재대결 관계만 제거한다.

운영 DB 후보는 Supabase PostgreSQL이다. Spring 서버 전용 비공개 스키마로 제한하고 브라우저에서 Data API·Realtime으로 우회 조회할 수 없게 차단·검증한다. 로컬은 Compose의 PostgreSQL을 사용한다. 운영 DB는 스키마 소유자와 앱 역할을 분리하고 버전 마이그레이션을 사전 검증한다. JPA 자동 DDL은 끈다. 이미지 파일 자체는 정적 호스팅에만 둔다. 일별 집계는 이벤트와 결과를 직접 다대다 조인하지 않고 먼저 단위별로 축소한다. 보존 기간과 적법성은 소유자 검토 대상이다.
