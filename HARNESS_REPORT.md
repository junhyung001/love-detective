# 바람탐정 · 개발 하네스 최종 보고서

2026-12-12 · [이슈 #1](https://github.com/junhyung001/love-detective/issues/1) · `chore/1-development-harness` → `main` · [단계별 검토 기록](docs/AUDIT.md)

**12월 18일 로컬 개발 착수 가능. 12월 24일 출시는 미승인.** 이 저장소는 검증 환경과 개발 기준을 제공한다. 게스트 발급, 매칭, 조사, 채점, 결과 저장, 실시간 통신 등 서비스 기능을 구현하지 않았다.

## 무엇을 만들었나

|영역|검토 진입점과 범위|
|---|---|
|제품|[PRD와 범위](docs/product/PRD.md) F1~F9·N1~N6, [규칙과 예시](docs/product/GAME_RULES.md), 사용자 흐름·수용 조건|
|설계|[시스템과 모듈](docs/architecture/SYSTEM.md), [상태와 경합](docs/architecture/STATE.md), [Redis 복구](docs/architecture/REDIS.md), [ERD](docs/architecture/ERD.md), [보안](docs/engineering/SECURITY.md), [ADR 10개](docs/architecture/ADR.md)|
|계약|[통신·오류](docs/contracts/PROTOCOL.md), [REST 12개](docs/contracts/openapi.yaml), [개인 STOMP 알림 9종](docs/contracts/asyncapi.yaml), [사건](docs/contracts/case.schema.json)·[분석 이벤트 16종](docs/contracts/analytics.schema.json)|
|개발 하네스|[진입 규칙](AGENTS.md), [복수 역할과 모델](harness/ROLES.md), [이슈·PR·검수 절차](harness/WORKFLOW.md), [명령과 설치](README.md), [시험표](docs/engineering/TESTING.md)|
|운영|[제작·사람 승인](content/PIPELINE.md), [Grafana와 사업 지표](docs/operations/METRICS.md), [비용](docs/operations/COST.md), [배포·장애](docs/operations/RUNBOOK.md), [인스타그램](docs/operations/MARKETING.md)|
|계획|[41개 작업](harness/backlog.yaml) P0 32개, P1 8개, P2 1개. [의존 그래프](harness/dependencies.mmd)와 [14일 일정·7일 MVP 승인표](docs/operations/RELEASE.md)|

## 결정과 근거

- **소유자 확정** 결론이 맞고 선택한 핵심 증거가 1개면 정답, 2개면 완벽한 정답. 7회 조사한 완벽한 정답 B가 2회 정답 A를 이긴다. 같은 정답 등급은 적은 조사 횟수, 짧은 서버 제출 소요시간 순이다. 재열람과 배경 터치는 비용이 없다. 기존 점수 합산식은 폐기했다.
- **설계 기본안** 서버만 시간·정답·승패를 결정한다. REST 쓰기와 개인 STOMP 갱신 신호를 분리하고 본인 상태로 재동기화한다. 비공개 원본과 초기 DTO, 개인 발견 정보, 결과를 구분한다. 게임 중 AI 호출이 없다.
- 단일 프로세스·Redis Lua로 경합을 직렬화한다. DB 경계를 넘는 결과는 미저장 상태를 보존하고 게임 PK와 두 좌석, digest로 재시도를 확인한다. 이는 개발할 규약이며 아직 정합성 실증 전이다.
- **협업** 공개 원격이 비어 있어 이슈 생성 후 main에 빈 기준 커밋 `160d4ba`만 추가했다. 모든 파일은 작업 브랜치에서 제안한다. CI가 브랜치·연결된 이슈·생성 순서를 확인한다. 사용자 직접 검수와 수동 병합을 유지한다. 모델·병렬 작업은 운영 제안이고 이번 작업은 단일 세션 자기검토다.

## 실제 검증

로컬 macOS arm64, Node 25.2.1, npm 11.6.2, JDK 21.0.9, Gradle 9.5.1, Spring Boot 4.1.3, Compose 5.1.4. CI는 Ubuntu·Node 24·Temurin 21이다. 외부 계정 설정은 변경하지 않았다.

|명령|결과|
|---|---|
|`make setup`, `bash harness/scripts/java.sh clean`|PASS. npm ci 207개, Gradle Wrapper 체크섬, Java 21 선택, Playwright Chromium 준비와 클린 빌드 확인.|
|`make verify`|PASS. 최종 Node 32건·JUnit 2건, 실패 0. 아래 하위 검사는 중복 합산하지 않는다.|
|`make lint`, `make brief TASK=PL-01`, `make brief TASK=BE-04`|PASS. 의존성·문서 경로·금지 파일·CI 규약·Compose 구문·포맷·타입, 지시서 확인.|
|`node --test tests/contracts.test.mjs`, `make validate-content`|PASS. 표준 파서와 JSON Schema, 공개 필드, 9개 판정 예시 형식, 행동 종류와 출처, 비정상 표본. 판정 로직 실행 전이다.|
|`make build`, `make integration`|PASS. Vite, bootJar, 로컬 health UP·JVM 지표. PostgreSQL 임시 PK 중복 1행 및 rollback. Redis 작업자 10개로 Lua 증가 100회 확인.|
|`make e2e`|PASS. Chromium 컨텍스트 2개(360/1280px) 셸과 WebP 디코딩. 임시 1건에 한해 변경 해시·미승인·최소 수량 미달 거부.|
|`make load`|PASS. 별도로 체크섬을 확인한 k6 2.4.0을 PATH에 추가했다. 로컬 health 2 VU 10회 성공, p95 14.14ms. 게임 서버 목표 달성 증거로 사용하지 않는다.|
|`make dev`, `make down`|PASS. 5173 화면과 18080 health, 정상 종료. 로컬 DB 볼륨 유지.|
|`npm audit --audit-level=high`|실행 시점 npm 보고 0건. 전체 보안 감사 범위와 다르다.|

위 표는 로컬 검증 기록이다. [PR #2](https://github.com/junhyung001/love-detective/pull/2)의 첫 CI는 Spring Boot 플러그인 해석에서 실패했다. 세 저장소의 POM 응답을 대조하고 Maven Central 미러와 Gradle Plugin Portal을 추가했다. 후속 원격 검사 상태는 [Actions](https://github.com/junhyung001/love-detective/actions/workflows/ci.yml)에서 해당 SHA로 확인한다. CI 실패 시 병합하지 않는다. 저장소의 필수 검사 강제 설정은 변경하지 않았다.

## 발견과 수정

1. 점수식의 명목 100점·실제 96점 차이와 횟수 우선순위 충돌을 등급·횟수·시간 비교로 해소했다.
2. 대기방 이탈이 새 게임에 늦게 도착하는 경우에 gameId를 비교한다. 상대가 먼저 결과에서 나가도 본인 종료 상태가 사라지지 않게 했다.
3. 기본 Java 17과 프로젝트 21 차이는 실행기에서 해결했다. 로컬 Docker 기동과 샌드박스의 네트워크·포트 제한은 승인된 실행 환경에서 검증했다.
4. 초기 종료 시험에서 Vite SIGTERM이 143으로 끝나 정상 종료 처리를 구분했다. 추가 콘텐츠 검사 중 Chromium ICCP 청크로 정상 표본이 거부돼 메타데이터 없는 정상 표본과 금지 표본을 나눴다. 수정 후 재검증했다.
5. 원본 기획문서, 실제 사건과 승인 파일, .env, 개인 정보와 로컬 로그를 공개 파일에서 제외했다. 공개 표식 검사는 누출을 완전히 증명하지 못하므로 구현 후 네트워크·번들 검토가 필요하다.

## 미해결 조건과 소유자 결정

|상태|결정 또는 증빙|
|---|---|
|승인 대기|가칭 공개, 180초 종료·15초 유예·30초 재대결, 1~2개 증거 선택 세부 예외, 터치 UX, 장애 시 무효·유실 범위. [ADR](docs/architecture/ADR.md) 참조.|
|승인 대기|개인정보·분석 동의·보존, 실제 송금 수단, 콘텐츠별 공개, PR 검수와 별도 배포 승인. 이번 작업에서는 실제 데이터를 보내지 않았다.|
|BLOCKED · 운영|[월 기본료 $5 후보](docs/operations/COST.md)의 리전·IPv6·DNS·TLS·DB·Grafana 발신·RSS·무료 한도·세금·초과 비용 미확인. 구매·설정 변경·배포를 진행하지 않았다. 비용 발생 전 항목별 승인 필요.|
|NOT_RUN · 구현 이후|두 모드 실제 E2E·STOMP·세션 권한·동시 조사 100건·동시 제출·PG 장애 복구·실기기·100명 혼합 부하·운영 대시보드·실제 30건 검수. 실제 승인 콘텐츠는 0건이다.|

## 12월 18일 첫 작업

하네스 PR 검수·병합 상태를 확인하고 **PL-01 GitHub 이슈를 먼저 생성**한다. 해당 번호로 main에서 작업 브랜치를 만든 뒤 `make setup` → `make verify` → `make brief TASK=PL-01`을 실행한다. 미확정 규칙과 수집 범위를 확인한 후 BE-01·FE-01과 첫 비공개 사건 2건으로 넘어간다. P0 추정 63시간 중 콘텐츠에 12시간을 배정했다. 2건 실측이 평균 24분을 넘으면 목표와 일정 충돌을 공유하고 승인 없이 30건 목표를 줄이지 않는다.

## 생성 파일 83개

공개 PR 대상만 나열한다. 원본 PROJECT_CONTEXT.md는 로컬에 변경 없이 유지한다.

```text
.env.example
.gitattributes
.github/ISSUE_TEMPLATE/task.md
.github/pull_request_template.md
.github/workflows/ci.yml
.gitignore
.nvmrc
AGENTS.md
HARNESS_REPORT.md
Makefile
README.md
backend/AGENTS.md
backend/build.gradle
backend/gradle.properties
backend/gradle/wrapper/gradle-wrapper.jar
backend/gradle/wrapper/gradle-wrapper.properties
backend/gradlew
backend/gradlew.bat
backend/settings.gradle
backend/src/main/java/dev/lovedetective/LoveApplication.java
backend/src/main/resources/application.yaml
backend/src/test/java/dev/lovedetective/RuntimeTest.java
compose.yaml
content/AGENTS.md
content/PIPELINE.md
docs/AUDIT.md
docs/architecture/ADR.md
docs/architecture/ERD.md
docs/architecture/REDIS.md
docs/architecture/STATE.md
docs/architecture/SYSTEM.md
docs/contracts/PROTOCOL.md
docs/contracts/analytics.schema.json
docs/contracts/asyncapi.yaml
docs/contracts/case.schema.json
docs/contracts/openapi.yaml
docs/engineering/SECURITY.md
docs/engineering/TESTING.md
docs/operations/COST.md
docs/operations/MARKETING.md
docs/operations/METRICS.md
docs/operations/RELEASE.md
docs/operations/RUNBOOK.md
docs/product/GAME_RULES.md
docs/product/PRD.md
frontend/AGENTS.md
frontend/index.html
frontend/package.json
frontend/src/main.tsx
frontend/src/style.css
frontend/tsconfig.json
harness/ROLES.md
harness/WORKFLOW.md
harness/backlog.yaml
harness/dependencies.mmd
harness/scripts/bootstrap.sh
harness/scripts/compose.sh
harness/scripts/content.mjs
harness/scripts/env.mjs
harness/scripts/guard.mjs
harness/scripts/issue.mjs
harness/scripts/java.sh
harness/scripts/local.mjs
harness/scripts/plan.mjs
harness/scripts/probe.sh
harness/scripts/schema.mjs
harness/scripts/verify.sh
harness/scripts/wrapper.mjs
package-lock.json
package.json
tests/boundaries.test.mjs
tests/content.test.mjs
tests/contracts.test.mjs
tests/e2e/pack.mjs
tests/e2e/shell.mjs
tests/fixtures/case.json
tests/fixtures/messages.json
tests/fixtures/pixel.webp
tests/fixtures/verdict-vectors.json
tests/integration/probe.sh
tests/integration/probe.sql
tests/performance/health.js
tests/workflow.test.mjs
```
