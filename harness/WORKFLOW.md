# 개발, 검토, 릴리스

## 브랜치와 PR

[GitHub 이슈](../.github/ISSUE_TEMPLATE/task.md)를 먼저 만들고 번호를 확인한다. 계획 ID는 GitHub 번호와 별개다. 리뷰 보완은 기존 이슈·PR에 이어 쓰고, 병합 후 변경은 새 이슈로 시작한다. `main`과 `develop`만 계속 유지한다. 두 브랜치에 직접 커밋·push하거나 이력을 재작성하지 않는다.

|목적|분기점|짧은 브랜치 예시|PR 대상|소유자 병합 방식|
|---|---|---|---|---|
|기능·일반 수정·문서·정비|`origin/develop`|`feat/23-guest-session`, `fix/24-turn-count`|`develop`|Squash 또는 merge commit|
|출시 후보 고정|`origin/develop`의 검수된 SHA|`release/30-v0-1-0`|`main`|Merge commit|
|출시 기준의 긴급 수정|`origin/main`|`hotfix/31-session-cookie`|`main`|Squash 또는 merge commit|
|긴급 수정 재통합|`origin/develop`에서 분기 후 `origin/main` 병합|`sync/32-session-cookie`|`develop`|Merge commit|

`main`은 기본 브랜치이자 출시 기준이고 `develop`은 통합 시험 기준이다. 실제 운영 버전은 배포 승인 기록의 SHA로 확인한다. 표의 번호는 예시다. 이슈당 브랜치·PR 하나를 사용한다. 일반 브랜치 유형은 아래 커밋 유형과 같다. 이름은 `유형/이슈번호-짧은-설명`이고 설명에는 소문자 영문과 숫자, 단어 사이 하이픈만 허용한다.

### 일반 작업

1. 이슈 URL·수용 조건·선행 PR 병합과 승인을 확인한다. `make status`, `make log`로 이전 검증을 읽고 작업 트리가 깨끗한지 확인한다. 예를 들어 이슈 #23이면 `git fetch origin` 후 `git switch --no-track -c feat/23-guest-session origin/develop`을 실행한다.
2. 파일을 경로별로 스테이징하고 `git diff --cached`와 `git diff --cached --check`를 검토한다. 예를 들어 `git commit -m "feat(session): 게스트 세션 발급 (#23)"`으로 커밋한다.
3. `git fetch origin` 후 `make git-check`와 `make verify`를 실행한다. 일반·긴급·재통합 브랜치가 대상보다 뒤처졌다면 최신 대상을 **작업 브랜치에서** 병합하고 충돌 해결과 검증을 반복한다. 공유 브랜치 강제 push는 금지한다.
4. `git push -u origin HEAD` 후 [PR 템플릿](../.github/pull_request_template.md)으로 **표의 대상**을 명시한다. 이슈 번호가 일치하는 `Closes #23` 한 줄을 단독으로 두고 이슈에도 PR 링크를 남긴다. 소유자가 대상·차이·검증 SHA·이슈 선행을 확인하고 직접 병합한다. 같은 계정이 작성한 경우 검수 의견을 남긴다.
5. [GitHub의 종료 키워드](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)는 기본 브랜치 대상에서만 작동한다. `develop` 대상도 하네스가 본문의 번호를 대조한다. 소유자는 병합·수용 증거를 확인한 뒤 이슈에 DONE을 기록하고 열려 있으면 직접 닫는다. 작업 브랜치는 필요가 끝난 뒤 정리한다. 승인·병합·배포를 자동 실행하지 않는다.

### 커밋·PR 제목

[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)의 유형과 선택적 범위를 사용하고 이슈 번호를 끝에 붙인다. `type: 요약 (#번호)` 또는 `type(scope): 요약 (#번호)` 형식이다. 콜론 뒤에 공백 하나, 범위는 소문자 영문·숫자·단어 사이 하이픈만 쓴다. 요약은 무엇을 바꿨는지 적고 본문에 이유와 영향을 쓴다. 번호는 PR 번호가 아닌 작업 이슈 번호다.

