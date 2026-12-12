#!/usr/bin/env bash
set -euo pipefail
# The same entry point in CI and on a developer's machine. Stop at the first failure.
make lint
make validate-content
make test
make build
make integration
make e2e
echo 'Harness verified (no gameplay or production checks)'
