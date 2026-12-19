# 바람탐정 · 개발 하네스 보고서

2026-12-19 KST · [이슈 #1](https://github.com/junhyung001/love-detective/issues/1) · [PR #2](https://github.com/junhyung001/love-detective/pull/2) · [브랜치·커밋 정책 이슈 #3](https://github.com/junhyung001/love-detective/issues/3) · [단계별 검토 기록](docs/AUDIT.md)

**로컬 개발에 필요한 골격과 검증 환경을 준비했다.** 소유자가 초기 PR #2를 승인해 `main`에 병합했다. 후속 브랜치 정책 검수와 12월 24일 출시 결정은 별도다. 이번 작업은 제품 설계, 계약, 하네스와 환경 검증까지다. 사진 게임·게스트·질문 처리·매칭·채점·실시간 서비스·안내 화면을 구현하지 않았다.

## 12월 18일 첫 작업

1. `make status ISSUE=3`과 `make log ISSUE=3`으로 [브랜치 정책](harness/WORKFLOW.md)의 검증 버전과 `develop` 병합 여부를 확인한다. `develop`은 PR #2가 병합된 `main`의 `b010147`에서 만들었다.
2. **PL-01에 해당하는 새 GitHub 이슈부터 생성**한다. 번호를 확인하고 최신 `origin/develop`에서 [브랜치 규칙](harness/WORKFLOW.md)에 따라 분기한다. `make setup`, `make verify`, `make brief TASK=PL-01`로 계약과 승인 보류 사항을 대조한다.
3. 첫 2건으로 사건당 사전 작성·검수 시간을 측정한다. [7일 계획](docs/operations/RELEASE.md)의 P0 67시간 중 첫날 계획은 10시간이며 19일과 20일은 각 12시간이다. 착수 지연·검수 대기와 남은 시간을 반영해 다시 산정한다. 필수 수용 조건을 충족하지 못하면 출시를 보류한다. 목표 수량·일정 변경은 소유자가 결정한다.

## 하네스 상태·이력 점검

처음에는 이슈가 작업 단계, PR과 감사 문서가 검증 근거를 보관했다. 하네스에서 현재 상태나 실행 이력을 바로 확인할 명령이 없어 다음과 같이 보완했다.

|확인할 내용|명령과 동작|
|---|---|
|작업 단계·미병합 여부|`make status`가 브랜치의 이슈 번호와 공개 GitHub 이슈·PR을 대조한다. `make status ISSUE=1`로 직접 지정할 수 있다. 열린 PR에 DONE을 붙이면 CHECK_REQUIRED다.|
|오프라인|`make status OFFLINE=1`은 마지막 관측 시각을 표시한다. 조회 기록이 없으면 UNKNOWN이다.|
|로컬 실행과 변경 이력|`make log` 또는 `make log ISSUE=1`이 개인별 검증·상태 관측과 하네스 커밋을 보여준다. 별도 원격 쓰기나 자동 승인은 없다.|
|검증 유효성|`make verify`가 시작·결과·실패 단계를 남긴다. 작업 중 변경은 CHANGED로 실패한다. 이후 HEAD나 파일이 바뀌면 STALE이다. 이전 실행의 PASS를 새 버전에 적용하지 않는다.|

**Git 관리 범위**는 하네스 구조·스크립트·규약·테스트·공개 검증 요약이다. `.tmp/harness/events.jsonl`은 로컬 전용이다. 원격 본문과 콘솔 출력은 기록하지 않는다. Git 추적을 강제로 추가하면 소스 검사가 거부한다. 새 기기에서는 이슈·PR·커밋과 CI를 확인하고 다시 검증한다.

## 구축 범위

|영역|저장소 진입점|
|---|---|
|제품|[PRD·사용자 흐름·수용 기준](docs/product/PRD.md) F1~F10·N1~N6, [규칙](docs/product/GAME_RULES.md)|
|설계|[시스템과 도메인](docs/architecture/SYSTEM.md), [상태 전이](docs/architecture/STATE.md), [질문 처리](docs/architecture/QUESTIONS.md), [Redis](docs/architecture/REDIS.md), [ERD](docs/architecture/ERD.md), [보안](docs/engineering/SECURITY.md), [ADR 15개](docs/architecture/ADR.md)|
|계약|[오류·통신 규약](docs/contracts/PROTOCOL.md), [REST 12개](docs/contracts/openapi.yaml), [개인 STOMP 신호 10개](docs/contracts/asyncapi.yaml), [사건](docs/contracts/case.schema.json)·[분류](docs/contracts/classifier.schema.json)·[분석 이벤트 16종](docs/contracts/analytics.schema.json)|
|협업|[루트와 영역별 지침](AGENTS.md), [역할·모델·인수인계](harness/ROLES.md), [작업 템플릿](.github/ISSUE_TEMPLATE/task.md), [PR 검수 항목](.github/pull_request_template.md), [CI](.github/workflows/ci.yml)|
|개발·시험|[설치와 Make 명령](README.md), [검증 계층과 인수 시험](docs/engineering/TESTING.md), [콘텐츠 제작·검수](content/PIPELINE.md)|
|운영|[Grafana와 사업 지표](docs/operations/METRICS.md), [비용과 한도](docs/operations/COST.md), [배포·장애](docs/operations/RUNBOOK.md), [인스타그램 전략](docs/operations/MARKETING.md)|
|일정|[44개 작업](harness/backlog.yaml) 중 P0 34개, P1 8개, P2 2개. [선행 관계](harness/dependencies.mmd), [12/18~31 계획과 출시 승인표](docs/operations/RELEASE.md)|

## 주요 결정과 근거

- **소유자 확정**. 같은 사진을 보고 각자 최대 9번 새 사실을 확인한다. 제출도 1턴이며 질문 2회 뒤 제출은 3턴이다. 마지막 포기는 9회·10턴, 제출 전 이탈·단절은 그때까지 사용한 턴만 기록한다. 확정된 제출은 이탈 후에도 유지한다.
- 맞는 결론과 선택한 핵심 근거 1개는 정답, 2개는 완벽한 정답이다. 정답자 중 사용 턴이 적은 쪽이 이긴다. 동수는 공동 1등, 두 사람 모두 실패하면 승자가 없다. 시간 상한을 두지 않는다. 등급·시간은 순위에 영향을 주지 않는다.
- 개인 실패 뒤 상대의 추리를 보장한다. 진행 중에는 상대 접속·개인 종료 여부만 공유한다. 두 사람 모두 종료해야 결과를 만든다. 서버가 명령을 처리하고 개인 STOMP 신호 뒤 REST로 다시 읽어 유실과 순서 역전을 복구한다.
- 단일 Spring 프로세스와 Redis Lua로 중복 매칭·차감·제출을 방지하도록 설계했다. 검색과 외부 분류 대기는 Lua 밖에서 처리한다. 게임별 저장 대기 항목과 PostgreSQL 기본 키·두 좌석·결과 해시 대조로 중복 저장을 방지한다. 실제 경합 시험은 후속 구현에서 실시한다.
- 한국 만 18세 이상 안내 확인란 1개와 진행 버튼은 설계·검수 기준만 정했다. 실사용 원문을 보관하지 않고 검수된 표현만 재사용한다. 우선 검토 대상은 외부 질문 전송을 끈 사전 전용 구성이다. 혼합 구성의 장애·한도에는 신규 시작을 닫고 진행 중 두 좌석만 로컬로 전환한다.
- 1인 작업 기준으로 이슈 하나에 짧은 브랜치 하나와 검수 PR 하나를 유지한다. 특별히 요청한 경우에만 병렬 작업을 분리한다. 이번에는 단일 세션에서 자기검토했다. 최초 빈 저장소의 main에 파일 없는 PR 기준점 `160d4ba`를 만든 이후 모든 파일은 작업 브랜치에만 제안했다. 에이전트는 승인·병합·운영 배포를 수행하지 않았다.
- 개발 통합은 `develop`, 출시 기준은 `main`이다. 일반 변경은 `develop`으로, 검수된 `release/*`와 긴급 `hotfix/*`만 `main`으로 제안한다. 긴급 변경은 `sync/*` PR로 다시 통합한다. 커밋과 PR 제목은 `feat: 게스트 세션 추가 (#23)`처럼 유형·설명·이슈 번호를 명시한다.

## 실행한 검증

로컬 macOS arm64, Node 25.2.1, npm 11.6.2, Java 21, Gradle 9.5.1, Docker Compose 5.1.4. CI는 Ubuntu, Node 24, Temurin 21을 사용한다. 검사 건수는 하위 명령을 중복 합산하지 않았다.

|명령|관찰한 결과|
|---|---|
|`make setup`, `make dev`, `make down`|12/12 최초 구축 시 설치, 5173·18080 기동과 정상 종료, 볼륨 유지 확인. 12/18에는 기존 환경을 재사용했다.|
|`make plan`, `make graph`, `make brief TASK=PL-01`, `make brief TASK=BE-04`|작업 순서·일정·P0 연결, 그래프 재생성과 지시서 확인.|
|`make brief TASK=<작업 ID>` 44건, `node --test tests/workflow.test.mjs`|서버 16건과 프런트엔드 7건에만 `gpt-6-luna` (medium) 표시. 나머지 21건은 기존 역할 유지. 지시서 생성은 실행 중인 세션의 모델을 변경하지 않는다. 워크플로 시험 6건 통과.|
|`make status`, `make status OFFLINE=1`, `make log ISSUE=1`|이슈 #1의 PR #2가 열린 상태와 병합된 상태, #3 조회, 이전 기록·검증 중·PASS·파일 변경 후 STALE 확인.|
|`make hooks`, `make git-check`, `node --test tests/git-policy.test.mjs`|12/18 로컬 커밋 훅과 이슈 #3의 develop 대상 경로를 확인했다. 임시 저장소에서 기존 훅 보존, 중간 커밋 오류, 출시·긴급 수정·재통합을 검증했다.|
|`node --test tests/activity.test.mjs`|6건 통과. 임시 Git 저장소에서 고의 실패·검증 중 변경·잘못된 완료 상태와 진단 정보 보호 확인.|
|`make contracts`, `make validate-content`|계약 19건, 합성 콘텐츠 28건 통과. 15개 판정 표본, 턴 조합과 비공개 정보, 질문 표현 중복, 잘못된 핵심 근거·이미지 차단 확인.|
|`make question-audit`|합성 4건 중 정답 가능한 3건, 로컬 일치 2건, 미해결 1건, 올바른 유보 1건, 오탐 0건. 80·90·95% 가정별 분당 요청·토큰과 일일 건수 계산. 외부 호출 0건.|
|`make verify`, `bash harness/scripts/java.sh test --rerun-tasks`|12/19 Node 70건 통과, 실패·건너뜀 0건. JUnit 2건은 12/18 캐시 없이 별도 재실행해 실패 0건. 문서 링크·Git 포함 범위·타입·포맷·Compose 구문 확인.|
|`make build`, `make integration`|Vite·Spring JAR 빌드, 로컬 health UP·JVM 지표, PostgreSQL 임시 PK 중복 1행 후 롤백, Redis Lua 작업자 10개로 원자 증가 100회 확인.|
|`make e2e`|Chromium 360·1280px에서 셸 격리, 외부 요청 차단, 임시 WebP 디코딩, 해시 변경·미승인·9건 거부와 합성 10건 통과.|
|`make load`|별도 준비한 k6 2.4.0을 PATH에 넣어 로컬 health만 2 VU 10/10 성공. 12/18 표본 p95 13.49ms. 게임 처리량은 측정 전이다.|

초기 결과는 [PR #2의 검사](https://github.com/junhyung001/love-detective/pull/2/checks), 후속 결과는 [이슈 #3](https://github.com/junhyung001/love-detective/issues/3)의 연결 PR과 커밋별 CI에서 확인한다. 이슈 선행 여부, 제목·번호·대상과 커밋 이력을 검사한다. GitHub 저장소의 브랜치 보호 설정은 변경하지 않았다.

## 발견과 수정

- 기존 등급·시간 우선 규칙과 자동 종료, 이탈 즉시 상대 승리 조건을 교체했다. 개인 종료와 전체 종료를 분리하고 이전 게임이 이탈자의 새 활동을 변경하지 않도록 했다.
- 상대 진행 횟수를 유추할 수 있는 알림을 개인 신호로 제한했다. 잠긴 사실·분류·입력 원문의 공개와 비공개 검사 자료의 오류 출력에 반례를 추가했다.
- 구조와 이력이 분산되어 이전 검증의 유효성을 확인하기 어려웠다. 이슈를 기준으로 조회하고 실제 작업 트리와 실행 기록을 연결했다. 오프라인 캐시를 최신 상태로 단정하지 않는다.
- 초기 CI 의존성 해석 실패를 저장소 경로 보완으로 해결했다. 재개 시 로컬 Docker가 꺼져 있어 시작 후 검증했다. 원본 기획 입력과 실제 사건 파일은 공개 목록에 넣지 않았다.

## 미해결 사항과 승인 요청

|구분|확인하거나 승인할 내용|
|---|---|
|소유자 검수|후속 브랜치 정책의 PR 대상·검증·병합 방식을 확인한다. 출시 전 단절 유예 15초, 재대결 30초, 인증 갱신, 데이터 보존과 장애 시 복구 불가 판의 무효 기준을 검토한다. 장기 접속이 배포를 지연시킬 수 있다.|
|콘텐츠·개인정보|실제 승인 사건은 0건이다. 출시 전 10건 제작·검수, 저작권·연령 안내·수집 동의·보존·후원 수단과 홍보 문구에 별도 확인이 필요하다. 사건당 대표 100개 × 유사 표현 10개와 정확 적중률 95%는 개선 목표다.|
|외부 분류|무료 Gemini의 [이용 조건](https://aistudio.google.com/docs/terms), 대상 지역·연령 절차·데이터 사용·[한도](https://aistudio.google.com/docs/rate-limits#gemini-decision)와 별도 승인 전에는 사용하지 않는다. 실제 한국어 적중률·오탐·호출량은 미측정이다.|
|운영·비용|Cloudflare Pages, IPv6 전용 Lightsail 1GB와 Supabase 무료 PostgreSQL은 [월 기본료 $5 후보](docs/operations/COST.md)다. 실제 리전·IPv4/6 연결·TLS·RSS·백업·송신·세금과 무료 한도 확인이 필요하다. 자원 생성·계정 변경·유료 전환·배포는 개별 승인 대상이다.|
|구현 후 시험|두 모드 경기 E2E·STOMP 권한·실제 매칭 및 동시 제출·저장 재시도·장기 접속·외부 분류 차단·모바일 실기기·100명 부하·운영 대시보드와 복원 훈련은 미실행이다.|

## 공개 파일 93개

최초 빈 main 이후 공개 파일 전체다. 초기 90개에 커밋 훅, 커밋 검사기, Git 통합 시험을 추가했다. 하네스 구조는 `harness/` 아래 21개이며 별도 테스트·CI·진입 문서도 함께 관리한다.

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
docs/architecture/QUESTIONS.md
docs/architecture/REDIS.md
docs/architecture/STATE.md
docs/architecture/SYSTEM.md
docs/contracts/PROTOCOL.md
docs/contracts/analytics.schema.json
docs/contracts/asyncapi.yaml
docs/contracts/case.schema.json
docs/contracts/classifier.schema.json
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
harness/hooks/commit-msg
harness/scripts/activity.mjs
harness/scripts/bootstrap.sh
harness/scripts/commits.mjs
harness/scripts/compose.sh
harness/scripts/content.mjs
harness/scripts/env.mjs
harness/scripts/guard.mjs
harness/scripts/issue.mjs
harness/scripts/java.sh
harness/scripts/local.mjs
harness/scripts/plan.mjs
harness/scripts/probe.sh
harness/scripts/questions.mjs
harness/scripts/schema.mjs
harness/scripts/verify.sh
harness/scripts/wrapper.mjs
package-lock.json
package.json
tests/activity.test.mjs
tests/boundaries.test.mjs
tests/content.test.mjs
tests/contracts.test.mjs
tests/e2e/pack.mjs
tests/e2e/shell.mjs
tests/fixtures/cache-evaluation.json
tests/fixtures/case.json
tests/fixtures/messages.json
tests/fixtures/pixel.webp
tests/fixtures/verdict-vectors.json
tests/git-policy.test.mjs
tests/integration/probe.sh
tests/integration/probe.sql
tests/performance/health.js
tests/questions.test.mjs
tests/workflow.test.mjs
```
