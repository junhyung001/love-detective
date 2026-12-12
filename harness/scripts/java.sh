#!/usr/bin/env bash
set -euo pipefail
if [[ "$(uname -s)" == Darwin ]] && [[ -x /usr/libexec/java_home ]]; then
  JAVA_HOME=$(/usr/libexec/java_home -v 21)
  export JAVA_HOME
fi
if [[ -n "${JAVA_HOME:-}" ]]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
java -version 2>&1 | grep -Eq 'version "21[."]' || { echo "Set JAVA_HOME to JDK 21" >&2; exit 1; }
if [[ $# -gt 0 ]]; then exec backend/gradlew -p backend "$@"; fi
