# 인터페이스 v1

기준은 [OpenAPI](openapi.yaml), [AsyncAPI](asyncapi.yaml), [사건](case.schema.json), [행동 이벤트](analytics.schema.json)다. [판정](../product/GAME_RULES.md)과 [상태 전이](../architecture/STATE.md)를 함께 변경한다. 아직 실행 API는 없다.

## REST

운영 주소 예시는 `https://api.example.test/v1`이다. JSON, UTF-8, UUID, UTC epoch 밀리초, 추가 필드 거부가 기본이다. 요청 경로에 게스트 ID를 넣지 않는다. 결과를 제외한 본인 상태는 GET /state 한 번으로 복구한다. POST /session은 X-Love-Client: web-v1로 세션을 개설/복원하고 CSRF 토큰과 상태를 돌려준다. 쿠키가 유효하면 같은 세션을 유지한다. 토큰은 탭 메모리에만 둔다. 인증 토큰의 24시간 수명과 경기 지속 시간은 독립이다. 발급·복원 응답에 sessionExpiresAtMs를 준다. 만료 15분 전부터 유효한 쿠키로 POST /session을 재호출해 서버가 동일 게스트와 좌석을 유지한 채 새 토큰과 CSRF를 발급한다. 갱신을 직렬화하고 새 소켓 연결을 확인한 뒤 이전 세대를 무효화한다. 이미 만료된 자격으로 기존 좌석을 탈취할 수 없다.

- 상태 변경은 HTTPS만 사용한다. POST /session 이외 쓰기는 세션 쿠키·CSRF·UUID Idempotency-Key 필수. 유실 시 동일 키와 본문으로 최대 15분 내 재전송한다. 서버는 동일 효과의 최신 스냅샷을 반환한다. 상태가 이미 앞서 갔다면 현재 상태를 따른다. 키 충돌은 409. 명령 불명 시 새 키로 반복하지 않는다.
- 생성·코드 입장 → ROOM, 매칭 → QUEUED 또는 PLAYING, 시작 → PLAYING, 제출·최종 포기 → PLAYING 또는 FINISHED다. 한 사람만 끝났다면 상대는 계속 PLAYING이다. 질문은 본인 self.history의 새 항목으로 확인하며 같은 사실을 재확인하면 이전 상태를 유지한다. FINISHED에서 GET /games/{gameId}/result를 요청한다. rematchUntilMs가 null이면 이탈·단절 유예 만료 등으로 재대결할 수 없다. 화면을 열기 전 상대가 퇴장해도 본인의 FINISHED는 종료 후 30초까지 유지한다. 저장 완료 뒤 10분의 Redis 보존 기간 중에는 참여 세션으로 결과를 다시 조회할 수 있다. 보존이 끝나면 404로 처리한다. 이유와 등급은 종료 후에만 전송한다.
- leave는 현재 방의 gameId(대기는 null)를 함께 검사한다. 오래된 탭의 이탈로 새 판을 종료시키지 않는다. 경기 중 명시적 이탈은 현재 gameId와 일치해야 한다. 제출 전에는 LEFT로 본인만 실패한다. 제출이 확정된 뒤에는 원래 판정을 유지한다. 취소는 ticketId, 재대결은 직전 gameId로 범위를 묶는다. 401은 재인증, 409는 상태 재조회, 429는 Retry-After 대기, 저장소 UNAVAILABLE은 쓰기 중단과 복구 안내다.
- 모든 응답에 Cache-Control: private, no-store를 설정한다. 요청·응답 예시는 tests/fixtures/messages.json에 있다. 테스트 전용 가상 값이다. 이미지 URL은 승인 경로만 사용한다. 선택지에는 정답 표시가 없다.

## WebSocket · STOMP 1.2

1. 세션 발급 후 `wss://api.example.test/ws`에 쿠키와 Origin을 실어 연결한다. CONNECT 헤더에 accept-version 1.2, heart-beat 10000,10000과 X-CSRF-Token을 전달한다. login/passcode, 쿼리 인증은 무시하지 않고 거부한다.
2. CONNECTED 후 `/user/queue/events` 하나만 SUBSCRIBE(id: live, ack: auto)하고 즉시 GET /state 한다. 추가로 첫 동기화 후 2초에 한 번, 그 뒤 활동 중 10초마다, 탭 복귀·모드 변경·재접속 시 다시 읽어 구독 경계의 유실을 보정한다. 연결 장애 시 1/2/4/8초 상한과 지터로 재연결, 중간에 쓰기를 멈춘다.
3. 서버 시점 AsyncAPI 3.1 send는 STOMP MESSAGE의 JSON 본문이다. 이벤트명은 `영역.과거형.v1`, 하위 호환 불가 변경은 새 버전. 분기별 신호는 아래와 같다. 하나의 명령으로 여러 상태가 바뀌면 가장 진전된 신호 하나를 받으면 된다.
4. 수신자별 revision은 가시 상태 변경 때만 증가한다. eventId 중복과 적용한 revision 이하는 버린다. 신호 자체로 revision을 적용하지 않는다. 가장 높은 알림 버전까지 GET /state를 병합 재시도한다. 세션 교체 시 기준을 지운다. STOMP 순서와 전달은 보장하지 않는다.
5. 인증·권한 위반은 STOMP ERROR에 짧은 코드와 traceId만 제공한 뒤 종료한다. 처리 전 연결 거부는 HTTP 401/403이다. 정상 명령 오류는 REST에서만 받는다.

