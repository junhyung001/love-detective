# MVP 전환 계획 · Cloudflare Workers와 Supabase

2026-12-19 KST · [이슈 #5](https://github.com/junhyung001/love-detective/issues/5) · [검토 기준 develop 3ff762a](https://github.com/junhyung001/love-detective/tree/3ff762a69759727279d47ae1e1a986529f4c23e7) · **계획 검토용**

**첫 구현 목표는 두 브라우저에서 같은 사건을 끝까지 푸는 친구 대전 한 판이다.** React는 기존 REST 계약을 사용한다. Cloudflare Worker가 같은 출처의 요청을 연결하고, Supabase Edge Function이 인증과 입력을 검증한다. PostgreSQL 함수가 상태와 결과를 한 트랜잭션에서 확정한다. 이후 랜덤 매칭도 같은 경기 처리 경로에 연결한다.

|결정 상태|범위|
|---|---|
|소유자 결정|React·TypeScript·Vite 유지, Workers 호스팅, Supabase Edge Functions·PostgreSQL RPC·RLS, OpenAPI 우선, **간격 조회 방식**으로 매칭·게임 상태 확인. 초기 Spring 서버·Redis·AWS는 제외한다.|
|승인 요청안|기존 불투명 게스트 쿠키와 12개 REST 작업 유지, 같은 출처의 `/v1`, 2초·5초 조회, 접속 임대 30초와 유예 15초, 비공개 DB 함수, 사전 전용 공개 후보와 아래 비용·장애 기준.|
|이번 변경|이 문서 한 개. 기존 소스, 환경파일, API·테스트·CI, 백로그와 서비스 인프라는 유지한다. 계획 승인과 구현 PR 검수, 외부 환경 생성, 공개 배포 승인은 별개다.|

**출시 판단 요약** · 12월 24일 공개는 조건부다. 1인 작업량을 49~73시간으로 추정한다. 6절의 10분 경기 예시에서 한 판에 약 445회 호출이 발생한다. 첫 검증에서 두 브라우저의 인증 경로, 판당 호출·전송량과 사건 2건의 제작 시간을 재고 7절의 일정을 조정한다.

## 1. 기준선과 전환 범위

기획 입력 `PROJECT_CONTEXT.md` 894줄과 [PRD](../product/PRD.md), [게임 규칙](../product/GAME_RULES.md), [의사결정 기록](ADR.md), [통신 규약](../contracts/PROTOCOL.md)을 대조했다. 초기 입력의 영역 클릭·시간제한·수량 제안보다 이후 결정된 관찰 사진, 자유 질문, 시간 상한 없음, 검수 사건 10건을 우선한다. 실제 운영 게임·기존 사용자 데이터가 있다는 전제는 두지 않는다.

|영역|현재 저장소에서 확인한 것|승인 후 MVP|
|---|---|---|
|화면|[main.tsx](../../frontend/src/main.tsx)는 기동 확인 화면이다. [패키지](../../frontend/package.json)는 React·React DOM 19.3.1, TS 7.0.2, Vite 8.4.2다.|버전과 lockfile 유지. React 상태·reducer와 표준 fetch로 시작한다. 게임 UI, 인증·API 연결은 새 작업이다.|
|서버|[Spring Boot 4.1.3](../../backend/build.gradle)·Java 21의 기동 골격, 런타임 시험 2건. JPA·Redis·WebSocket·Actuator 의존성만 있고 게임 컨트롤러·엔티티·운영 SQL은 없다.|기존 Java 업무 로직 이식 작업은 없다. Edge HTTP 어댑터 한 개, 버전 SQL과 테스트부터 작성한다.|
|상태·복구|[설계](SYSTEM.md)는 Pages → Nginx·Lightsail → Spring·Redis Lua → 결과 PG, 개인 STOMP 알림이다. [Compose](../../compose.yaml)는 로컬 PG 16·Redis 7을 띄운다.|한 PG에서 활동·게임·최종 결과를 관리한다. Redis와 PG 사이의 저장 대기·재처리 절차를 단일 커밋으로 대체한다. 실시간 연결 서버와 Supabase Realtime 구독은 두지 않는다.|
|검증|[하네스](../../Makefile)는 OpenAPI·AsyncAPI와 합성 표본, Redis 증가·PG 중복 키, JAR health, Chromium 셸·이미지, k6 health를 검사한다.|계약·표본은 유지한다. 실제 두 세션, RLS, 동시 RPC, 조회 유실·복구 시험을 추가해야 출시 판단이 가능하다.|
|일정|[기존 계획](../../harness/backlog.yaml) 44개 중 P0 34개·67시간은 12월 18일 시작과 Spring을 전제한다.|12월 19일 현재 남은 작업을 7절에서 다시 묶는다. 기존 일정의 경과를 완료로 집계하지 않는다.|

## 2. 호출 경로와 교체 경계

```mermaid
flowchart LR
  UI["React 화면"] --> S["기능 서비스 · 조회 주기"]
  S --> C["API Client · OpenAPI DTO"]
  C -->|"HTTPS /v1"| W["Cloudflare Worker"]
  W -->|"내부 요청"| E["Edge Function · 인증과 입력 검증"]
  E -->|"TLS · 제한 역할 · RPC"| P[("PostgreSQL · 상태와 판정")]
  W -. "향후 같은 /v1" .-> J["Spring Boot"]
  J -. "기존 RPC 재사용" .-> P
  A["Workers Static Assets"] -->|"앱 · 승인 WebP"| UI
```

1. [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/)가 `frontend/dist`와 공개 승인 WebP만 제공한다. `/v1` 및 `/v1/*`는 선택적으로 Worker 우선 처리한다. SPA 새로고침은 앱으로, 모르는 API는 JSON 404로 끝낸다. 모든 API 응답에 `Cache-Control: private, no-store`를 적용하고 브라우저·CDN에 저장하지 않는다.
2. `features → services → api/client` 방향만 허용한다. 컴포넌트는 유스케이스를 호출한다. 서비스는 상태·탭·재조회·명령 순서를 관리한다. 클라이언트만 URL·쿠키·CSRF·멱등 키·취소·DTO 파싱·오류 처리를 안다. 컴포넌트의 직접 fetch, SDK, 테이블·RPC 명칭, 등급 계산을 검사로 금지한다. 브라우저에 Supabase SDK가 필요 없다.
3. Worker는 허용한 출처·경로·크기와 전달 헤더를 제한하고 응답의 상태 코드, `Set-Cookie`, `Retry-After`, `Cache-Control`을 보존한다. 홈·사진과 같은 호스트에서 `__Host-love`를 사용해 제3자 쿠키에 의존하지 않는다. 초대 코드는 URL fragment를 읽고 즉시 제거한다. Worker는 HTML로 온 상류 오류·타임아웃을 `503 UNAVAILABLE`로 정규화한다. Worker 자체 제한으로 비JSON 응답이 오면 클라이언트는 통신 장애로 처리한다. 리다이렉트를 따라 다른 호스트에 중계 비밀이나 쿠키를 보내지 않는다.
4. Supabase의 [기본 호출 로그](https://supabase.com/docs/guides/functions/logging)에 경로가 남는다. Worker는 고정 함수 경로로 메서드와 본문을 전달하고, 원래 `/v1` 경로는 Worker가 새로 설정한 내부 헤더로만 보낸다. 외부의 같은 이름 헤더와 불필요한 쿠키·쿼리는 버린다. Edge에서 허용 경로·UUID를 다시 해석한다. 양쪽의 URL·헤더·본문 자동 로깅을 점검하고 [Worker 요청 로그](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)에 식별 경로를 남기지 않는다.
5. Edge가 게스트를 검증한 뒤 고정된 작업별 PG 함수만 호출한다. 클라이언트가 함수명이나 사용자 ID를 지정할 수 없다. DB·Deno·PostgREST 오류를 그대로 전달하지 않는다. Worker와 Edge 어디에도 이용자별 영속 상태를 두지 않는다.

### 설정 분리

|위치|승인 후 사용할 이름 예시|규칙|
|---|---|---|
|프런트 공개|`VITE_API_BASE_URL=/v1`|값은 같은 출처의 상대 경로로 검증한다. 누락·외부 URL이면 빌드를 중지한다. [Vite의 공개 변수](https://vite.dev/guide/env-and-mode)는 빌드에 들어간다.|
|Worker 환경|`APP_ORIGIN`, `API_UPSTREAM_BASE`, `API_UPSTREAM_MODE=edge` 또는 `spring`|개발·시험·운영 분리. 고정 HTTPS 대상만 허용하고 사용자 입력으로 대상을 선택하지 않는다. 로컬도 인증 시험은 HTTPS를 쓴다.|
|Worker·Edge만|`GATEWAY_TOKEN`|환경별 별도 난수 비밀값. [Worker Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)와 Edge 비밀 저장소로 전달하고 로그·번들에 남기지 않는다.|
|Edge만|`APP_DATABASE_URL`, `SESSION_KEY`, `REQUEST_HMAC_KEY`, `FORM_HMAC_KEY`|최소 권한 풀 연결과 용도별 키. 실제 값, DB 관리자·서비스 역할 키를 프런트나 저장소에 넣지 않는다.|

루트 `.env.example`에는 이름·공개 예시와 주입 위치만 설명한다. `frontend/.env.example`은 공개값만, Worker·함수의 로컬 비밀은 각각 Git에서 제외한 파일로 분리한다. [기존 env.mjs](../../harness/scripts/env.mjs)는 루트 `.env`에 `LOVE_LOCAL_PASSWORD` 한 줄만 허용한다. 기존 파일을 덮어쓰거나 여러 값을 덧붙이지 않는다. `.dev.vars`, `.wrangler/`, Supabase 로컬 생성물의 추적 차단도 함께 검사한다.

## 3. 계약 우선 구현과 간격 조회

[OpenAPI 3.1](../contracts/openapi.yaml)의 경로·메서드·operationId·DTO·응답 코드를 기준으로 먼저 [양성·음성 표본](../../tests/fixtures/messages.json)과 공급자 공통 HTTP 시험을 고정한다. 그다음 Edge를 구현한다. `servers` 예시는 같은 출처의 `/v1`로 바꾸고 공급자 URL, DB 열, SDK 오류를 공개 규격에서 제외한다. 아래 RPC명은 내부 설계안이며 외부 경로에 노출하지 않는다.

|메서드와 경로 (`/v1` 기준)|operationId|본문 → HTTP 200|내부 RPC와 검수할 동작|
|---|---|---|---|
|POST /session|openSession|없음 → Session|`open_session` · 발급·복원·교체, 쿠키와 CSRF|
|GET /state|readState|없음 → State|`read_state` · 본인 스냅샷·접속 임대|
|POST /rooms|createRoom|없음 → State|`create_room` · 6자리 코드와 호스트|
|POST /rooms/join|joinRoom|Join → State|`join_room` · 선행 0 보존, 타인 한 명만|
|POST /rooms/{roomId}/start|startRoom|없음 → State|`start_room` · 호스트·두 연결·시작 게이트|
|POST /rooms/{roomId}/leave|leaveRoom|Leave → State|`leave_room` · 대기 시 null, 경기 중 현재 gameId 대조|
|POST /matching|enqueue|없음 → State|`enqueue` · 즉시 매칭 또는 대기|
|DELETE /matching/{ticketId}|cancelTicket|없음 → State|`cancel_ticket` · 본인의 현재 티켓만 취소|
|POST /games/{gameId}/questions|askQuestion|Question → State|`begin_question`, `finish_question` · 새 사실만 차감|
|POST /games/{gameId}/submissions|submit|Submission → State|`submit` · 결론·확인한 근거 또는 최종 포기|
|GET /games/{gameId}/result|readResult|없음 → Result|`read_result` · 두 좌석 종료·참가 자격·보존 확인|
|POST /games/{gameId}/rematch|acceptRematch|없음 → State|`accept_rematch` · 양측 동의, 다른 사건과 새 gameId|

- `POST /session`은 `X-Love-Client: web-v1`과 허용 Origin, 읽기는 유효 쿠키, 나머지 쓰기는 쿠키·Origin·`X-CSRF-Token`·UUID `Idempotency-Key`를 요구한다. JSON 4KiB 한도, UUID 경로, UTC 정수 ms, 닫힌 스키마를 유지한다. 클라이언트가 보낸 좌석·등급·시각·승자는 거부한다.
- 모든 작업의 공통 실패는 400 INVALID_REQUEST, 403 FORBIDDEN, 409 상태·멱등 충돌, 429 RATE_LIMITED와 `Retry-After` 초, 500 INTERNAL_ERROR, 503 UNAVAILABLE이다. 세션 발급 외에는 401 SESSION_REQUIRED가 있다. join 및 자원 ID를 받는 작업은 비참여·없는 자원 모두 404 NOT_FOUND다.
- 질문 422는 QUESTION_REJECTED 또는 QUESTION_UNRESOLVED, 제출 422는 INVALID_SELECTION이다. 9회 후 새 질문은 409 TURNS_EXHAUSTED, 개인 종료는 ALREADY_COMPLETED, 경기 종료는 GAME_CLOSED다. 시작·대기 등록·재대결의 503은 MATCH_START_PAUSED를 포함한다. 혼합 구성의 QUESTION_UNAVAILABLE은 사전 전용 미등록에 사용하지 않는다. 오류는 `{"code":"STATE_CONFLICT","traceId":"…"}` 형태이며 실제 traceId는 UUID다.
- API Client는 `Session`, `State`, `Result`를 따로 검사한다. `State`는 IDLE·QUEUED·ROOM·PLAYING·FINISHED의 허용 필드만 전달한다. `PLAYING`에는 자신의 표준 기록과 상대의 `connected`·`completed`만 허용한다. 내 질문이 상대 revision·응답 크기·조회 주기를 변경하면 안 된다.

### 폴링을 상태 동기화와 접속 확인에 함께 사용

|화면 상태|기본 주기 제안|시작·중지 조건|
|---|---|---|
|IDLE|정기 조회 없음|세션 응답을 사용한다. 사용자 동작·복귀 시에만 확인한다.|
|QUEUED, 대기방, 내 제출 후 상대 대기|2초|성사·취소·종료를 받으면 즉시 해당 상태의 주기로 바꾼다.|
|내가 추리 중인 PLAYING|5초|상대의 질문 수나 응답 속도는 주기에 영향을 주지 않는다.|
|FINISHED|결과 1회 조회, 재대결 가능 중에만 2초|동의 기한 30초 종료·퇴장·재대결 불가 시 중단한다. 기한 경계에서 마지막 상태를 확인한다. 복귀 시 알고 있는 직전 gameId로 10분 이내 결과를 재조회할 수 있다.|

- 상태 변경 성공 응답에는 이미 최신 상태가 있다. 추가 GET을 붙이지 않는다. 한 탭에 조회 하나만 실행하고 완료 뒤 다음 타이머를 잡는다. 작은 지터를 적용하고 React StrictMode 재마운트·탭 복귀 때 타이머와 이전 요청을 정리한다. 동일 세션의 여러 탭도 서버에서 같은 활동으로 본다. 다중 탭 호출 비용은 따로 잰다.
- 새로고침·연결 복구·409·응답 유실 때 즉시 재조회한다. 같은 세션 세대에서 더 오래된 revision, 이전 gameId의 늦은 응답은 버린다. 같은 revision으로 진행 단계를 되돌리지 않는다. 임대 갱신만으로 revision을 올리지 않는다. 429는 Retry-After, 일시 실패는 1·2·4·8초 상한과 지터를 사용한다. 상태가 불명확한 동안 쓰기를 잠그고 질문을 자동 재전송하지 않는다. 사용자 재시도는 원래 본문이 남은 경우에만 같은 키로 15분 이내에 수행한다. `304`·`204`·새 소켓·별도 heartbeat API는 도입하지 않는다.
- 접속 확인은 유효 세대의 인증된 앱 요청을 서버가 관찰한 시각 기준이다. 폴링 GET은 같은 출처의 앱임을 확인한 요청만 임대를 연장한다. 승인 후 `X-Love-Client`를 GET의 선택 헤더로 명시하고 헤더 없는 읽기·교차 출처·프리패치로 연장되지 않게 한다. 브라우저가 같은 출처 GET에서 Origin을 생략할 수 있으므로 Fetch Metadata와 전용 헤더를 함께 검증한다. 조회 자체로 질문·제출·턴·우승자를 변경하지 않는다.
- 마지막 정상 접속 +30초까지 온라인, 이후 15초 유예를 제안한다. **기존 만기부터 판정한 뒤** 유효한 요청만 임대를 갱신한다. 45초 경계 이후의 늦은 조회는 종료된 좌석을 되살리지 않는다. 명시적 이탈은 즉시 처리한다. 개인 제출 후 이탈·단절은 결과를 유지한다. 임대 만료는 경기 시간 상한과 무관하다. 백그라운드 탭·화면 잠금에서 타이머가 멈출 수 있으므로 실제 기기에서 확인한다.
- DB나 제공자 장애로 양측 요청이 사라져도 단순히 두 사람 모두의 책임으로 판정하지 않는다. 서버 장애 처리 기준은 4절, 비용 초과 대응은 6절을 따른다.

## 4. 서버 권한, 데이터와 경합

### 게스트와 RLS

- 회원가입이나 사용자 입력 ID 없이 기존 [보안 규약](../engineering/SECURITY.md)을 유지한다. Edge가 32바이트 난수 토큰을 발급하고 `__Host-love` 쿠키에 Secure, HttpOnly, SameSite=Strict, Path=/, Domain 없음으로 설정한다. [쿠키 제약](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie)을 실제 HTTPS 브라우저에서 시험한다. DB에는 토큰의 검증용 digest만 남기고 CSRF는 세션에 결합해 탭 메모리에 둔다.
- [기존 속도 제한안](../engineering/SECURITY.md)을 세션 발급·코드 시도·질문·기타 쓰기에 적용한다. 신뢰한 중계가 만든 단기 식별값과 게스트 단위로 창을 나눈다. 읽기에는 정상 폴링·복귀가 수용되는 별도 한도를 부하 시험으로 정한다. 원본 IP는 저장하지 않는다.
- 24시간 만료 15분 전부터 `POST /session`을 한 번씩 직렬화해 동일 게스트·좌석으로 교체한다. 새 세대의 상태 확인 뒤 이전 세대를 폐기하고 교체 도중의 중복 응답·유실·다중 탭을 시험한다. 만료된 토큰으로 타인 좌석을 복구하지 않는다. 자동 생성되는 Auth 사용자와 브라우저 JWT는 이 안에 필요 없다.
- [Edge 입구 인증](https://supabase.com/docs/guides/functions/auth)은 이 함수에 한해 게스트 쿠키에 맞춘다. `verify_jwt=false`를 쓰면 첫 단계에서 Worker 전용 비밀 헤더를 검증하고 실패 시 세션 발급·DB 접근 전 거부한다. Worker는 외부에서 온 같은 헤더를 제거한다. 이 비밀은 호출 경로만 증명하며 사람의 권한을 대신하지 않는다. 직접 함수 호출도 할당량을 소모할 수 있어 호출량 급증을 감시한다.
- 로그인 역할 `game_edge`에는 연결과 비공개 진입 스키마 USAGE, 지정 진입 함수 EXECUTE만 준다. [트랜잭션 풀](https://supabase.com/docs/guides/database/connecting-to-postgres)을 TLS로 사용하고 prepared statements를 끈다. 한 실행 환경의 풀은 1개 연결로 실측을 시작한다. 세션 전역 SET이나 연결에 남는 사용자 문맥에 의존하지 않는다.
- 공개 Data API 스키마 밖에 데이터와 진입 함수를 두고 Realtime publication에서도 제외한다. 기존·미래 객체 모두 PUBLIC·anon·authenticated의 테이블 및 함수 권한을 회수·감사한다. [기본 노출 정책 변경](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)에 의존하지 않는다. RLS는 행, GRANT는 객체, 응답 DTO는 열과 공개 시점을 제한한다.
- 테이블 소유자는 배포 역할로 분리한다. 일반 보조 함수는 INVOKER, 직접 테이블 권한 없는 호출자가 필요한 진입 함수만 제한적 DEFINER를 사용한다. 함수 소유자는 전용 NOLOGIN·NOBYPASSRLS 비소유 역할, 고정 빈 search_path와 스키마 한정 참조, 정적 매개변수 SQL을 사용한다. [함수 권한](https://supabase.com/docs/guides/database/functions)과 [RLS 우회 조건](https://supabase.com/docs/guides/database/postgres/row-level-security)을 역할별로 검증한다. postgres·service_role을 앱 실행 계정으로 쓰지 않는다.
- RLS와 FORCE RLS를 적용한다. 세션 조회 함수가 토큰 digest·시각·세대를 확인한 후 트랜잭션 안에서만 주체를 설정한다. 문맥 누락 시 기본 거부한다. 개인 기록은 해당 게스트·경기 소속으로 USING 및 WITH CHECK를 제한한다. 매칭·양측 종료 같은 교차 좌석 처리는 명시적인 전이 전용 역할이 소속·현재 단계·대상 ID를 다시 검증한다. 결과 조회는 두 좌석 종료와 본인 참가 이력이 모두 필요하다. 일반 게스트가 DB 역할이나 타인 문맥을 지정할 경로를 제공하지 않는다.

### [기존 ERD](ERD.md)와 [Redis 키](REDIS.md)의 대체 관계

|재사용·신규 관계|제약과 접근 경로|
|---|---|
|기존 설계 `cases, facts, question_forms, answers, solutions`|`(case_id, version)` 고정, 승인본만 선택. 대표·검수 표현은 버전별 정규화 후 유일하다. 3개 선택지, 사실 9개 이상, 핵심 2개. 원본과 분류·정답은 서버 전용이다.|
|신규 `guests, sessions, activities`|세션 digest UNIQUE, 만료·세대, 활동 PK guest_id 한 행에 현재 단계·티켓/방/경기·좌석·개인 revision·임대 시각. 단계별 허용 참조를 CHECK한다. 이전 게임의 종료는 현재 game_id가 일치할 때만 활동을 변경한다.|
|신규 `rooms, room_members, tickets`|대기 중 코드 부분 UNIQUE, `(room_id, seat)` PK, 같은 방 게스트 중복 금지. 미종결 티켓은 guest_id 부분 UNIQUE, FIFO 순번 인덱스와 만기 인덱스. 코드 5분, 티켓 60초.|
|신규 `games, game_players, discoveries`|게임별 사건·사전 버전, 시작 시각·대전 모드는 고정한다. 상태는 ACTIVE에서 FINISHED로 한 번만 전이한다. `(game_id, seat)` PK와 `(game_id, guest_id)` UNIQUE. 개인별 발견 PK `(game_id, seat, fact_id)`, 순번도 유일하고 1~9다. 동일 사건 버전의 사실만 FK로 참조한다.|
|신규 `request_receipts, question_reservations, admission`|`(guest_id, idempotency_key)` PK, 메서드·경로·본문의 키 기반 지문, 최소 결과 코드와 참조만 15분 보존한다. 진행 중인 질문 예약은 좌석별 1건, nonce·세대·임대 포함. 신규 시작 제어와 장애 세대를 별도 행에 둔다.|
|기존 설계 `game_results, player_results`|game_id PK 한 행과 `(game_id, seat)` 두 행. 새 경기의 previous_game_id에도 UNIQUE를 두어 시작 단계부터 재대결 중복을 막는다. 참여 권한 매핑은 종료 후 10분, 비식별 결과는 기존 30일 보존안이다. 시간 상한 없는 활성 게임을 청소하지 않는다. 결과 조회 기간이 끝나면 활동과 분리된 원래 좌석 연결·발견 내역을 삭제한다. 15분 영수증은 결과 접근 권한이 아니다.|
|기존 설계 `analytics_events, daily_statistics`|event_id·도메인 중복 키와 일별 집계 키. 방문·시작·완료·이탈·질문 수·재대결·매칭 성사율을 [기존 분모](../operations/METRICS.md)로 계산한다. 원시 30일·집계 12개월은 승인과 실제 저장량 확인 대상이다.|

### 실제로 동시에 들어오는 명령

1. **공통 처리** · 입력과 세션 확인 → 관련 행만 [일정한 순서로 잠금](https://www.postgresql.org/docs/current/explicit-locking.html) → 권한·세대·기준 ID 재확인 → 동일 키 영수증 → 만기·개인 단계·게임 조건 → 변경·영수증·개인별 revision을 한 번 커밋한다. 필요한 잠금 순서는 시작 허용 행 → 큐 직렬화 행·티켓 → 방 → 게임 → guest_id 순 활동 → 좌석 A/B → 영수증이다. 잠금 뒤 후보가 바뀌면 처음부터 다시 읽는다. 일반 조회와 질문은 전역 매칭 잠금을 잡지 않는다. 대기 만료나 재매칭이 필요하면 해당 잠금 순서로 다시 진입한다. 여러 세션을 동시에 바꾸는 트랜잭션에서 네트워크 응답을 기다리지 않는다.
2. **친구·랜덤** · 대기 등록·취소·페어링만 짧은 큐 잠금으로 직렬화한다. 서로 다른 연결된 게스트 중 가장 오래된 유효 티켓을 고르고 두 활동·티켓 종결·두 좌석·경기 생성을 함께 확정한다. 같은 사람의 친구 입장과 큐 등록도 활동 행을 공유한다. 동시 빈 큐 등록이 서로를 놓치지 않게 한다. 취소·성사·만기는 티켓당 하나만 가능하다. 친구 방은 방 행 잠금과 좌석 유일 제약으로 세 번째 사람을 막는다.
3. **질문** · 1~160자 한 가지 질문만 받는다. 시작 RPC가 기처리 키를 먼저 확인하고 단계·9회 한도·예약을 검사한다. Edge는 승인된 버전별 사전과 로컬 캐시로 NFC·공백 정규화 후 정확 일치, 검증된 동의 표현 순서로 찾는다. 불확실·부정 충돌은 유보한다. 캐시 미스 시 승인본만 적재한다. 캐시 키는 사건·버전·규칙·언어·검수 표현의 HMAC으로 만들고 값은 사실 ID뿐이다. 캐시가 없는 새 인스턴스도 같은 결과를 내야 한다. 원문·미검수 표현은 DB·공유 캐시·분석·로그에 남기지 않는다. 락을 풀고 처리한 뒤 확정 RPC가 예약·버전·세대·소속·단계를 다시 검사한다. 최초 fact_id 삽입에만 순번을 붙이고 9번째와 FINAL_ONLY를 함께 확정한다. 이미 본 사실이나 거부는 0턴이다.
4. **멱등성** · 같은 키·지문은 추가 효과 없이 최신 본인 상태 또는 기존 실패를 반환한다. 다른 지문은 409 IDEMPOTENCY_CONFLICT, 미확정 중복은 409 STATE_CONFLICT다. 요청 중단 시 예약을 만료하고 지연 응답은 폐기한다. 같은 키의 동시 요청은 유일 제약으로 한 요청만 선점한다. 오류 영수증을 보존할 때는 실패 코드를 데이터로 커밋한 뒤 HTTP로 매핑한다. 트랜잭션 자체가 실패하면 전부 롤백한다. 만료된 키의 오래된 명령은 재전송하지 않는다.
5. **제출·결과** · 게임 행에서 좌석을 한 번만 COMPLETED로 전환한다. 제출·포기·이탈·단절 만료 중 먼저 확정된 개인 결과를 보존한다. 한 좌석만 끝나면 상대는 계속한다. 두 번째 종료에서 게임 종료, 결과 1행과 개인 결과 2행을 같은 트랜잭션에 저장한다. 하나라도 실패하면 두 번째 전이도 롤백한다. 결과 쓰기 실패로 첫 사람의 기존 제출이 사라지지 않는다. 커밋 응답 유실은 영수증·결과 재조회로 판별한다. 동일 PK의 digest가 다르면 덮어쓰지 않고 신규 시작을 막는다.
6. **청소·장애** · 기준 시각은 잠금 획득 뒤 DB 시계다. 명령·조회 때 만기를 판정하고 양측이 사라져도 [DB Cron](https://supabase.com/docs/guides/cron)으로 1분마다 소량의 만기·예약·재매칭을 같은 함수로 처리한다. [작업 이력](https://supabase.com/docs/guides/cron/quickstart)도 정리한다. 양쪽 동시 침묵·대량 만료·DB 복구 공백은 서비스 장애 가능성을 먼저 판별한다. 대량 장애에서는 입장을 닫고 만료 판정을 보류해 영향 구간과 세대를 확인한다. 정상 개인 단절은 실패, 장애로 공정한 복원이 불가능하면 승패 없는 무효 처리의 별도 승인을 받는다. 무효와 양측 추리 실패를 혼동하지 않는다. PG 접근 불능이면 기존 판도 쓰기를 멈추며 클라이언트 채점으로 대체하지 않는다.

## 5. 디렉터리와 하네스 전환표

모두 **승인 후 파일별 작업**이다. 제거는 먼저 MVP 실행 경로에서 분리하는 뜻이다. 동등한 검증이 생기기 전 기존 검사를 지우거나 성공으로 치환하지 않는다.

|구분|대상|조치와 확인|
|---|---|---|
|유지|`frontend/package.json`, TS·Vite 설정, `package-lock.json`, React 진입점|화면을 교체하되 기존 패키지와 CSS 재사용. 초기 전환을 이유로 UI 프레임워크·상태 저장소를 추가하지 않는다.|
|신규|`frontend/src/{app,features,services,api}`|화면·상태 동기화·HTTP를 분리한다. OpenAPI에서 DTO를 고정하고 공통 예시로 런타임 경계를 검증한다. SDK·URL 하드코딩·공급자 오류의 UI 유입을 CI에서 거부한다.|
|신규|`worker/src/index.ts`, `worker/wrangler.jsonc`|정적 자산과 API 분기, 전달 헤더·쿠키·오류·타임아웃·로그 필터만 담당한다. 게임 로직·DB 연결을 넣지 않는다.|
|신규|`supabase/config.toml`, `supabase/functions/game-api/`, `supabase/functions/_shared/`|DTO 매핑과 게스트 인증, 질문 처리, DB 어댑터를 나눈다. Supabase 의존성은 여기에 격리한다. Deno·CLI·Wrangler 버전과 잠금 파일을 고정한다.|
|신규|`supabase/migrations/`, `supabase/tests/`, `tests/integration/`|역할·스키마 → 콘텐츠 → 활동·매칭 → 경기·결과 → 함수·RLS → 청소 순으로 마이그레이션한다. 빈 DB 재구축과 직전 버전 업그레이드 모두 시험한다. 실제 사건은 seed·Git에 넣지 않는다.|
|유지·수정|`docs/contracts/`, `tests/contracts.test.mjs`, `tests/fixtures/`|12개 작업·오류·이벤트·사건 스키마, 판정 벡터 15개를 재사용한다. 현재 REST와 AsyncAPI 버전 동등성 및 개인 STOMP 주소 검사가 있다. 기존 AsyncAPI·표본은 이전 계약으로 보관·검증하고 MVP에는 폴링 주기·권한·역순 응답·이전 세대 거부 검사를 같은 PR에 추가한다.|
|유지·수정|`content/PIPELINE.md`, `harness/scripts/{content,questions,guard}.mjs`, `tests/e2e/`|기존 비공개 묶음 검사·금지 표식·이미지 검증을 유지하고 Pages 경로를 Workers로 바꾼다. 셸 전용 시나리오를 실제 두 브라우저 흐름으로 확장하고 Worker 산출물·로그도 점검한다.|
|수정|`Makefile`, `.env.example`, `.gitignore`, `harness/scripts/{bootstrap,env,verify,local,probe,java,wrapper}.*`, `compose.yaml`, `.github/workflows/ci.yml`|기존 검증 명령명을 유지한다. 새 기본 경로는 Node, 로컬 Supabase CLI와 Docker, Worker 로컬 실행으로 구성한다. Supabase의 PG와 기존 Compose PG를 동시에 띄우지 않는다. 기존 로컬 DB 볼륨은 보존한다.|
|MVP에서 제외·보존|`backend/`, Gradle·Java 21·JPA, Redis·Lua, Spring STOMP·Actuator, `tests/performance/health.js`|기존 검사는 별도 Spring 호환 작업으로 격리한다. 실제 매칭·폴링·제출·결과를 호출하는 k6 시나리오와 PG 경합 시험이 대체 조건이다. Lightsail·Nginx·Kafka·상시 수집기는 설치하지 않는다.|
|수정|루트·영역별 AGENTS, README, `harness/{ROLES,WORKFLOW}.md`, `harness/backlog.yaml`, `harness/dependencies.mmd`, `harness/scripts/plan.mjs`, 보고서와 운영 문서|Backend 허용 경로에 함수·SQL, Worker 담당 경로와 검수 책임을 명시한다. 기존 역할별 모델, 이슈 선행, 제목 검사, 개인 이력 격리와 소유자 검수를 유지한다. ADR 04·05·06·07·08·10·11·14와 SYSTEM·STATE·ERD·REDIS·SECURITY·TESTING·COST·METRICS·RUNBOOK·RELEASE의 적용 범위를 함께 갱신한다.|

### 승인 후 검증 경로

`make setup`은 고정한 도구와 로컬 DB를 준비하고 `make dev`는 Vite·Worker·함수의 같은 출처 경로를 연결한다. `make contracts` → `make validate-content` → `make question-audit` → 단위·빌드 → `make integration` → `make e2e`가 새 `make verify`에 포함되어야 한다. 기존 lint, 계획 그래프, 비밀 검사와 검증 이력 기록도 남긴다. 이 명령들은 **현재는 기존 Spring 하네스**를 실행한다. 전환 PR에서 CI의 고정 Java 단계, 로컬 서비스 정리와 실패 단계 기록도 함께 바꾼다.

## 6. 무료 한도와 조회 비용

2026-12-19 공개 문서 기준이다. 실제 조직의 잔여 할당량, 서비스 지역·가용성·활성화 가능 여부는 미확인이다. 무료 범위의 **예상 월 서버 기본료는 $0**이다. 월 $5 한도 안에서도 별도 승인 없는 유료 전환은 없다. 도메인·백업·세금·유료 부가 서비스까지 포함한 견적은 아니다.

|제약|계획과 대응|
|---|---|
|[Workers Free](https://developers.cloudflare.com/workers/platform/limits/) · 동적 요청 100,000회/일, HTTP CPU 10ms/요청|API 중계만 수행한다. [정적 자산 요청](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)은 별도 처리한다. 버전당 파일 20,000개·파일당 25MiB 한도와 사진당 2MiB 내부 기준을 확인한다.|
|[Supabase Free](https://supabase.com/pricing) · DB 500MB/프로젝트, 비활성 1주 후 중지 가능|실제 서비스 전 프로젝트 상태와 복구를 확인한다. 사건 이미지 바이트는 PG에 넣지 않는다. PG 본문·인덱스·이벤트·Cron 이력·죽은 튜플을 합산해 측정한다.|
|[조직별 무료 사용량](https://supabase.com/docs/guides/platform/billing-on-supabase) · 일반 송신량 5GB, [Edge 호출](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations) 500,000회/청구 주기|오류 호출도 포함한다. 다른 프로젝트·시험·직접 호출·재시도·승인 전 대기 사용량부터 뺀다. 캐시 송신량을 비공개 상태 응답 예산에 더하지 않는다.|
|[Edge 한계](https://supabase.com/docs/guides/functions/limits) · Free 인스턴스 최대 150초, CPU 2초, 메모리 256MB|요청마다 짧게 처리한다. 경기나 타이머를 Edge 메모리에 두지 않는다. 콜드 스타트, PG 풀 대기와 지역 간 왕복을 구분해 측정한다.|

### 판당 호출 산정 예시

앱 요청 1회가 Worker와 Edge를 한 번씩 지난다고 가정한다. 세션 2회 + 랜덤 등록 2회 + 질문 18회 + 제출 2회 + 결과 2회 = 26회다. 첫 사용자 10초 대기 5회, 두 사람이 종료 후 재대결을 30초 기다리면 최대 30회를 더한다. 첫 120초는 양쪽 추리, 이후 A는 제출하고 B만 추리하는 예시다. T는 경기 길이(초)이며 **종료 조건이 아니다**.

`호출 수 = 26 + 5 + 30 + 2×(120/5) + ceil((T−120)/2) + ceil((T−120)/5)`, T ≥ 120

|경기 길이|한 판 호출|월 35만 호출만 사용할 때 온전한 판 수|30일 평균|
|---|---:|---:|---:|
|3분|151|2,317|약 77판/일|
|10분|445|786|약 26판/일|
|20분|865|404|약 13판/일|

- 35만은 다른 사용량이 없을 때 무료 호출의 70%를 계획 예산으로 잡은 가정이다. 평균 응답이 8KiB이면 35만 회에 약 2.87GB, 10KiB이면 약 3.58GB로 송신량의 70%인 3.5GB를 먼저 넘는다. 실제 판 수는 일일 Worker 잔여량, 월 Edge 잔여량, 남은 송신량과 DB 여유 중 가장 작은 값으로 판단한다.
- 100명이 2초마다 조회하면 조회만 초당 50회다. 5분이면 15,000회, 계속 유지하면 약 33분 20초에 동적 요청 10만 회다. 100명 시험 성공은 상시 100명 무료 운영의 증거가 아니다. 미등록 질문·다중 탭·재시도는 10턴과 별도로 호출량을 늘린다.
- 제안 경보는 50%에서 잔여일 예측, 70% 도달 또는 조기 소진 예상 시 친구 시작·랜덤 등록 및 성사·재대결 차단이다. 기존 티켓은 취소하고 친구 대기방은 만기까지 유지한다. `MATCH_START_PAUSED`는 시작·등록·재대결 요청에만 반환한다. 기존 판과 결과 조회를 우선한다. DB의 시작 허용 상태를 등록·성사 양쪽에서 재검사한다. Worker에서 신규 시작 요청을 먼저 걸러도 최종 허용은 DB가 결정한다. 실제 플랫폼 한도 소진 시 기존 판도 중단될 수 있다. 게임 시간을 제한하거나 자동 과금으로 해결하지 않는다.

## 7. MVP 구현 순서와 출시 판정

### 승인 직후의 첫 작업

1. [작업 절차](../../harness/WORKFLOW.md)에 따라 PL-01·OP-01 전환 이슈를 먼저 연다. 검수한 `develop`에서 `docs/<번호>-polling-contract` 등 범위에 맞는 브랜치를 분기한다. 기존 12개 작업과 오류·헤더·개인 상태 표본을 고정하고 폴링 전이표와 권한 거부 시험을 먼저 작성한다.
2. 후속 하네스 이슈에서 **로컬 HTTPS 환경의 두 독립 브라우저 → Worker → Edge → PG** 경로를 검증한다. 첫 통과 조건은 세션 발급, 새로고침, `GET /state`, 타인 접근 거부, 강제 오류 뒤 재조회다. 프록시 쿠키·직접 함수 접근·RLS·로그·왕복 지연 중 하나라도 실패하면 게임 화면 확장을 멈추고 이 경계를 먼저 고친다.
3. 파일럿 두 사건과 같은 경로를 이용해 친구 대전 한 판을 완성한다. 입력·동시 제출·결과 공개가 검증되면 대전 엔진을 공유하는 랜덤 대기열과 재대결을 붙인다. 10건 제작을 마지막 날로 미루지 않는다.

### 선행 단계와 완료 기준

아래 문자는 [기존 44개 작업](../../harness/backlog.yaml)의 검토용 묶음이다. 이슈 번호나 새 작업 ID가 아니다. P0 34개를 누락 없이 연결했다. 날짜는 2026년 12월 KST 목표다. 같은 날의 작업도 선행 단계 통과 후 진행한다.

|단계·목표일|기존 작업|선행|1인 추정|완료 증거|
|---|---|---|---:|---|
|A · 19일|PL-01, OP-01|계획 승인|3~5시간|계약·ADR 차이, 로컬 도구·CI 분리 계획, 비용·사전 전용·보안 검토 항목 확정. `make plan`과 표본 검사 통과|
|B · 19~23일|CT-01, CT-02, CT-03, CT-04, CT-05, CT-06|A, 번호 순|12시간 가정|먼저 2건으로 난이도·제작시간 측정. 이후 하루 2건씩 누적 10건, 이미지 권리·메타데이터·사전·사람의 검수 증빙과 `make release-pack PACK=/절대경로` 통과|
|C · 19~20일|BE-01, FE-01|A|4~7시간|로컬 경로와 CI 기동. 안내 한 번, 세션 격리·갱신, 쿠키·CSRF·DB 역할 거부 시험 통과|
|D · 20일|BE-02, BE-03, BE-06, BE-07, FE-03|C, CT-01, A의 시작 차단 명세|5~8시간|초대 링크·코드·정원·호스트 시작 검증. 두 브라우저의 같은 사건·서로 다른 좌석, 역순 응답·폴링 정지 확인|
|E · 21~22일|BE-13, BE-04, BE-05, BE-10, BE-14, FE-02, FE-04|D, 사전 → 질문 → 제출 → 저장 순|8~13시간|친구 한 판의 질문·포기·제출, 상대 계속 진행, 결과 보존·재조회, 이중 차감·유출 0건. 외부 분류 호출 0건|
|F · 22일|BE-08, BE-09, BE-11|E|6~9시간|FIFO·취소·만료·재접속·이탈·결과 공개·재대결을 두 모드에서 확인. 장기 세션 교체와 오래된 탭 시나리오 통과|
|G · 23일|FE-05, FE-06, OP-02|F|3~5시간|결과·공유·응원과 성능·업무 집계의 분모 검산. 동의 전 분석 전송 0, 수집기 장애에도 플레이 가능|
|H · 23~24일|QA-01, QA-02, OP-03, QA-03|B, G, 격리 환경 사용 승인|6~10시간|계약·영역별 회귀와 모바일, 역할·동시성·장애, 승인된 리허설 후 혼합 부하·비용·복구 성적표|
|I · 24일|RL-01, RL-02|H|2~4시간|후보 SHA, 검증·비용·복구 증거, 소유자 출시 판단과 별도 배포 승인. 승인 시 두 모드 사후 점검까지 기록|

- **선행 관계 변경안** · BE-14의 신규 시작 허용 검사는 A에서 정의하고 D의 방 시작보다 먼저 구현한다. BE-14의 질문 모드 시험은 E에서 끝낸다. BE-07은 개인 상태 폴링으로 바꾼다. BE-11의 결과 조회와 FE-04의 친구 제출은 E에서 먼저 검증하고 F에서 랜덤·복구·재대결까지 확인한다. 승인 후 각 부분을 단방향 의존성으로 나눠 `make graph`로 재생성하고 `make plan`으로 순환과 RL-02의 선행 누락을 검사한다.
- **일정 위험** · 18일 시작일은 지났다. 19일 남은 시간과 20~24일 5일 동안 **49~73인시**의 예비 추정이다. B를 다른 단계와 같은 날 진행해도 시간은 합산했다. 승인 대기와 재작업은 별도다. 하루 8시간 가정이면 5일은 40시간이므로 24일 공개를 확약할 수 없다. 첫 2건과 C를 마치면 실측으로 다시 계산한다. 22일까지 친구 한 판과 랜덤 연결이 안 되거나 23일까지 10건 검수·리허설 준비가 안 되면 공개 보류를 제안한다. 검증이나 필수 기능을 조용히 빼지 않는다.
- **P1 · 25~31일** · 공개했다면 MK-01 인스타그램 유입 검토, OP-04 비용·장애 → QA-04 집계 검산 → FE-07 모바일, BE-12 경합 → OP-05 한도 조정, CT-07 콘텐츠 재검토 → RL-03 인수 순이다. 공개가 보류되면 미통과 P0와 소유자 재판정이 우선이다. 외부 분석·대시보드 연결은 수집 동의와 계정 사용 승인 후로 둔다.
- **P2** · CT-08 사전 확장과 미등록 회귀, BE-15 무료 분류 검증. 사건별 대표 100개 × 유사 표현 10개와 독립 표본 정확 적중률 95%는 최대 목표다. [질문 정책](QUESTIONS.md)의 이용 조건·연령·지역·비용·개인정보 검토와 명시적 승인 전에는 실서비스와 CI에서 Gemini를 호출하지 않는다. 향후 혼합 모드의 장애·한도 때는 새 판을 닫고 기존 양측만 로컬로 전환한다.

### 출시 전 반드시 보일 증거

|검증 대상|통과 조건|
|---|---|
|F1~F3 진입·매칭|국내 만 18세 이상 안내의 기본 해제 체크 1개와 진행 버튼을 일반·초대 모두 거친다. 가입 없이 입장한다. 5분 친구 방의 6자리 코드, 방장만 시작, 60초 랜덤 티켓의 취소·성사·만료 중 하나만 성공한다.|
|F4~F5 경기|사진은 관찰만 한다. 개인별 새 YES·NO·IRRELEVANT 사실만 1턴이다. 첫 사실부터 결론 3개 중 하나와 본인 보유 증거 1~2개로 제출한다. 맞는 결론과 선택한 핵심 1개는 CORRECT, 2개는 PERFECT, 잘못된 결론 또는 핵심 0개는 WRONG이다. 미보유 증거는 턴을 보존한다.|
|개인·전체 종료|질문 2회 후 제출은 3턴이다. 9회 뒤 제출 또는 포기는 10턴, 제출 전 이탈·단절 만료는 사용한 질문 수만 센다. 오답·포기·이탈·단절은 본인 실패다. 확정된 제출은 보존하고 상대도 맞혀야 이긴다. 정답자의 적은 턴 우선, 동수 SHARED_FIRST, 둘 다 실패하면 NONE이다. 시간 상한은 없고 등급·소요 시간은 순위에 쓰지 않는다. [15개 판정 표본](../../tests/fixtures/verdict-vectors.json)을 실제 RPC와 HTTP 양쪽에 대입한다.|
|F6 결과·복구|둘 다 끝나기 전 참가자 결과 요청 409, 비참가자 404. 종료 후 10분간 양측 등급·질문 수·턴·제출 시간(미제출 null)과 정답 ID·핵심 ID·해설만 계약대로 공개한다. 상대 질문·선택·미공개 사실 원문은 금지한다. 양측이 남아서 30초 내 동의해야 다른 사건·새 gameId·초기 턴으로 한 번만 재대결한다.|
|F7~F10 운영·콘텐츠|결과 공유는 홈만 보낸다. 자율 응원은 게임에 영향이 없고 승인 전 송금 동작은 숨긴다. 사건 10건을 눈으로 검수하고 각 사건을 사전만으로 10턴 이내 풀 수 있어야 한다. 질문·답은 표준 표현만 남는다. 실제 입력과 미검수 표현의 저장·공유 캐시 추가·외부 AI 전송 0건을 확인한다.|
|계약·권한|12개 HTTP 정상·오류와 금지 필드, 쿠키·Origin·CSRF·타인 ID·옛 세대·멱등 키 충돌을 시험한다. 직접 Edge 호출 거부, anon·authenticated·PUBLIC의 접근과 game_edge의 직접 테이블 읽기·쓰기 거부, 풀 재사용 시 다른 좌석 정보 0건. 번들·브라우저 저장소·응답·호출 로그에 합성 비밀 표식 0건.|
|동시성·복구|독립 PG 연결을 동시에 출발시켜 조합별 100회 반복한다. 이중 등록·친구 동시 입장·취소 대 성사, 동시 9번째 질문·동일 키 재전송·양측 동시 제출·제출 대 이탈·늦은 조회·재대결 경합에서 활동 ≤1, 중복 턴 0, 종료당 결과 1+2행을 대조한다. 커밋 전 실패·커밋 후 응답 유실·DB 중단·일괄 만료를 각각 주입한다.|
|화면·부하|두 브라우저와 360px 모바일에서 한글 조합·확대·회전·화면 잠금·숨김·복귀·다중 탭을 시험한다. [혼합 부하](../engineering/TESTING.md)는 합성 사용자로 2분 예열 → 10·50·100명 각 5분 → 5분 회복이다. 모드 반반, 취소·10% 일시 단절 포함. 정상 HTTP p95 ≤200ms, 5xx <0.5%, 정합성 위반 0건을 검증 목표로 둔다. 상대 화면 반영 시간은 폴링 대기와 네트워크 시간을 합쳐 따로 측정한다.|

**측정과 판정** · Worker와 Edge에서 경로 템플릿별 호출 수·p50/95/99·4xx·5xx·시간 초과, PG 풀·락 대기, 세션 복구·폴링 중복·판당 송신량을 확인한다. [이벤트 계약](../contracts/analytics.schema.json)과 [KST 집계식](../operations/METRICS.md)을 유지한다. 티켓·좌석·결과에서 중복을 제거하고 종료 지연은 잠정치로 표시한다. 성능 수집 실패가 결과 트랜잭션을 깨지 않도록 분리한다. CLIENT의 page_view·share_clicked·donation_clicked는 동의 후에만 합성 수신기로 먼저 검증한다. 외부 계정과 연동 전에는 미수집으로 표시한다. 클릭을 입금으로 계산하지 않는다.

**출시 보류 조건** · 권한 우회·비공개 노출·결과 불일치 1건, 미검수 사건, 필수 흐름 실패, 복구 실패 또는 예상 한도 초과 시 신규 진입을 열지 않는다. 성능 목표에 미달하면 검증된 범위로 동시 입장을 제한할지 소유자가 결정한다. 추가 지출이나 승인 없는 요구사항 축소는 진행하지 않는다.

## 8. 배포, 복구와 향후 Spring 전환

### 승인 후 배포 순서

1. 일반 작업은 이슈 → `develop` 분기 → `develop` PR → 소유자 검수 순이다. 커밋과 PR 제목은 `type(scope): 요약 (#번호)`를 사용한다. GitHub Actions에서 공개 PR에 운영 자격증명 없이 잠금 파일 기반으로 빌드·계약·역할·동시성·두 브라우저 시험을 실행한다. 기능 구현 모델 기본값 `gpt-6-luna`와 별도 검토 역할을 유지한다. `make status`·`make log`·`make brief TASK=PL-01`로 시작하고 `git fetch origin` 후 `make git-check`·`make verify` 결과를 확인한다. 상태와 명령 근거는 이슈·PR에, 로컬 실행 이력은 `.tmp/harness/`에만 둔다.
2. 출시 이슈 후 검수한 `develop`의 `release/*`만 `main`에 제안한다. 승인된 격리 환경에서 [DB 버전과 환경 분리](https://supabase.com/docs/guides/deployment/managing-environments), 백업·복구와 이전 버전 동작을 리허설한다. 실제 운영은 **배포 대상 SHA와 개별 승인**이 있어야 시작한다. Git 병합으로 배포를 자동 실행하지 않는다.
3. 신규 시작 차단 → 이전 앱과 호환되는 테이블·제약·RPC 추가 → 역할·RLS 거부 확인 → 승인 콘텐츠 버전 적재 → [Edge 함수](https://supabase.com/docs/guides/functions/deploy) → [GitHub Actions를 통한 Worker와 정적 자산 배포](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) 순으로 제안한다. 배포용 최소 권한 비밀은 승인된 실행 환경에만 전달한다. 비공개 묶음은 공개 CI에 올리지 않는다. 검수 세션에서 친구·랜덤·결과·거부 응답·비용을 확인한 뒤 공개한다.
4. 장애 시 입장을 닫고 [Worker 버전 복원](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/)과 이전 Edge 소스 재배포를 분리한다. DB와 콘텐츠는 호환 버전을 유지하고 보정 마이그레이션을 쓴다. Worker 복원이 DB 변경까지 되돌려 주지 않는다. 최초 출시라 되돌릴 버전이 없으면 입장을 닫은 채 복구한다. 긴급 수정은 `main`에서 `hotfix/*` → `main` PR, 병합 후 별도 이슈 `sync/*` → `develop` PR을 따른다.

### Spring Boot 전환 조건과 순서

|단계|실행과 복귀 조건|
|---|---|
|판단|조회 최적화 후에도 월 호출·송신량 예측이 한도를 반복해서 넘거나, 목표 동시성에서 풀 대기·콜드 스타트로 HTTP 목표를 지키기 어려울 때 비교한다. DB 잠금이나 사진 크기가 원인이면 해당 부분을 먼저 개선한다. 서버·운영·백업 포함 비용, 지연과 복구 시험 결과를 소유자가 검토한다.|
|1. 호환 구현|보존한 Java 21·Spring Boot에서 동일한 `/v1`, 쿠키 이름·세대·CSRF, 오류·헤더·시간 단위·영수증 지문을 구현한다. Worker가 원래 경로를 전달하고 Spring도 중계 비밀을 검증한다. 같은 PG와 버전 SQL을 사용하며 전용 제한 DB 역할로 기존 RPC를 호출한다. 기존 Redis·STOMP 의존성과 Redis 상태 검사는 배포 경로에서 분리한다. 자동 DDL 생성을 끈다. Redis나 JPA 엔티티 전체 변환을 선행 조건으로 두지 않는다.|
|2. 동등성|격리 DB 두 개에 같은 합성 자료를 넣고 동일 OpenAPI 시험·판정 표본·경합·부하를 실행한다. 동적 ID·시각은 매핑하고 상태 전이·헤더·권한·등급·DB 행 수를 대조한다. 운영 요청을 양쪽에 복제하지 않는다. `GET /state`도 임대를 갱신할 수 있다.|
|3. 제한 전환|저장된 결과만 읽는 `readResult`부터 시험하고 별도 검수 환경에서 한 판 전체를 전환한다. 운영에서는 신규 시작을 막고 활성 경기·예약을 자연 종료시키거나 기존 판과 세션이 그대로 이어지는 검증을 마친다. 임의 시간 만료를 넣지 않는다. 처리 중인 명령의 결과를 확인하고 쓰기 경로를 한 곳으로 전환한다. PG 만기 작업자도 하나만 둔다.|
|4. 전환·복귀|Worker의 `API_UPSTREAM_MODE`와 `API_UPSTREAM_BASE`를 함께 바꾸고 재배포한다. 공개 경로와 인증이 동일하면 React 변경은 없다. 공개 경로 자체를 변경할 때만 `VITE_API_BASE_URL`을 바꾸고 프런트도 다시 빌드한다. 세션 복원·재시도·결과 불일치나 오류율 상승 시 입장을 닫고 이전 대상으로 되돌린 뒤 같은 PG에서 재검증한다.|
|5. 정리|관찰 기간과 유효 세션·영수증·활성 경기 호환 확인 후에만 이전 함수를 단계적으로 폐기한다. 판정 로직을 Java로 옮기는 작업은 별도 결정이다. 트랜잭션·유일 제약과 RLS 검증을 그대로 유지한다.|

## 9. 검수 요청과 현재 상태

- **결정됨** · 간격 조회를 사용한다. 확정한 게임 규칙을 유지한다. 개발 중 실제 AI 호출, 초기 Spring·Redis·AWS 운영, 자동 결제 전환은 없다.
- **구현 전 검토** · 동일 출처 Worker와 게스트 쿠키, Edge 전용 입구 인증·제한 DB 역할, PG 단일 커밋, 2초·5초 주기와 30초 임대·15초 유예, 백그라운드·장애 판정, 검증 경로·작업 의존성 변경을 소유자와 독립 검토자가 확인한다. 2초·5초는 부하와 모바일 관측 뒤 조정할 초깃값이다.
- **출시 전 별도 승인** · 사전 전용 공개와 검수 사건 10건, 데이터 수집·보존·송금 안내, 무료 프로젝트 및 사용 한도, 실제 인증·로그·성능·복구 증거, 배포 SHA와 공개일을 확인한다. 서비스 장애로 인한 무효 판정과 용량·일정 변경도 소유자 판단을 남긴다.
- **검증 범위** · 이슈 #5는 기준선 조사와 이 계획의 문서 검수다. 현재 저장소의 검증 결과는 연결된 PR과 이슈에 기록한다. 새로운 RPC·RLS·폴링·배포 경로는 아직 구현·실측하지 않았다. 승인 전에는 기존 계약과 하네스가 실행 기준이다.
