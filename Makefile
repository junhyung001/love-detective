SHELL := /bin/bash
.DEFAULT_GOAL := help
.NOTPARALLEL:
export TASK PACK SAMPLES PEAK DAILY TOKENS HIT ISSUE OFFLINE

.PHONY: help hooks git-check status log setup infra down dev lint test contracts validate-content check-pack release-pack build integration e2e load verify plan graph brief question-audit
help:
	@echo 'make status | log | hooks | git-check | setup | verify | dev | down | brief TASK=PL-01 | plan'
hooks:
	@set -eu; \
	if git config --get core.hooksPath >/dev/null; then echo "Existing core.hooksPath · no changes made" >&2; exit 1; fi; \
	hook=$$(git rev-parse --git-path hooks/commit-msg); \
	if test -L "$$hook" || { test -e "$$hook" && ! cmp -s harness/hooks/commit-msg "$$hook"; }; then \
	  echo "Existing commit-msg hook · no changes made" >&2; exit 1; \
	fi; \
	mkdir -p "$$(dirname "$$hook")"; \
	if test ! -e "$$hook"; then cp -n harness/hooks/commit-msg "$$hook"; fi; \
	test -x "$$hook" && cmp -s harness/hooks/commit-msg "$$hook"
git-check:
	node harness/scripts/commits.mjs
status log:
	@node harness/scripts/activity.mjs $@
setup:
	bash harness/scripts/bootstrap.sh
infra:
	bash harness/scripts/compose.sh up -d --wait --wait-timeout 90
down:
	bash harness/scripts/compose.sh down
dev: build infra
	node harness/scripts/local.mjs dev
lint: plan
	node harness/scripts/wrapper.mjs
	node harness/scripts/guard.mjs source
	docker compose -p love-harness --env-file .env -f compose.yaml config --quiet
	@for script in harness/scripts/*.sh tests/integration/*.sh; do bash -n "$$script" || exit 1; done
	@sh -n harness/hooks/commit-msg && test -x harness/hooks/commit-msg
	./node_modules/.bin/prettier --check 'harness/scripts/*.mjs' 'tests/**/*.mjs' 'tests/performance/*.js' 'frontend/src/**/*'
	npm run check -w frontend
test:
	node --test tests/*.test.mjs
	bash harness/scripts/java.sh test
contracts:
	node --test tests/contracts.test.mjs
validate-content:
	node harness/scripts/content.mjs
	node --test tests/content.test.mjs
question-audit:
	node harness/scripts/questions.mjs
check-pack:
	node harness/scripts/content.mjs --pack
release-pack:
	node harness/scripts/content.mjs --pack --release
build:
	npm run build -w frontend
	node harness/scripts/guard.mjs dist
	bash harness/scripts/java.sh bootJar
integration: infra
	bash harness/scripts/java.sh bootJar
	bash harness/scripts/probe.sh
	node harness/scripts/local.mjs integration
e2e:
	npm run build -w frontend
	node harness/scripts/guard.mjs dist
	node tests/e2e/shell.mjs
	node tests/e2e/pack.mjs
load: infra
	bash harness/scripts/java.sh bootJar
	node harness/scripts/local.mjs load
verify:
	bash harness/scripts/verify.sh
plan:
	node harness/scripts/plan.mjs
graph:
	node harness/scripts/plan.mjs graph > harness/dependencies.mmd
brief:
	node harness/scripts/plan.mjs brief