|신호|원인|
|---|---|
|room.changed.v1|방 생성·참여·이탈·닫기|
|presence.changed.v1|연결 유예·복구|
|matching.changed.v1|대기·취소·만료|
|matching.completed.v1|랜덤 성사와 시작|
|game.started.v1|친구 게임 또는 재대결 시작|
|game.answered.v1|새 사실 확정 후 질문한 좌석에만 발행. 상대 revision도 변경하지 않는다.|
|game.restricted.v1|무료 분류 장애·한도 시 양측 LOCAL_ONLY 전환. 전환당 1회, 질문 내역 없음|
|player.completed.v1|한 좌석의 입력 종료. 원인·등급·시도 횟수 없이 해당 판에 남아 있는 두 좌석의 상태만 갱신|
|game.finished.v1|두 좌석이 모두 종료. 남아 있는 참여자에게 결과 조회를 알림|
|rematch.changed.v1|재대결 의사 변경|

## 오류

`{"code":"TURNS_EXHAUSTED","traceId":"123e4567-e89b-42d3-a456-426614174000"}` 형태다. 문구는 클라이언트가 매핑한다. 스택·요청 본문·정답·실패한 증거 ID는 반환하지 않는다.

|HTTP|code|의미|
|---|---|---|
|400|INVALID_REQUEST|형식·범위·필수값 오류|
|401|SESSION_REQUIRED|만료 또는 인증 실패|
|403|FORBIDDEN|Origin, CSRF, 방장 권한|
|404|NOT_FOUND|잘못된 코드, 없는 자원, 비참여|
|409|STATE_CONFLICT, TURNS_EXHAUSTED, ALREADY_COMPLETED, GAME_CLOSED, IDEMPOTENCY_CONFLICT|정원·단계 위반, 9회 질문 소진, 개인 종료 후 입력, 경기 종료, 멱등 키 충돌 등|
|422|INVALID_SELECTION|선택지·증거 불일치|
|422|QUESTION_REJECTED, QUESTION_UNRESOLVED|복합·직접 정답 요청 등 규칙 위반 또는 승인된 사실로 분류 불가. 새 정보 없음|
|429|RATE_LIMITED|헤더 Retry-After 초 단위|
|500|INTERNAL_ERROR|예기치 못한 실패|
|503|QUESTION_UNAVAILABLE|진행 중 로컬로 처리할 수 없는 질문. 턴 불변, 자동 재호출 금지|
|503|MATCH_START_PAUSED|신규 게임 시작·랜덤 매칭·재대결 중단. 기존 경기·제출은 유지|
|503|UNAVAILABLE|연결·저장 장애, 신규 진입 중단|

