# 작업 진입점

1. [PRD](docs/product/PRD.md), [게임 규칙](docs/product/GAME_RULES.md), [ADR](docs/architecture/ADR.md), [통신 규약](docs/contracts/PROTOCOL.md)과 대상 폴더 AGENTS.md를 읽는다. 구조는 [시스템](docs/architecture/SYSTEM.md), 복구는 [상태](docs/architecture/STATE.md)·[Redis](docs/architecture/REDIS.md) 기준이다.
2. **항상 GitHub 이슈를 먼저 생성**한다. 번호 확인 전 브랜치·수정·커밋 금지. 같은 작업의 보완은 기존 이슈와 PR을 유지한다. [브랜치 전략](harness/WORKFLOW.md)에 따라 일반 작업은 `develop`에서 분기해 `develop`으로, `release/*`는 검수된 `develop`에서 `main`으로, `hotfix/*`는 `main`에서 `main`으로 보낸다. 긴급 수정 병합 후 별도 이슈의 `sync/*`에서 `main`을 `develop`으로 재통합한다. 두 유지 브랜치에 직접 커밋·push, 자동 승인·병합·배포 금지.
3. `make status`와 `make log`로 이슈·PR·현재 버전의 검증 이력을 확인한다. `make brief TASK=BE-04`처럼 [계획표](harness/backlog.yaml)에서 책임·의존성·수용 조건을 확인한다. [역할](harness/ROLES.md)·[절차](harness/WORKFLOW.md)에 따라 읽기 → 계획 → 구현 → 검증 → 검토 → 보고한다. 서버·프런트엔드 기능 구현은 `make brief`의 `gpt-6-luna` 기본값을 따른다. 이슈 범위를 넘는 리팩터링 금지.
4. 서버만 사실 답변·상태·등급·승패를 결정한다. 사진은 관찰용이다. 개인별 최대 9회 질문, 10턴째는 제출 또는 포기만 허용한다. 제출도 1턴이다. 시간 상한 없이 정답자 중 적은 턴 우선, 동수 공동 1등. 개인 실패는 상대를 종료시키지 않고 양측 실패는 승자 없음. 중복 매칭·차감·제출·저장을 차단한다. 미확인 사실·정답·분류·상대 질문, 경기 중 상대 턴과 개인 알림은 비공개다. 유료 차등 금지.
   - [질문 처리](docs/architecture/QUESTIONS.md)의 검수 사전과 로컬 캐시를 먼저 확인한다. 미해결 의미 분류에만 별도 검증·승인된 무료 Gemini를 허용한다. 로컬·CI는 모의 처리만. 실사용 원문 보관·미검수 표현 공유·자동 과금 전환 금지. 장애·한도에는 신규 시작을 막고 기존 판만 양쪽 로컬 처리한다.
5. 계약 변경 시 양측 DTO, 문서, 양성·음성 표본, 테스트를 같이 수정한다. `make verify`와 [관련 시험](docs/engineering/TESTING.md)을 실행한다. 실패를 삭제·비활성화하거나 미실행을 통과로 보고하지 않는다.
6. 실제 개인정보·원본 사건·운영 인증 정보·송금 정보를 파일, 프롬프트, 로그에 남기지 않는다. [보안](docs/engineering/SECURITY.md)과 [비용](docs/operations/COST.md) 준수. 핵심 제품·보안·동시성·비용 변경은 독립 검토와 승인 필요. 유료 자원·외부 설정·실데이터 변경·운영 배포는 명시적 개별 승인 전 금지.
7. 커밋·PR 제목은 `type: 요약 (#이슈번호)` 또는 `type(scope): 요약 (#이슈번호)`다. 기능은 `feat`, 수정은 `fix`를 쓴다. `git fetch origin` 후 `make git-check`로 확인한다. PR에 `Closes #번호` 한 줄, 파일·명령·결과·미실행·위험·롤백을 남기고 소유자 검수를 기다린다. Git에 규칙·검증기·공개 요약을 포함한다. `.tmp/harness/`의 개인 실행 기록은 올리지 않는다. 이슈 상태와 검토 기록이 기준이다. PR이 열려 있으면 DONE이 아니다.
