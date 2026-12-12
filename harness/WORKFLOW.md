# 개발, 검토, 릴리스

## GitHub 흐름

1. **이슈가 먼저다.** 기능·결함·문서·긴급 수정 모두 [작업 템플릿](../.github/ISSUE_TEMPLATE/task.md)으로 생성한다. 백로그 ID는 GitHub 번호를 대체하지 않는다. 같은 이슈의 리뷰 수정만 기존 번호를 재사용한다.
2. 선행 PR 병합과 미해결 승인을 확인한다. Git 상태가 깨끗한지 검사한 뒤 `git fetch origin`, `git switch -c feat/23-guest-session origin/main`처럼 생성한다. 예시는 이슈 #23이 있을 때만 유효하다. 이름은 `feat|fix|docs|test|chore|refactor|hotfix` 중 하나 + `/번호-소문자-슬러그`다.
3. 신뢰 기준은 main 하나다. 1인 7일 일정이라 develop·장기 release 브랜치를 두지 않는다. 이슈당 짧은 브랜치와 PR 1개, 커밋은 `feat: 게스트 세션 복구 (#23)` 식으로 쓴다. 충돌 시 최신 main을 작업 브랜치에 병합한 후 재검증한다. 공유 브랜치 강제 푸시 금지.
4. 공개 가능 파일만 경로 지정 스테이징 → staged diff와 `git diff --cached --check` → 이슈 번호를 넣어 커밋 → `git push -u origin HEAD` → main 대상 PR. 본문에 독립된 줄로 `Closes #23`처럼 적는다. PR 템플릿의 증거를 채운다.
5. CI는 본문·브랜치 번호 일치, 이 저장소의 실제 이슈와 PR보다 앞선 생성 시각을 검사한다. Git 브랜치의 최초 생성 순간을 증명하지 못하므로 이슈 URL과 시작 순서는 사람도 검토한다. 검수·병합은 소유자가 직접 한다. 같은 계정으로 만든 PR은 자기 승인 대신 검수 의견과 수동 squash merge를 사용한다. 병합 후 소유자가 브랜치를 정리한다.
6. 필수 CI 설정과 직접 push 제한은 소유자가 별도 적용할 항목이다. 현재 자동 병합과 배포 단계는 없다. 태그는 승인된 main SHA에만 `v0.1.0` 형태로 남긴다. 장애는 우선 이전 승인 산출물로 복원한 뒤 새 이슈와 hotfix PR로 교정한다. main 재작성 금지.

## 작업 생명주기

GitHub 이슈에 `BACKLOG → READY → IN_PROGRESS → VERIFY → REVIEW → DONE`으로 기록한다. 승인·의존성·권한 문제는 BLOCKED에 원인과 해제 조건을 남긴다. 실패는 IN_PROGRESS로 돌린다. 병합 후 수용 조건과 증거 확인 시에만 DONE이다. 별도 상태 파일은 만들지 않는다.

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
