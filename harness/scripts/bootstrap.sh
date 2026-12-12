#!/usr/bin/env bash
set -euo pipefail
for cmd in node npm java docker git; do
  command -v "$cmd" >/dev/null || { echo "Missing $cmd" >&2; exit 1; }
done
node -e 'if(Number(process.versions.node.split(".")[0])<24) throw Error("Node 24+ required")'
bash harness/scripts/java.sh
node harness/scripts/env.mjs --init
docker compose version
npm ci --ignore-scripts --no-fund --no-audit
node harness/scripts/wrapper.mjs
bash harness/scripts/java.sh --version
if [[ "${CI:-}" == true ]]; then
  ./node_modules/.bin/playwright install --with-deps --only-shell chromium
else
  ./node_modules/.bin/playwright install --only-shell chromium
fi
