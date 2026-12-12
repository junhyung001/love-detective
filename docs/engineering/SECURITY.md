# 경계별 보안 설계

|경계·위험|P0 제어|검증 증거|
|---|---|---|
|브라우저 ↔ API, 세션 탈취/위조|서버 CSPRNG 32바이트 난수 opaque 토큰. `__Host-love` 쿠키 Secure, HttpOnly, SameSite=Strict, Path=/, Domain 없음. 서버는 digest 보관, 절대 24시간. 호스트·HTTPS·동일 사이트 필수. 클라이언트 식별자 불신.|쿠키 속성, 만료, 임의 토큰, 본인 외 자원 거부. 테스트 환경도 격리된 HTTPS에서 확인.|
|교차 출처와 CSRF|운영 앱 Origin 한 개 정확 일치, credentials 허용, Vary: Origin. OPTIONS에 GET/POST/DELETE와 Content-Type, X-Love-Client, X-CSRF-Token, Idempotency-Key만 허용. 시작은 전용 헤더·Origin, 이후 쓰기는 세션 결합 CSRF도 필요. null Origin·와일드카드·쿼리 토큰 금지.|다른 출처와 토큰 누락 차단, 세션 교체 강제 방지.|
|WSS /ws|핸드셰이크 쿠키와 Origin 확인, CONNECT에 CSRF 재확인. Principal 기준 개인 구독만, SEND·패턴 구독·타인 구독 거부. 하트비트·만료 때 세션 재검사, 페이로드 4KiB, 게스트당 소켓 3개 기본안.|인증·구독 거부 및 연결 종료 확인. 알림은 힌트와 판정 미포함.|
|명령·방 코드·과도한 요청|JSON 크기 4KiB, 엄격한 DTO, 미지 필드 거부. 세션 발급 IP당 분당 10, 코드 시도 IP·게스트 각각 분당 10, 조사 게스트 초당 5, 기타 쓰기 게스트 초당 3 후보. 429와 재시도 초 제공. 제한 키에 단기 HMAC, 신뢰한 프록시만 IP 복원.|비참여 게임과 없는 게임 동일 404. 임의 좌석·턴·시간·점수·미개방 증거 거부. 부하 시험과 업무 경합 시험은 분리.|
|초대·콘텐츠·정적 배포|초대 예시 `https://app.example.test/#join=012345`. 프래그먼트 읽은 직후 제거, 분석 초기화 전 정리. 결과 공유는 홈만. 앱에서 HTML 주입 금지. CSP 기본 self, 필요한 API·이미지·동의된 분석 도메인만 허용, frame-ancestors none, no-referrer. 승인 이미지 메타데이터 제거.|공개 파일 허용 목록·번들 검사, 브라우저 요청·저장소·캐시·에러 화면 확인.|
|API ↔ 저장소·운영|Nginx 뒤 loopback, TLS, 데이터베이스 인증서 검증, Redis 사설·최소 권한. API 응답 private, no-store, CDN 캐시 비활성. 외부에 Actuator·관리 포트·원본 사건 경로 미공개.|배포 전 프록시 설정·복구·역할 검수. 민감 헤더/본문 로깅 차단.|
|공개 저장소와 CI|실제 사건·정답·이미지 원본, 계좌, 식별자·인증정보 제외. 공개 PR에 운영 시크릿 전달 금지. 워크플로 읽기 권한, 외부 액션 SHA 고정.|변경 목록·추적 파일·환경 템플릿 검사, 소유자 직접 diff 검수.|

기본안은 승인 전 데이터 수집을 끈다. 세션·게임·티켓 ID를 외부 서비스, 쿼리, Referer, 로그에 넣지 않는다. 서버 로그는 traceId·경로 템플릿·상태 코드·지연·오류 분류만 둔다. 사진에 보이는 단서는 의도된 공개 정보다. 종료 후 알게 된 해설을 사람이 공유하는 위험은 기술적으로 완전히 막을 수 없다.

설계 근거는 [Spring STOMP 인증](https://docs.spring.io/spring-framework/reference/web/websocket/stomp/authentication.html), [사용자 대상](https://docs.spring.io/spring-framework/reference/web/websocket/stomp/user-destination.html), OWASP [WebSocket](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html)·[CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) 지침이다.