표준 참고 [OpenAPI 3.1](https://spec.openapis.org/oas/v3.1.0.html), [AsyncAPI 3](https://www.asyncapi.com/docs/reference/specification/v3.0.0).

## 개인 질문 계약

미출시 v1 초안의 좌표 요청을 `POST /games/{gameId}/questions`로 교체했다. 기존 좌표 경로·공개 진행 신호·기간 만료 결과는 제공하지 않는다. 프런트와 서버의 DTO 기준은 OpenAPI다. 현재 양측 셸에 서비스 DTO는 없다.

|방향|허용 정보와 처리|
|---|---|
|입력|`{"question":"오늘 찍은 사진인가요?"}` 한 필드. 1~160 유니코드 문자, 공백 전용·제어 문자·줄바꿈 거부. 4KiB 본문 한도도 적용한다. URL·STOMP·분석에 원문을 넣지 않는다.|
|성공|200 개인 State. PLAYING의 `self.history`에는 처음 확정한 순서로 `factId, question, reply`만 보인다. question은 표준 문장이다. reply는 YES·NO·IRRELEVANT다. 동일 사실을 다른 표현으로 물어도 history와 단계를 유지한다. 이미 확인한 내용은 로컬 기록에서 다시 읽는다.|
|상대|진행 중 `opponent`에는 connected·completed만 있다. 질문 횟수·답·요청 시각은 비공개다. 개인 변경으로 상대에게 알림을 보내거나 상대 revision을 증가시키지 않는다.|
|상태|`questionMode`는 HYBRID 또는 LOCAL_ONLY다. 남은 경기 시간·deadline 필드는 없다. startedAtMs는 경과 시간 표시용이다. self.stage는 INVESTIGATING(기록 0~8개), FINAL_ONLY(9개), COMPLETED(개인 종료) 중 하나다. 오류로 전환 신호를 놓치면 GET /state를 다시 읽는다.|
|제출|`POST /games/{gameId}/submissions`의 answerId는 공개 결론 3개 중 하나, evidenceIds는 내 history에 있는 서로 다른 factId 1~2개다. 제출 1회가 추가 1턴이다. FINAL_ONLY에서만 대안으로 `{"giveUp":true}`를 단독 전송할 수 있다. 오답과 포기도 본인만 COMPLETED다. 정답 여부를 받지 않는다.|
|결과|참여자만 종료 후 correctAnswerId·keyFactIds·explanation과 두 좌석의 grade·questionCount·usedTurns·elapsedMs, winner와 reason을 확인한다. 상대가 고른 결론·근거, 질문 내역이나 미공개 사실 문장은 제공하지 않는다.|

- `400`은 JSON·문자열 범위 오류다. `422`는 형식상 유효하나 규칙에 맞지 않거나 어떤 사실인지 결정할 수 없는 경우다. 사전 전용으로 시작한 판의 미등록 입력은 QUESTION_UNRESOLVED다. 혼합 판에서 장애로 로컬 전환 후 해결할 수 없는 질문은 `503 QUESTION_UNAVAILABLE`다. 모두 새 사실이나 턴 차감을 발생시키지 않는다. `IRRELEVANT`는 확정된 답이며 처음 얻으면 1턴이다.
- 같은 좌석에 미확정 요청이 있으면 후속 질문은 `409 STATE_CONFLICT`로 거부한다. 같은 멱등 키로 수락된 결과를 다시 보낼 때는 최신 스냅샷만 준다. 재전송할 원문이 남아 있지 않으면 상태를 조회한다. 요청이 유실돼도 브라우저 저장소에 원문을 쓰지 않는다.
- `MATCH_START_PAUSED`는 친구 시작·랜덤 등록·재대결에만 허용한다. 기존 대기 티켓은 서버에서 취소하고 matching.changed.v1로 IDLE 재조회를 알린다. 대기 중인 친구 방은 시작 불가 상태에서 기존 로비 만기까지 유지한다. 등록과 매칭 확정 양쪽에서 시작 가능 여부를 검사한다.
- [내부 분류 계약](classifier.schema.json)은 HTTP·STOMP 공개 DTO와 분리한다. 검증된 질문 텍스트인지, 선택한 번호가 요청 후보에 속하는지, 개인 소유 증거인지, history의 ID가 유일하고 상태와 일치하는지는 서버가 검사한다. JSON Schema만으로 보장하지 않는다.

## 개인 종료와 결과 경계

- 서버는 INVESTIGATING에서 새 사실을 최대 9개까지 확정한다. FINAL_ONLY에서 질문 API를 다시 호출하면 `409 TURNS_EXHAUSTED`다. 첫 사실 전에는 최종 답안을 제출할 수 없고 9회 전에는 포기 명령을 쓸 수 없다(`409 STATE_CONFLICT`). 잘못된 증거는 `422 INVALID_SELECTION`이다. 이미 COMPLETED인 좌석의 새 입력은 `409 ALREADY_COMPLETED`, 경기 종료 후에는 `409 GAME_CLOSED`다. 성공한 동일 요청의 재전송은 멱등 영수증을 먼저 확인한다.
- 한쪽만 끝나면 남은 양측의 activity는 PLAYING이고 자기 단계와 상대 completed만 바뀐다. 이탈한 본인의 activity는 IDLE이다. 이후 새 경기 활동을 이전 판의 종료 알림이 덮어쓸 수 없다. 등급과 제출 여부를 신호 이름으로 구분하지 않는다. 진행 중 결과 요청은 참여자에게 409 STATE_CONFLICT, 비참여자에게 404 NOT_FOUND다.
- 두 개인 종료가 모여 `ALL_COMPLETED`가 된 결과만 조회한다. `winner`는 A, B, SHARED_FIRST(두 정답자의 턴 동수), NONE(양측 실패) 중 하나다. [개인 결과표](../product/GAME_RULES.md)에 따라 제출은 질문 수 + 1턴이고 GAVE_UP은 9회·10턴, LEFT·DISCONNECTED는 종료 시점의 질문 수와 사용 턴이 같다. 제출하지 않은 좌석의 elapsedMs는 null이다. 제출 확정 후 연결이 끊기거나 나가면 기존 제출분을 그대로 쓴다. 스키마는 개인 필드 조합과 승자 자격을 검사한다. 두 사람의 턴 대소 비교는 서버의 책임이다. CI에서는 고정 표본의 순서와 동률을 검사한다.
