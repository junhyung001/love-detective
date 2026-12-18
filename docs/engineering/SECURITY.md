# 경계별 보안 설계

|경계·위험|P0 제어|검증 증거|
|---|---|---|
|브라우저 ↔ API, 세션 탈취/위조|서버 CSPRNG 32바이트 난수 opaque 토큰. `__Host-love` 쿠키 Secure, HttpOnly, SameSite=Strict, Path=/, Domain 없음. 서버는 digest 보관, 토큰별 24시간 이내 교체. 진행 중 동일 게스트 교체 절차는 [세션 계약](../contracts/PROTOCOL.md)을 따른다. 호스트·HTTPS·동일 사이트 필수. 클라이언트 식별자 불신.|쿠키 속성, 만료, 임의 토큰, 본인 외 자원 거부. 테스트 환경도 격리된 HTTPS에서 확인.|
|교차 출처와 CSRF|운영 앱 Origin 한 개 정확 일치, credentials 허용, Vary: Origin. OPTIONS에 GET/POST/DELETE와 Content-Type, X-Love-Client, X-CSRF-Token, Idempotency-Key만 허용. 시작은 전용 헤더·Origin, 이후 쓰기는 세션 결합 CSRF도 필요. null Origin·와일드카드·쿼리 토큰 금지.|다른 출처와 토큰 누락 차단, 세션 교체 강제 방지.|
|WSS /ws|핸드셰이크 쿠키와 Origin 확인, CONNECT에 CSRF 재확인. Principal 기준 개인 구독만, SEND·패턴 구독·타인 구독 거부. 하트비트·만료 때 세션 재검사, 페이로드 4KiB, 게스트당 소켓 3개 기본안.|인증·구독 거부 및 연결 종료 확인. 개인 질문 신호의 상대 전파와 revision 유출 금지.|
|명령·방 코드·과도한 요청|JSON 크기 4KiB, 엄격한 DTO, 미지 필드 거부. 세션 발급 IP당 분당 10, 코드 시도 IP·게스트 각각 분당 10, 질문 게스트 초당 5, 기타 쓰기 게스트 초당 3 후보. 429와 재시도 초 제공. 제한 키에 단기 HMAC, 신뢰한 프록시만 IP 복원.|비참여 게임과 없는 게임 동일 404. 임의 좌석·턴·시간·점수·미획득 증거 거부. 부하 시험과 업무 경합 시험은 분리.|
|초대·콘텐츠·정적 배포|초대 예시 `https://app.example.test/#join=012345`. 프래그먼트 읽은 직후 제거, 분석 초기화 전 정리. 결과 공유는 홈만. 앱에서 HTML 주입 금지. CSP 기본 self, 필요한 API·이미지·동의된 분석 도메인만 허용, frame-ancestors none, no-referrer. 승인 이미지 메타데이터 제거.|공개 파일 허용 목록·번들 검사, 브라우저 요청·저장소·캐시·에러 화면 확인.|
|API ↔ 저장소·운영|Nginx 뒤 loopback, TLS, 데이터베이스 인증서 검증, Redis 사설·최소 권한. API 응답 private, no-store, CDN 캐시 비활성. 외부에 Actuator·관리 포트·원본 사건 경로 미공개.|배포 전 프록시 설정·복구·역할 검수. 민감 헤더/본문 로깅 차단.|
|공개 저장소와 CI|실제 사건·정답·이미지 원본, 계좌, 식별자·인증정보 제외. 공개 PR에 운영 시크릿 전달 금지. 워크플로 읽기 권한, 외부 액션 SHA 고정.|변경 목록·추적 파일·환경 템플릿 검사, 소유자 직접 diff 검수.|

기본안은 승인 전 데이터 수집을 끈다. 세션·게임·티켓 ID를 외부 서비스, 쿼리, Referer, 로그에 넣지 않는다. 서버 로그는 traceId·경로 템플릿·상태 코드·지연·오류 분류만 둔다. 사진에 보이는 단서는 의도된 공개 정보다. 종료 후 알게 된 해설을 사람이 공유하는 위험은 기술적으로 완전히 막을 수 없다.

