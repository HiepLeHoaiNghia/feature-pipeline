#!/usr/bin/env sh
# Lightweight SessionStart guardrail hook (Claude Code & Antigravity compatible)
set -eu

if ! command -v git >/dev/null 2>&1; then
  exit 0
fi

BRANCH="$(git symbolic-ref --short HEAD 2>/dev/null || git rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
case "$BRANCH" in
  main|master|production|prod|staging)
    echo "[feature-pipeline] Warning: You are on protected branch '$BRANCH'. Create a feature/fix branch before editing code."
    ;;
esac

if [ -f ".feature-pipeline.yaml" ]; then
  echo "[feature-pipeline] Active config: .feature-pipeline.yaml"
fi
exit 0
