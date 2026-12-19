# 바람탐정 · Love Detective

사진 기반 연애 추리 1vs1 웹 게임의 **설계와 개발 하네스**다. React 실행 확인 화면과 Spring Boot 기동·DB·지표 연결까지만 제공한다. 개인별 최대 9회 자유 질문과 최종 제출을 포함한 10턴, 캐시·판정 규약을 검증한다. 실제 질문 처리·세션·게임·외부 AI 연동은 아직 없다. 최초 작업은 [이슈 #1](https://github.com/junhyung001/love-detective/issues/1)과 [하네스 보고서](HARNESS_REPORT.md)를 참고한다.

## 시작

macOS 또는 Linux에서 Git, Bash, GNU Make, Node.js 24와 npm, JDK 21, 로컬 Docker Engine과 Compose v2 이상이 필요하다. macOS는 설치된 JDK 21을 자동 선택한다. Linux는 JAVA_HOME을 21로 설정한다. 첫 실행은 패키지·이미지·Chromium을 내려받는다. Gradle 별도 설치는 필요 없다.

```sh
make status
make log
make setup
make verify
make brief TASK=PL-01
make dev
```

`make dev`는 [React 셸](http://127.0.0.1:5173)과 [Spring 상태](http://127.0.0.1:18080/actuator/health)를 연다. Ctrl+C로 종료한 다음 `make down`으로 이 프로젝트의 컨테이너만 내린다. 검증 중에는 dev를 종료한다. DB 볼륨은 남긴다. `make setup`은 기존 .env를 덮지 않는다. .env.example은 구조 설명용이다. 첫 생성 시 임의 로컬 비밀번호를 기록하므로 복사할 필요가 없다.

|명령|용도|
|---|---|
|`make status`, `make status OFFLINE=1`|현재 이슈·PR과 로컬 검증 확인. 네트워크 없이 마지막 확인 시각과 상태도 조회 가능|
|`make log`, `make log ISSUE=1`|로컬 검증·상태 이력과 Git에서 버전 관리한 하네스 변경을 확인|
|`make hooks`, `make git-check`|기존 훅을 보존하며 로컬 커밋 제목 검사 설치, 원격 이력과 작업 브랜치·커밋 검증|
|`make infra`, `make down`|루프백 PostgreSQL 15432, Redis 16379 기동·종료|
|`make lint`, `make contracts`|계획·보안 표식·포맷·타입과 REST/이벤트 검사|
|`make validate-content`|합성 사건 검증. 실자료는 [비공개 절차](content/PIPELINE.md) 사용|
|`make question-audit`|원문 없는 합성 질문 평가와 무료 호출 한도 시나리오. [입력 규약](docs/engineering/TESTING.md) 참조|
|`make test`, `make build`|Node·JUnit 하네스 시험, Vite dist와 Spring 실행 JAR|
|`make integration`, `make e2e`|로컬 연결·Lua·PG, 포트 14173의 브라우저 셸 확인|
|`make verify`|GitHub Actions와 같은 전체 기본 검사. Docker를 켜고 실행|
|`make load`|별도 설치한 k6가 PATH에 있을 때 로컬 health만 10회 확인|
|`make plan`, `make brief TASK=BE-04`|작업 순서·일자 확인, 에이전트용 지시서 출력|
|`make graph`|backlog.yaml 수정 후 Mermaid 그래프 재생성|

로컬 포트가 점유되면 기존 작업의 소유자를 확인한다. 다른 환경을 중지하거나 운영 주소로 우회하지 않는다. 기존 PG 볼륨과 .env가 달라지면 기존 로컬 설정을 복구한다. 임의로 데이터 볼륨을 삭제하지 않는다. Docker 원격 컨텍스트는 지원하지 않는다.

## 하네스의 버전과 기록

하네스 구조와 검증 코드는 저장소에서 함께 관리한다. 작업 단계의 기준은 GitHub 이슈다. `make status`는 브랜치 번호를 읽어 공개 이슈와 PR을 조회하며 main·develop에서는 `make status ISSUE=1`처럼 지정한다. `make verify`가 남긴 실행 이력과 마지막 상태 관측은 이 기기의 `.tmp/harness/events.jsonl`에만 저장한다. 파일이나 커밋이 달라지면 이전 결과는 STALE이다. [상태 읽는 법과 인계](harness/WORKFLOW.md)를 참고한다.

## 개발 지도

- [작업 진입점](AGENTS.md) · [역할과 모델 배정](harness/ROLES.md) · [이슈 선행 브랜치 전략](harness/WORKFLOW.md) · [백로그](harness/backlog.yaml) · [의존 그래프](harness/dependencies.mmd)
- [제품·흐름](docs/product/PRD.md) · [게임 규칙](docs/product/GAME_RULES.md) · [의사결정](docs/architecture/ADR.md)
- [시스템·도메인](docs/architecture/SYSTEM.md) · [질문·캐시·외부 분류](docs/architecture/QUESTIONS.md) · [상태 전이](docs/architecture/STATE.md) · [Redis](docs/architecture/REDIS.md) · [ERD](docs/architecture/ERD.md)
- [계약과 오류](docs/contracts/PROTOCOL.md) · [보안](docs/engineering/SECURITY.md) · [시험 범위](docs/engineering/TESTING.md)
- [일정·승인표](docs/operations/RELEASE.md) · [비용](docs/operations/COST.md) · [지표](docs/operations/METRICS.md) · [배포·복구](docs/operations/RUNBOOK.md) · [인스타그램 계획](docs/operations/MARKETING.md)

## 협업 순서

GitHub 이슈를 먼저 생성한다. [브랜치와 커밋 규칙](harness/WORKFLOW.md)에 따라 일반 작업은 `develop`에서 분기해 `develop`으로 PR을 연다. 예를 들어 `feat/23-guest-session`에서 `feat: 게스트 세션 발급 (#23)`으로 커밋한다. `git fetch origin` 후 `make git-check`와 `make verify`를 실행한다.

검수된 `develop`의 `release/*`와 `main`에서 분기한 `hotfix/*`만 `main` 대상으로 제안한다. 긴급 수정은 `sync/*`를 통해 `develop`으로 되돌려 반영한다. 소유자가 PR을 직접 검수하고 운영 배포는 별도로 승인한다. 원본 기획 입력, .env, 실사용 비공개 콘텐츠는 공개 저장소에서 제외한다.