설계 근거는 [Spring STOMP 인증](https://docs.spring.io/spring-framework/reference/web/websocket/stomp/authentication.html), [사용자 대상](https://docs.spring.io/spring-framework/reference/web/websocket/stomp/user-destination.html), OWASP [WebSocket](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html)·[CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) 지침이다.

## 한국 만 18세 이상 안내와 외부 분류의 경계

- 앱 진입 전 안내 페이지에서 국내 만 18세 이상 대상, 허구의 사건, 개인정보 입력 금지, 표준 질문만 기록하는 방식, 필요한 경우 외부 처리와 무료 서비스의 데이터 이용 가능성을 알린다. 체크박스는 “만 18세 이상입니다” 한 개다. 기본 해제 상태에서 진행 버튼은 비활성이다. 선택하면 진행할 수 있고 해제하면 다시 비활성이다. 새 방문과 초대 링크를 동일하게 검사한다. 생년월일·신분증·연락처를 수집하지 않는다. 화면 제작·키보드 조작·모바일·우회 경로 시험은 개발 착수 후 진행한다. 안내 화면의 동작만으로 제공자 요건 충족을 주장하지 않는다.
- 한국은 [지원 지역](https://aistudio.google.com/docs/available-regions)이다. [Google 약관](https://aistudio.google.com/docs/terms)은 미성년자 대상 또는 18세 미만이 이용할 가능성이 있는 서비스와 무료 입력 데이터 처리에 제한을 둔다. 운영자 나이와 업무·사업 목적, 공개 링크와 인스타그램을 통한 미성년자 유입 가능성, 연령 확인 절차, 서비스 제공 지역을 검증한다. 약관상 유료만 허용되는 유럽경제지역·영국·스위스 등으로 무료 구성이 제공되지 않는지 확인한다. 근거와 소유자 승인 전에는 실제 외부 호출을 차단한다. 요건이 맞지 않으면 무료 분류 호출과 혼합 공개를 보류한다. 게임 내 외부 분류 전송을 완전히 끈 사전 전용 출시안은 별도 검토할 수 있다.
- 원문은 입력창·서버의 해당 요청 처리 메모리에만 둔다. URL, 프록시·WAF·앱 요청 본문 기록, 검증 오류, 분석, 브라우저 영속 저장소, Redis·PG, 큐·추적·예외 보고, 학습용 파일에 넣지 않는다. 캐시 키는 검수한 표현의 키 기반 HMAC만 허용한다. 영수증 지문과 캐시 키의 용도·키를 분리한다. 합성 시험 자료로 저장 경로 전체를 검사한다.
- 무료 외부 처리 입력은 제품 개선·사람 검토 대상이 될 수 있다. [분류 계약](../architecture/QUESTIONS.md)에서 외부 제공을 허용한 어휘와 가상 대상만으로 재구성한 문장과 중립 분류 설명만 허용한다. 원문 전체·사진·실명·연락처·세션·위치·정답·핵심 여부·미공개 설명·질문 목록을 보내지 않는다. 불확실하면 전송하지 않는다. 형식 검사로 식별 정보 제거가 증명되지는 않는다.
- 제공자 키는 승인된 서버 전용 비밀 저장소에만 둔다. 로컬 .env, 브라우저, 저장소, CI에는 넣지 않는다. 전송 대상·모델·무료 프로젝트를 허용 목록으로 고정하고 과금 연결·임의 URL·도구 실행·추가 모델·재귀 호출을 금지한다. 모델 응답은 신뢰하지 않으며 해당 요청의 후보 번호만 다시 대조한다. 외부 호출 상한·세션별 속도·한 번의 처리 예약·본문 제한을 독립적으로 적용한다.
- Supabase 후보는 PostgreSQL 연결만 사용한다. 비공개 스키마, anon·authenticated·public 권한 회수, Data API 노출 대상 제외와 Realtime 비공개를 검증한다. 브라우저용 서비스 키·직접 SQL 접근을 제공하지 않는다.
