#!/usr/bin/env bash
set -euo pipefail
# Pin project, file and local context. Never act on DOCKER_HOST from a remote shell.
unset DOCKER_HOST DOCKER_CONTEXT COMPOSE_PROFILES
context=$(docker context show)
case "$(docker context inspect "$context" --format '{{.Endpoints.docker.Host}}')" in
  unix://*) ;;
  *) echo "Only local Docker unix sockets are accepted" >&2; exit 1 ;;
esac
LOVE_LOCAL_PASSWORD=$(node harness/scripts/env.mjs --read)
export LOVE_LOCAL_PASSWORD
exec docker --context "$context" compose -p love-harness -f compose.yaml --env-file .env "$@"
