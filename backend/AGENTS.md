# Backend

루트 지침과 docs/architecture/{STATE,REDIS,ERD}.md, docs/engineering/SECURITY.md, docs/contracts/openapi.yaml을 읽는다. backend/ 및 지정된 통합 시험만 변경한다.

- Java 21 단일 앱. 인증·참여·권한·시각을 매 명령 검증하고 개인별 허용 목록으로 응답한다. 엔티티 직접 직렬화 금지.
- [질문 경계](../docs/architecture/QUESTIONS.md)를 지킨다. 분류는 사전 연결만 담당한다. Redis 예약과 확정 사이에서만 외부 I/O를 수행하고 양측 로컬 전환·늦은 응답·사실 중복을 다시 검증한다. 로컬·CI에서는 공급자를 호출하지 않는다.
- 제출은 1턴, 9개 사실 뒤에는 제출·포기만 허용한다. 이탈·단절은 미종료 좌석만 실패시킨다. 개인 종료 불변, 두 좌석이 모두 끝나야 한 번만 판정한다.
- Lua 한 전이에 필요한 선검증과 원자 변경을 모은다. Redis·PG 간 재시도와 PK·좌석 중복 검증 필수. pending은 저장 확인 전 만료 금지. JVM 메모리·무한 대기·고카디널리티 증가를 검토한다.
- `make test`, `make integration`, `make verify`와 해당 경합·롤백 시험. 현재 검증용 Lua를 게임 스크립트 대용으로 보고하지 않는다. 파괴적 마이그레이션은 중단하고 별도 승인받는다.
