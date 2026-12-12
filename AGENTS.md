# 작업 진입점

1. [PRD](docs/product/PRD.md), [게임 규칙](docs/product/GAME_RULES.md), [ADR](docs/architecture/ADR.md), [통신 규약](docs/contracts/PROTOCOL.md)과 대상 폴더 AGENTS.md를 읽는다. 구조는 [시스템](docs/architecture/SYSTEM.md), 복구는 [상태](docs/architecture/STATE.md)·[Redis](docs/architecture/REDIS.md) 기준이다.
2. **항상 GitHub 이슈를 먼저 생성**한다. 번호 확인 전 브랜치·수정·커밋 금지. 같은 작업의 보완은 기존 이슈와 PR을 유지한다. [브랜치 전략](harness/WORKFLOW.md)대로 main에서 짧은 작업 브랜치를 만들고 최종 검수는 소유자가 한다. 직접 main 반영, 자동 승인·병합·배포 금지.
3. `make brief TASK=BE-04`처럼 [계획표](harness/backlog.yaml)에서 책임·의존성·수용 조건을 확인한다. [역할](harness/ROLES.md)·[절차](harness/WORKFLOW.md)에 따라 읽기 → 계획 → 구현 → 검증 → 검토 → 보고한다. 이슈 범위를 넘는 리팩터링 금지.
4. 서버만 시간·상태·등급·승패를 결정한다. 플레이어별 10턴, 중복 매칭·차감·제출·저장 방지. 잠긴 힌트·정답·분류·상대 답안을 공개하지 않는다. 런타임 AI·유료 차등 금지.
5. 계약 변경 시 양측 DTO, 문서, 양성·음성 표본, 테스트를 같이 수정한다. `make verify`와 [관련 시험](docs/engineering/TESTING.md)을 실행한다. 실패를 삭제·비활성화하거나 미실행을 통과로 보고하지 않는다.
6. 실제 개인정보·원본 사건·운영 인증 정보·송금 정보를 파일, 프롬프트, 로그에 남기지 않는다. [보안](docs/engineering/SECURITY.md)과 [비용](docs/operations/COST.md) 준수. 핵심 제품·보안·동시성·비용 변경은 독립 검토와 승인 필요. 유료 자원·외부 설정·실데이터 변경·운영 배포는 명시적 개별 승인 전 금지.
7. PR에 Closes #번호, 파일·명령·결과·미실행·위험·롤백을 남기고 검수 대기한다. 이슈 상태와 검토 기록이 기준이다. PR이 열려 있으면 DONE이 아니다.
