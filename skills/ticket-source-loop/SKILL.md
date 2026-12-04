---
name: ticket-source-loop
description: Use when fixing one or more bugs autonomously — from chat, GitHub Issues (via gh CLI), or Backlog (via Backlog MCP) — with reproduce-first discipline, minimal surgical patches, revert-on-fail retries, and verified before/after evidence. Runs zero-config via built-in Default Profile with optional `.feature-pipeline.yaml` override.
version: "1.2.0"
metadata:
  group: feature-pipeline
  portable: true
---

# Ticket Source Loop (Portable Standalone)

## Overview

Autonomous bug-fix loop built on **prove-RED → freeze-test → minimal-fix → revert-on-fail** discipline. Works in any git repository and any agent harness — supporting manual tickets, **Backlog MCP**, or **GitHub Issues (`gh`)** — with zero external scripts, custom hooks, or proprietary CLIs.

## When to Use

- Fixing a reported bug, regression, or failing test where you want objective proof that the bug existed and is now fixed.
- Draining an open bug queue from **Backlog** (via Backlog MCP), **GitHub Issues** (via `gh` CLI), or an explicit ticket list using isolated branches/worktrees.

**Do NOT use for:**

- New multi-file feature development or architectural refactors (use a planning/build workflow instead).
- One-line typo or documentation-only edits where no runtime behavior changes.

## Default Profile (Zero-Config) & Optional Override

This skill runs **immediately without any profile file**. When `.feature-pipeline.yaml` is absent, use the built-in Default Profile:

| Setting | Default | Purpose |
|---|---|---|
| `source` | `auto` (`chat` → `github` → `backlog`) | Resolve tickets from the prompt or available tracker |
| `assignee` | `me` | Never silently pick up a teammate's ticket |
| `max_tickets` | `3` (or `1` for explicit single ticket) | Cap queue drain per run |
| `max_attempts` | `8` | Circuit breaker per bug (escalate root-cause tracing after 3 fails) |
| `isolation` | `auto` (`branch` for 1 bug, `worktree` for queue) | Keep main checkout clean |
| `test_runner` | `auto` | Detect from lockfile / project config |
| `outward_gate` | `confirm` | Always preview before push, PR creation, or tracker write-back |

If the repository contains `.feature-pipeline.yaml` (generated via `feature-pipeline loop-config --init`), override only the keys defined under `loop:`; omit any key to fall back to the default above.

## Prerequisites & Tool Detection

- **Required:** `git` and the repository's native test runner.
- **Optional trackers:**
  - **Backlog MCP** (`get_project`, `get_issue_types`, `get_myself`, `get_issues`, `get_issue`, `update_issue`, `add_issue_comment`) — used automatically when the user references Backlog tickets/projects.
  - **`gh` CLI** — used when pulling GitHub Issues or opening Pull Requests.
  - If neither is configured, fall back seamlessly to manual bug descriptions from chat.
- **Auto-detect package manager / toolchain from repo manifests & lockfiles** (never assume `npm` or `pnpm`):
  - `pnpm-lock.yaml` → `pnpm`
  - `yarn.lock` → `yarn`
  - `bun.lock` / `bun.lockb` → `bun`
  - `package-lock.json` or `package.json` (`scripts.test`, including zero-dep Node repos) → `npm`
  - `uv.lock` / `pyproject.toml` → `uv` / `pytest`
  - `go.mod` / `go.sum` → `go test ./...`
  - `Cargo.toml` / `Cargo.lock` → `cargo test`
  - Otherwise inspect `README.md`, `Makefile`, or CI config for the test command.

## Workflow

### Phase 0 — Source Intake, Scope & Isolation

1. **Resolve the ticket list (pick the matching source):**
   - **Manual (chat):** Use the bug description(s) provided by the user. If critical requirements are ambiguous, ask before editing code.
   - **Backlog (via Backlog MCP):**
     - *Single ticket* (e.g. `"fix PROJ-123"`): call `get_issue` + `get_issue_comments` to read full context.
     - *Queue mode* (e.g. `"fix 3 open bugs assigned to me in PROJ"`):
       1. `get_project(projectKey)` → resolve numeric `projectId`.
       2. `get_issue_types(projectId)` → resolve numeric `issueTypeId` (default `Bug`).
       3. `get_myself()` → resolve numeric `assigneeId`. **Default to `assignee = me`** unless the user explicitly asks for `any`/unassigned — never silently pick up a teammate's ticket.
       4. `get_issues(projectId, issueTypeId, statusId, assigneeId, count)` capped at the user's requested max (default `3` if unspecified).
       5. If empty, report `"Backlog queue drained, nothing to do"` and stop.
   - **GitHub Issues (via `gh` CLI):**
     - *Single ticket:* `gh issue view <number> --comments`.
     - *Queue mode:* `gh issue list --state open --label bug --assignee @me --limit <max>` (omit `--assignee @me` only if explicitly requested).
     - If empty, report `"GitHub issue queue drained, nothing to do"` and stop.
2. **Optional pickup status update (tracker mode only):**
   - Only change ticket status to "In Progress" if the user asked to track pickup. Show a short preview first and wait for confirmation before mutating Backlog/GitHub.
3. **Isolate work:**
   - Single bug: use a clean dedicated branch `fix/<id>` (if a chat report has no ticket ID, derive a short kebab-case slug like `fix/double-refund`), or a git worktree if keeping the main checkout untouched.
   - Multiple bugs: use a separate git worktree per bug (e.g. `git worktree add .worktrees/fix-<id> -b fix/<id>`) and install dependencies using the detected toolchain.
