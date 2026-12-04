---
name: layered-review
description: >-
  Multi-stage code review pipeline over a git diff or PR using 4 independent,
  read-only reviewers in parallel (Correctness & Security, Rule Compliance,
  Spec/AC Coverage, Design & Impact with CodeGraph blast-radius), plus evidence
  rules (R1-R10) and machine citation verification. Use when the user asks to
  "review PR", "review this diff", "review this branch", "run layered-review",
  "chạy layered-review", or wants a thorough multi-angle code review before
  merging.
version: "1.1.0"
metadata:
  group: feature-pipeline
  portable: true
---

# Layered Review — Multi-Stage Code Review Pipeline

**Detector only.** This skill finds and reports defects. It **never** edits production code, commits, fixes, or deploys. Every stage produces structured findings backed by verified `file:line` citations, and the human (or a separate fix step) decides what to fix.

## When NOT to use this skill
Do **not** invoke this pipeline for plain questions with no diff to review (e.g., *"should I rename this variable?"* or *"which git command lists changed files?"*). Answer those directly. Use this skill whenever there is a diff, branch, commit range, or PR to review.

## Skill Layout (all paths relative to this skill directory)
- `references/evidence-rules.md` — Mandatory rules for writing reviewer briefs (R1–R10). **Read before writing any brief.**
- `references/gate-artifact.schema.json` — JSON schema for each stage's output.
- `references/verify-findings-spec.md` — Machine citation check rules (V1–V9).
- `references/prompts/review-correctness-security.md` — Stage 3.0 prompt.
- `references/prompts/review-rule-compliance.md` — Stage 3.1 prompt.
- `references/prompts/review-spec-ac.md` — Stage 3.2 prompt.
- `references/prompts/review-design-impact.md` — Stage 3.3 prompt (uses CodeGraph if available).
- `scripts/verify-findings.mjs` — Zero-dependency Node.js citation verifier.

## The 4 Independent Reviewers

| Stage ID | Gate | Prompt File | Focus |
|---|---|---|---|
| `correctness-security` | `stage-3.0-correctness-security` | `references/prompts/review-correctness-security.md` | Logic bugs, OWASP/injection/authN-authZ, DB/migration/transaction correctness, language & concurrency safety |
| `rule-compliance` | `stage-3.1-rule-compliance` | `references/prompts/review-rule-compliance.md` | Repo rules/conventions, S1–S6 invariants, Fowler code smells, frontend/React/a11y conventions |
| `spec-ac` | `stage-3.2-spec-ac` | `references/prompts/review-spec-ac.md` | Acceptance criteria coverage, missing requirements, scope creep, implemented-but-wrong |
| `design-impact` | `stage-3.3-design-impact` | `references/prompts/review-design-impact.md` | Module boundaries, hidden side-effects, string-typed contracts, non-idempotency, caller blast-radius via CodeGraph |

## Step-by-Step Execution

### Step 1 — Fix Scope & Gather Diff
1. Identify the target repository root (`git rev-parse --show-toplevel`) and the review range:
   - Branch/PR review: confirm the base branch (e.g., `main` or `develop`) and run `git diff <base>...HEAD` + `git diff --name-status <base>...HEAD`.
   - Uncommitted review: run `git diff HEAD` + `git status --short`.
   - If the base branch is ambiguous (e.g., both `main` and `develop` exist and user didn't specify), **ask the user** before reviewing.
2. Check if the user provided a spec, ticket, PR description, or plan file (for `spec-ac`). If none exists in the prompt or repo, note that explicitly so `spec-ac` can report `"No spec found — skipped"` instead of inventing requirements.

### Step 2 — Assemble Briefs (Follow `references/evidence-rules.md`)
Read `references/evidence-rules.md` before writing briefs. For each reviewer:
1. **Open the brief with the diff location** (R9): start with `"The complete diff is below."` / `"Toàn bộ diff nằm bên dưới."` and inline the changed file list + unified diff (for very large diffs, inline the file list + relevant slices and state the exact `git diff <base>...<head>` command).
2. **Never reassure a reviewer** (R1, R2): NEVER write *"already checked"*, *"this area is safe"*, or *"scan found 0 issues, skip it"*.
   - If you mention any scan result with 0 hits, use this exact shape:
     `"The scan looked for <X> in <Y> and found none; absence is not proof. The reviewer still has to check this area themselves."`
3. **Include the reviewer's prompt** from `references/prompts/review-<id>.md` and instruct it to return JSON conforming to `references/gate-artifact.schema.json`.
4. **Deliver the brief directly** — no meta-commentary about the skill itself.

### Step 3 — Dispatch All 4 Reviewers in Parallel (Read-Only, Fresh Context)
1. Spawn **4 read-only subagents in parallel** (one per stage above) so each runs in a fresh context (`Maker != Checker`).
   - If your harness cannot spawn subagents, run each of the 4 prompts as a strictly separate, sequential pass without letting one pass's PASS bias the next.
2. **CodeGraph for `design-impact`**: if `codegraph_explore` (or equivalent CodeGraph MCP tool) is available, instruct `design-impact` to pass the explicit absolute `projectPath` of the repository when tracing callers/callees of modified symbols. If CodeGraph is unavailable or not indexed, it falls back to reading/searching callers directly and states that in its report.
3. **Read-only guard** (R6): reviewers must NOT modify any repository files. Verify `git status --short` is unchanged after all reviewers finish.

### Step 4 — Verify Citations by Machine (R7)
After all 4 reviewers return their JSON findings:
1. If Node.js is available, save each reviewer's JSON artifact to a temporary folder (e.g., `/tmp/layered-review-<timestamp>/`) and run (using the `feature-pipeline` CLI if installed, or the bundled script directly):
   ```bash
   feature-pipeline verify --repo <repo-root> --artifact <artifact.json> --base <base-ref> --head HEAD
   # Standalone fallback (no CLI required):
   node <skill-dir>/scripts/verify-findings.mjs --repo <repo-root> --artifact <artifact.json> --base <base-ref> --head HEAD
   ```
   *(Pass `--head WORKING_TREE` when reviewing uncommitted changes.)*
2. For each finding:
   - `verified`: citation exists at `file:line` (or re-anchored via `quote`).
   - `dropped`: fabricated or out-of-range citation — move to `excluded[]` with the reason; do **not** present dropped hallucinations as verified bugs.
   - `unverifiable`: general/architectural finding with `line: 0` — keep as-is (`citationVerified: false`).
3. If Node.js is not available, manually read the cited `file:line` for every `critical` finding before reporting it.

### Step 5 — Combine Results & Report
1. **Combine by union, never majority vote** (R5): if even 1 reviewer finds a verified issue, keep it. Deduplicate only identical findings pointing to the same root cause.
2. **Worst verdict wins**: `BLOCKED` > `REQUEST_CHANGES` > `PASS`. Any verified `critical` makes the overall decision at least `REQUEST_CHANGES`.
3. **Inspect PASS bodies** (R10): if a reviewer returned `PASS` but mentioned an unresolved risk in prose/warnings, surface that risk explicitly.
4. **Present a concise final report** with:
   - Overall Verdict (`PASS` / `REQUEST_CHANGES` / `BLOCKED`) + per-stage summary table.
   - **Criticals** (with verified `file:line`, quote, why it's broken, and which stage found it).
   - **Warnings** (grouped cleanly).
   - **Coverage & Gaps**: which stages ran, any files skipped, any citations dropped by verification, and whether CodeGraph was used (if CodeGraph was unavailable on a multi-module diff, include a brief one-line tip that installing a CodeGraph MCP enables deeper multi-hop caller tracing).
