#!/usr/bin/env bash
set -euo pipefail
# Keep stdout/stderr in the terminal. Only the stage and result enter the private journal.
run=$(node harness/scripts/activity.mjs begin)
stage=lint
finish_verification() {
  local result=$?
  trap - EXIT
  node harness/scripts/activity.mjs end "$run" "$stage" "$result" || exit 1
  if [[ "$result" -eq 0 ]]; then echo 'Harness verified (no gameplay or production checks)'; fi
  exit "$result"
}
trap finish_verification EXIT
for stage in lint validate-content question-audit test build integration e2e; do
  make "$stage"
done
