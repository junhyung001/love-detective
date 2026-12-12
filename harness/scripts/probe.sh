#!/usr/bin/env bash
set -euo pipefail
# Only run in the two local Compose containers. TEMP data and isolated expiring keys.
compose=(bash harness/scripts/compose.sh)
"${compose[@]}" exec -T postgres psql -X -v ON_ERROR_STOP=1 -U love_local -d love_local < tests/integration/probe.sql
"${compose[@]}" exec -T redis sh -eu < tests/integration/probe.sh