|유형|사용할 때|
|---|---|
|`feat` / `fix`|기능 추가 / 잘못된 동작 수정|
|`docs` / `test`|문서 변경 / 시험·표본 변경|
|`refactor` / `perf`|동작을 유지하는 구조 변경 / 성능 최적화|
|`style` / `build`|서식 정리 / 빌드·의존성 변경|
|`ci` / `chore` / `revert`|CI 변경 / 도구·유지보수 / 기존 변경 되돌리기|

- 브랜치는 작업의 목적, 커밋은 해당 변경의 목적을 적는다. `feat/23-guest-session`에서 `test: 만료된 세션 거부 검증 (#23)`도 허용한다. `hotfix`·`release`·`sync`는 브랜치 유형이다. 긴급 수정은 `fix: 쿠키 만료 처리 수정 (#31)`, 출시·재통합 PR은 `chore: v0.1.0 출시 후보 확정 (#30)`처럼 쓴다.
- 실제 병합 커밋은 자동 생성 제목을 허용한다. 일반 커밋은 `Merge`로 시작해도 면제되지 않는다. Squash 시 소유자가 최종 제목의 이슈 번호를 확인하고 GitHub가 붙인 PR 번호를 제거한다. 이전 이력은 고쳐 쓰지 않는다.
- `make hooks`로 현재 저장소의 [commit-msg](hooks/commit-msg) 검사를 설치한다. 다른 훅·사용자 지정 경로는 덮어쓰지 않는다. 기존 훅이 있다면 `node harness/scripts/commits.mjs --message "$1"`을 기존 검사와 함께 실행할 수 있다. 제거 시 설치본이 이 파일과 같은지 대조해 본인이 설치한 훅만 정리한다. [Git 훅](https://git-scm.com/docs/githooks)은 로컬 보조 장치다.

### 출시와 긴급 수정

- **출시** · 출시 이슈를 만든 후 `git switch --no-track -c release/30-v0-1-0 origin/develop`처럼 후보 SHA를 고정한다. 직접 새 커밋을 추가하지 않는다. 수정은 별도 이슈와 작업 PR로 `develop`에서 검수한 뒤 후보를 `git merge --ff-only origin/develop`으로 전진시키고 다시 검증한다. `main`에는 [이력을 보존하는 병합](https://docs.github.com/en/pull-requests/reference/pull-request-merges)을 사용한다. 승인된 `main` SHA에만 `v0.1.0` 같은 태그를 사용한다. [출시 승인](../docs/operations/RELEASE.md)은 병합과 별도다.
- **긴급 수정** · 장애 중에는 [복구 절차](../docs/operations/RUNBOOK.md)를 먼저 따른다. 긴급 이슈를 만든 뒤 `git switch --no-track -c hotfix/31-session-cookie origin/main`으로 분기한다. 미출시 변경을 합치지 않는다. 최소 수정·회귀 시험과 동일한 소유자 검수를 거쳐 `main`에 반영한다.
- **재통합** · 긴급 수정 병합 직후 별도 이슈에 원래 이슈·PR을 연결한다. `git fetch origin` → `git switch --no-track -c sync/32-session-cookie origin/develop` → `git merge --no-ff origin/main` 순으로 진행한다. 충돌은 이 브랜치에서 해결하고 병합 외 새 작업을 섞지 않는다. `develop` PR도 merge commit으로 병합한다. 검수자는 충돌 해결 diff와 회귀 시험을 확인한다. `git diff --quiet origin/develop...origin/main`으로 누락된 변경을 확인한다. 일반 출시 병합으로 이력만 달라졌다면 빈 재통합 PR은 만들지 않는다.

### 자동 검사와 한계

- `make git-check`는 현재 작업 브랜치와 마지막으로 가져온 원격 이력을 검사한다. 서버에 쓰지 않는다. 일반·긴급은 대상에 없는 모든 비병합 커밋 제목과 번호를 검사하고 긴급 수정은 미출시 develop 이력의 혼입도 거부한다. 출시는 후보가 develop 자체의 통합 이력(`git log --first-parent origin/develop`)에 속하며 공통 조상 이후 main에만 남은 파일 변경이 없는지, 재통합은 main·develop 양쪽 포함과 독자적인 일반 커밋 부재를 검사한다. 기존 검수 커밋을 새 이슈 번호로 바꾸지 않는다.
- [CI](../.github/workflows/ci.yml)는 [두 대상의 PR](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)에서 실제 선행 이슈, 본문·제목·브랜치·대상과 이벤트의 base/head SHA를 대조한다. 두 유지 브랜치에 push가 발생하면 전체 검증도 실행한다. 최초 분기 시각, 수정의 업무 범위, 검수 후 병합 방식은 사람이 확인한다. `main` 또는 `develop`이 움직이면 병합 전 최신 상태에서 다시 검증한다.
- 두 브랜치의 PR 필수, `verify` 성공 필수, 직접·강제 push와 삭제 제한은 별도 승인이 필요한 GitHub 설정이다. 현재 CI 자체가 저장소 권한을 변경하거나 직접 push를 막지는 않는다.

## 작업 생명주기

GitHub 이슈에 `BACKLOG → READY → IN_PROGRESS → VERIFY → REVIEW → DONE`으로 기록한다. 이슈 본문에는 별도 줄로 `상태 IN_PROGRESS`처럼 **한 줄만** 둔다. 이전 값은 날짜와 근거를 붙여 진행 기록에 옮긴다. 승인·의존성·권한 문제는 BLOCKED에 원인과 해제 조건을 남긴다. 검증이 실패하면 IN_PROGRESS로 돌아간다. PR 병합 후 수용 조건과 증거를 확인한 뒤에만 소유자가 DONE으로 바꾼다.

## 상태와 실행 이력

|확인 대상|명령·위치|기준|
|---|---|---|
|작업 상태|`make status`|현재 브랜치에서 이슈 번호를 읽어 이 저장소의 공개 이슈와 PR을 조회하고 main·develop 대상을 구분한다. 브랜치·HEAD·변경 유무·현재 파일에 대한 검증 결과도 표시한다.|
|다른 이슈 또는 main·develop|`make status ISSUE=1`|지정한 이슈와 최근 대상 PR을 확인한다. 작업 트리 검증은 항상 현재 체크아웃 기준이다.|
|네트워크 없이 확인|`make status OFFLINE=1`|시각을 포함한 마지막 로컬 관측만 사용한다. 기록이 없으면 UNKNOWN이다. 온라인 조회 실패 시에도 같은 원칙을 적용한다.|
|실행·변경 이력|`make log` 또는 `make log ISSUE=1`|최근 20개 로컬 관측·검증을 시간순으로 표시한다. ISSUE는 로컬 이력을 거른다. 그 아래에는 현재 브랜치에서 하네스를 바꾼 최근 5개 Git 커밋을 표시한다.|
|재현 가능한 검증|`make verify`|매 실행의 시작과 결과, 실패 단계, UTC 시각, 이슈 번호, HEAD, 파일 지문을 기록한다. 명령 출력·실패 본문·입력 원문·인증 정보는 기록하지 않는다.|

- **Git에 포함**. `harness/` 규칙·역할·계획·검증기, AGENTS, 테스트와 CI, 공개 가능한 [단계별 요약](../docs/AUDIT.md)과 [검증 보고서](../HARNESS_REPORT.md)를 코드와 같이 리뷰한다.
- **로컬에만 보관**. `.tmp/harness/events.jsonl`은 현재 체크아웃의 조회·검증 기록이다. 상태 조회가 성공할 때와 전체 검증을 실행할 때만 추가한다. 로그는 Git과 CI 아티팩트에 올리지 않는다. CI 환경의 기록은 일시적이다. 다른 기기에서는 이슈·PR·Git 이력과 Actions 결과를 사용한다.
- **읽기 전용**. `make status`는 공개 GitHub API에서 이슈와 PR을 읽고 번호·상태·시각·대상·커밋만 남긴다. 이전 기록에 없던 대상은 추정하지 않는다. 본문·댓글을 저장하지 않는다. 최근 PR 최대 100개 범위에서 찾지 못하면 PR 미확인으로 표시한다. 상태 줄이 없거나 중복이면 UNKNOWN, 대상·제목·번호 불일치, 조회 범위 내 여러 PR, 병합 전에 붙은 DONE은 CHECK_REQUIRED다. 정책 도입 전 병합된 초기 PR #2는 기존 이력으로 읽는다. 실제 승인과 병합, 이슈 수정은 자동 실행하지 않는다.
- **재사용 기준**. Git 추적 파일과 무시되지 않은 추가 파일을 비교한다. 커밋이나 내용이 달라지면 STALE이다. 시작만 기록된 검증은 실행 중이거나 중단된 상태다. NOT_RUN은 이 체크아웃의 해당 이슈에 기록이 없다는 뜻이다. 같은 HEAD에서도 파일이 바뀌면 다시 검증한다. 검증 도중 변경되면 CHANGED를 남기고 실패한다. 명령별 단독 실행은 전체 PASS로 승격하지 않는다.
- **인계**. 시작할 때와 검토 요청 전에 상태와 이력을 확인한다. 원격 상태와 로컬 실행 기록이 충돌하면 이슈와 해당 SHA의 CI를 먼저 확인한다. 로컬 PASS가 PR 승인이나 업무 완료를 뜻하지 않는다.

## 개발과 검토

- **기능** 이슈와 계획표 대조 → 영향받는 계약과 실패 사례 작성 → 가장 작은 수직 단위 구현 → 해당 시험과 `make verify` 실행 → 검토. **버그** 기대/실제와 재현 환경을 먼저 기록하고 수정 전 실패, 수정 후 같은 시험 통과를 남긴다.
- **시험** 깨끗한 체크아웃에서 `make setup` → `make verify` → 필요 시 `make load`. [시험표](../docs/engineering/TESTING.md)에서 관련 추가 검증을 택한다. PASS/FAIL/BLOCKED/NOT_RUN, 환경·SHA·명령·관찰값을 PR에 적는다.
- **검토** 이슈 범위, 변경 diff, 계약 누출·접근·경합·복구, 음성 시험, 비용, 롤백 순으로 확인한다. 결함은 위치·영향·재현 방법을 적는다. 검토자가 구현을 직접 덮지 않는다. 수정하면 동일 검증을 다시 수행한다.
- **콘텐츠** [제작 절차](../content/PIPELINE.md)로 별도 검수한다. **릴리스** [출시표](../docs/operations/RELEASE.md)를 충족한 때만 사람 승인을 받고 [운영 절차](../docs/operations/RUNBOOK.md)대로 진행한다.

|결정|권한|
|---|---|
|이슈 안의 로컬 편집·합성 시험·비용 없는 검증|담당자|
|규칙·범위·계약 호환성·접근권한·데이터 보존·경합·비용 영향 변경|근거·대안·영향·복구안을 기록하고 독립 검토 후 소유자 승인|
|실제 사건 공개·송금 정보·외부 계정·유료 자원·운영 배포·파괴적 변경|각 행위별 대상·상한·시기·복구·증거를 명시한 별도 승인. PR 병합으로 갈음하지 않는다.|

[GitHub 검토 규칙](https://docs.github.com/en/pull-requests/reference/pull-request-reviews)과 [Actions 사용 지침](https://docs.github.com/en/actions/reference/security/secure-use)을 참고한다.