4. Verify the baseline test suite runs in the chosen checkout before making changes.

### Phase 1 — Reproduce First (Prove RED)

1. **Write a failing reproduction test** before touching any production code. Target the exact bug behavior in the repo's existing test framework (or a minimal standalone test file if none exists).
2. **Run the reproduction test and prove FAIL:** confirm it fails **for the bug itself**, not because of a syntax error, missing import, or broken fixture. Save the failure output as RED evidence.
3. **Commit the RED test on its own commit:**
   ```bash
   git add <reproduction-test-files>
   git commit -m "test(<ticket-id>): add failing reproduction"
   ```
   *(If the repository's pre-commit hook runs tests and rejects a deliberately failing RED commit, do NOT use `--no-verify` — instead keep the RED test file staged/tracked as a frozen reference on disk, save the RED output log, and commit test + fix together once GREEN.)*
4. **Freeze the reproduction test:** treat the committed test file(s) as read-only during Phase 2. Never weaken assertions or skip cases to make the suite pass.
   - *Exception:* if the test itself turns out to assert the wrong specification, **STOP** the fix loop, fix the test, re-run Prove FAIL, amend the RED commit, and only then resume Phase 2.

### Phase 2 — Minimal Fix Loop (Max 8 Attempts)

Repeat up to **8 attempts** (or a user-specified cap):

1. **Analyze:** read the failing trace, stack, and relevant production code.
2. **Patch minimally:** apply the smallest surgical change that addresses the root cause. Do not refactor unrelated code, reformat untouched files, or modify the frozen RED test.
3. **Verify:** run the reproduction test **and** the repository's existing regression tests.
4. **Decide:**
   - **PASS (Green):** commit the fix cleanly:
     ```bash
     git add <modified-production-files>
     git commit -m "fix(<ticket-id>): <concise root-cause summary>"
     ```
     Exit the loop and proceed to Phase 3.
   - **FAIL (Still Red):** revert all modified production files (and remove any untracked helper files added during the failed attempt) immediately so every attempt starts from a clean state:
     ```bash
     git checkout -- <modified-production-files>
     ```
     Record the hypothesis tried and why it failed, then choose a different approach.
5. **Escalation after 3 failed attempts:** pause coding and perform structured root-cause tracing — trace bad data/state backward from the failure site to its origin, verify every assumption against real code, and only resume patching once a new root-cause hypothesis is formed.
6. **Stop on exhaustion (8 failed attempts):** leave the branch reverted to the clean RED-test commit, **do not delete the worktree**, and report every attempted hypothesis plus the remaining blocker.

### Phase 3 — Package Evidence

1. Remove temporary scratch files only. **NEVER delete the committed reproduction test** — it is permanent regression protection.
2. Run the full relevant test suite one final time to confirm zero regressions.
3. Present a concise evidence report:
   - **Ticket / Bug:** ID and root cause
   - **RED Evidence:** reproduction test path + failing assertion/output
   - **GREEN Evidence:** fix commit hash + passing test summary
   - **Files Changed:** exact list of modified files

### Phase 4 — Optional PR & Tracker Write-Back (Always Serial + Confirmed)

All outward actions (push, PR creation, Backlog/GitHub comments or status updates) run **serially** one ticket at a time and **require explicit user confirmation first**.

1. **Pull Request (if requested):**
   - Show target branch, base branch, commit summary, and proposed PR title/body; wait for confirmation before pushing or calling `gh pr create`.
   - Never bypass git hooks (`--no-verify`) and never force-push shared branches.
   - Report every PR link immediately as it is created.
2. **Backlog / GitHub write-back (if using a tracker):**
   - **Backlog MCP:** Preview the exact comment (PR link + root cause + fix summary + test evidence), target status, resolution (only for statuses that accept one, e.g. `Resolved`/`Closed`), and `actualHours` (ask the user if unknown — never invent a number). Wait for confirmation → run `add_issue_comment` + `update_issue` → re-read with `get_issue` to verify.
   - **GitHub Issues:** Preview the comment and label/status changes → wait for confirmation → run `gh issue comment` / `gh issue edit`.
3. **Worktree cleanup:** remove a ticket's worktree only after its fix is safely pushed/PR'd. Never auto-delete a failed ticket's worktree.

## Anti-Patterns & Common Mistakes

| Anti-Pattern | Why It Fails | Required Behavior |
|---|---|---|
| Editing production code before proving RED | No proof the test actually catches the bug | Always run and commit the failing test first |
| Weakening the RED test during a fix | Turns a broken fix fraudulently green | Freeze the RED test; rework only via explicit re-RED |
| Stacking failed patches without reverting | Pollutes diff and hides root cause | `git checkout -- <files>` immediately after every failed attempt |
| Deleting the reproduction test during cleanup | Loses regression protection | Keep the committed test; clean only scratch files |
| Pulling Backlog/GitHub bugs without assignee filter | Steals work in progress from teammates | Default to `assignee = me` unless user explicitly asks for `any` |
| Updating Backlog/GitHub or pushing PR without preview | Causes unwanted notifications or wrong status/hours | Always preview exact fields and wait for confirmation |
| Hardcoding `pnpm`/`npm`/`pytest` | Breaks on other repositories | Auto-detect toolchain from repo lockfiles |
