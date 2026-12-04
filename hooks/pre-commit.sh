#!/usr/bin/env sh
# Universal git pre-commit guardrail (works across every AI agent & terminal)
set -eu

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
CLI_PATH="${SCRIPT_DIR}/../bin/cli.mjs"

if command -v feature-pipeline >/dev/null 2>&1; then
  exec feature-pipeline guard check "$@"
fi

exec node "$CLI_PATH" guard check "$@"
