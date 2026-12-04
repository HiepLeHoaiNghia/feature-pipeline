---
name: e2e-verify-loop
description: Run a repository's E2E and test suites in a bounded self-healing verification loop — auto-detecting Playwright, Cypress, Hurl, Vitest, Jest, Pytest, Go, or Cargo — fixing real root causes without weakening test assertions until green or a hard stop condition fires.
version: "1.0.0"
metadata:
  group: feature-pipeline
  portable: true
---

# E2E & Test Verify Loop (Bounded Self-Healing)

Runs end-to-end and regression tests after implementation and repairs real defects in a **bounded, disciplined loop** until the suite passes or a hard stop condition fires. Never loops infinitely and never cheats by weakening assertions.

## Default Settings & Optional Override

Runs zero-config out of the box. If `.feature-pipeline.yaml` exists at repo root (via `feature-pipeline loop-config --init`), keys under `e2e:` override these defaults:

| Setting | Default | Purpose |
|---|---|---|
| `max_cycles` | `3` | Hard circuit breaker — stop and escalate if still failing after 3 fix cycles |
| `runner` | `auto` | Auto-detect E2E + test runners from repository files |
| `freeze_assertions` | `true` | Never delete, skip, or weaken assertions to force green |
| `full_regression_on_green` | `true` | Re-run full relevant suite once targeted failures pass |

## Step 0 — Auto-Detect Runner & Baseline

Inspect the repository before running anything (never hardcode one framework):

| Detected Config / Files | Runner Command |
|---|---|
| `playwright.config.*` | `npx playwright test` (via detected package manager: `pnpm` / `yarn` / `npm`) |
| `cypress.config.*` | `npx cypress run` |
| `*.hurl` / `tests/run.sh` | `hurl --test` or repo runner script |
| `vitest.config.*` / `jest.config.*` | `<pm> test` / `vitest run` / `jest` |
| `package.json` (`scripts.test:e2e`, `scripts.test`) | `<pm> run test:e2e` / `<pm> test` / `node --test` |
| `pyproject.toml` / `pytest.ini` | `uv run pytest` or `pytest` |
| `go.mod` | `go test ./...` |
| `Cargo.toml` | `cargo test` |

- **No E2E suite found:** Do **not** fabricate an E2E `PASS`. Run the repo's existing unit/integration tests, report `E2E: not configured (unit/integration verified)`, and propose a minimal smoke test if appropriate.
- **Timeout guard:** Always run test commands with an explicit timeout (e.g., 300s) and never leave orphaned dev-server or browser processes behind.

## Verification & Fix Loop (Max `max_cycles`, default 3)

For each cycle `1..max_cycles`:

1. **Execute:** Run the targeted E2E/test command and capture exact failure output (test name, assertion diff, stack trace, or HTTP/console error).
2. **Exit on GREEN:** If all targeted tests pass, run the broader regression suite once (`full_regression_on_green`). If still green, report evidence and finish.
3. **Classify failure BEFORE editing code:**
   - **Environment / Infrastructure broken** (missing env var, DB/dev server unreachable, port conflict, broken dependency install) → **HARD STOP** immediately. Report exact blocker; do not hack production code to mask env issues.
   - **Specification / Business-logic ambiguity** (test expects behavior A, code implements B, and AC does not settle which is right) → **HARD STOP** immediately. Present both sides with `file:line` and ask the user.
   - **Real code defect** → proceed to Step 4.
4. **Surgical fix (Frozen-Test Rule):**
   - Fix the root cause in production code with the smallest possible diff.
   - **NEVER** delete failing test cases, add `.skip`, widen tolerances, or weaken assertions to make a red test turn green.
   - *Only exception:* if a test assertion provably contradicts the approved spec/AC, state the exact mismatch and confirm before updating the test.
5. **Re-verify:** Re-run the failing test(s) first; if green, re-run the full relevant suite to verify zero regressions.

## Hard Stop Conditions (Circuit Breaker)

Stop immediately and hand back a structured diagnostic report when any of these occur:

1. **Environment or build broken** (compilation/dependency/service startup error).
2. **Requirement ambiguity** requiring a human product decision.
3. **Cycle budget exhausted** (`max_cycles` reached without full green).
4. **Regression oscillation** (fixing test A repeatedly breaks test B across consecutive cycles).

## Required Output Evidence

```markdown
## E2E & Test Verification Report
- **Runner:** <detected command>
- **Cycles Used:** <N> / <max_cycles>
- **Verdict:** PASS | BLOCKED (<stop reason>)
- **Verified Suites:** <exact commands and pass/fail counts>
- **Fixes Applied:** <file:line — concise root-cause summary per cycle, or None>
- **Remaining Blockers:** <exact logs + hypotheses tried, if BLOCKED>
```
