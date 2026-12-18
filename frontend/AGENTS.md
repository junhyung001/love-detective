# Frontend

루트 지침과 docs/architecture/SYSTEM.md의 React 경계, docs/contracts/PROTOCOL.md를 먼저 읽는다. frontend/와 지정된 UI 테스트만 변경한다.

- 세션·CSRF는 쿠키와 탭 메모리로 제한한다. 서버 revision·개인 스냅샷 사용. 상대 진행은 공개 DTO 범위만 허용한다.
- 설계상 서버만 판정한다. 원본 사건 JSON, 질문 사전·미확인 사실, 핵심 분류, 정답표, 서버 환경변수, 운영 분석 ID를 소스·정적 파일·빌드에 넣지 않는다.
- 한국 만 18세 이상 안내 확인란 1개와 진행 버튼, 확대·키보드·터치와 한글 조합, 질문 원문 비저장, 표준 질문·답과 개인 단계만 표시, 9회 뒤 제출·포기만 허용, 양측 종료 후 질문 수와 사용 턴 표시, LOCAL_ONLY 전환, 느린 사진·연결 복구·제출 중복 방지 검증. `npm run build -w frontend` → `make e2e` → `make verify`. 현재 브라우저 시험은 셸만 다룬다. 새 UI에는 실제 사용자 경로 시험을 추가한다.
