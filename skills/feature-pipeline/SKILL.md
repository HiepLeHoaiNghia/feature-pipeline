---
name: feature-pipeline
description: End-to-end feature delivery orchestrator for AI coding agents — Scope Gate, optional Co-Brainstorm, Intake + Pre-Grill Checks, Grilling, Threat Check, Plan & Living Doc, Risk Gate & Brief Freeze, Build/Loop, E2E Verify Loop, Layered Review + CLI Verify, Done-Gate, and PR Gate.
version: "1.0.0"
metadata:
  group: feature-pipeline
  portable: true
---

# Feature Pipeline — End-to-End Disciplined Delivery

Coordinates the full lifecycle of a non-trivial feature or multi-file change across specialized skills, combining **human-in-the-loop approval gates** with **mechanical verification** (`feature-pipeline verify`, `doc-check`, `guard check`).

---

## Scope Gate (Evaluate First)

- **Trigger this pipeline** for new features, multi-file changes, schema/API changes, or requirements with real ambiguity.
- **Skip this pipeline** for trivial 1-line edits, typo fixes, or pure concept questions — apply the edit or answer directly without creating plans, running grills, or announcing that the pipeline was skipped.

---

## Optional Step 0 — Idea Validation (`co-brainstorm`)

- Run **`co-brainstorm` ONLY** when the user brings a raw, open-ended idea and has not decided whether to build it (e.g. *"Should we build X?"*, *"Brainstorm options with me"*).
- When the user already gives a concrete ticket or feature request (even if details are missing), **skip Step 0** and start directly at Step 1.

---

## The 9-Step Delivery Pipeline

### Step 1 — Intake & Pre-Grill Checks
Receive the requirement, save the original prompt verbatim for later traceability, and run **3 mandatory checks before asking questions**:
1. **Pre-Grill Codebase Trace:** Trace real code paths (`file:line`, callers, sibling fields, existing models) for any logic, money/state flow, or rule already in the repo. Never ask the user facts you can read from code.
2. **Requirement Critique:** Cross-examine the spec/BRD against the codebase and standard domain patterns. Flag contradictions, missing edge cases, or derived-vs-source-of-record conflicts instead of treating the spec as infallible.
3. **Thread Synthesis:** If the ticket has comments, follow-up edits, or a parent epic, read the latest decisions so you do not build against superseded requirements.

Draft or locate the living doc (`feature.md`) via `plan-and-living-doc`. If the repository has no existing doc/plan convention yet, default to `docs/features/<slug>/feature.md` and `plans/<slug>/plan.md` and confirm the path during Step 2 (Grilling) instead of blocking Step 1.

### Step 2 — Dependency-Ordered Interview (`grilling`)
- Run **`grilling`** to resolve all genuine product/design decisions in dependency-ordered rounds (`❓ Q1 ... ➡️ Recommended`).
- Record settled answers into `feature.md` **immediately in the same turn**.
- Continue until no silent assumptions remain and the user confirms shared understanding.

### Step 3 — 5-Point Threat Check & Plan (`plan-and-living-doc`)
Before finalizing `plan.md`, check 5 security/reliability dimensions (mark `N/A` explicitly when irrelevant):
1. **Untrusted Input:** User/webhook/file input entering parsers, queries, templates, or LLMs (injection, SSRF, schema break).
2. **Access & Boundary:** Auth, RBAC, tenant isolation, rate limits (IDOR/BOLA, privilege escalation).
3. **Sensitive Data:** Secrets, tokens, PII, balances (avoid log leaks or over-exposed responses).
4. **Concurrency & Resources:** Parallel writes, double-spending, DB locks/deadlocks, unbounded retries.
5. **Existing Assets:** Reuse proven repo utilities or mature OSS libraries before building custom abstractions.

Generate `plan.md` with Goal, Scope/Out-of-Scope, Affected Files (`file:line`), Ordered Phases (`[ ]`), Verification Commands, and Rollback.

### Step 4 — Risk Gate & Brief Freeze (HARD STOP)
Assign an explicit risk badge to `plan.md` and **STOP for user approval before writing production code**:
- `🟢 Low`: isolated, reversible, zero schema/auth/money impact.
- `🟡 Medium`: multi-file behavior change, API contract update, or shared utility change.
- `🔴 High`: auth/permissions, billing/money, data deletion/migration, or production infra.

Once the user approves, treat the agreed scope and AC as **Frozen Brief** — surface any mid-build scope change explicitly instead of silently expanding scope. Backward-compatible defect fixes uncovered in Steps 6–7 may be recorded in `plan.md`'s Changelog; any fix that narrows or alters an existing public contract must be flagged to the user before finalizing.

### Step 5 — Implementation (`build` or `ticket-source-loop`)
- Execute approved phases surgically in order, keeping `plan.md` checkboxes `[x]` updated as each phase completes.
- For bug fixes or reproduce-first sub-tasks, invoke **`ticket-source-loop`** (`prove RED → freeze test → minimal fix → revert-on-fail`).
- Keep changes strictly within scope; do not reformat or refactor unrelated files.

### Step 6 — E2E & Regression Verify Loop (`e2e-verify-loop`)
- Run **`e2e-verify-loop`** to auto-detect and execute the repo's E2E/test suites.
- Self-heal real defects up to the circuit breaker (`max_cycles: 3` default) without weakening assertions.
- Stop immediately on broken environment, spec ambiguity, or exhausted cycle budget.

### Step 7 — Layered Review & Machine Verification (`layered-review`)
- Run **`layered-review`** across its 4 independent read-only reviewers (`correctness-security`, `rule-compliance`, `spec-ac`, `design-impact`).
- Validate every cited finding mechanically via:
  ```bash
  feature-pipeline verify --repo <path> --artifact <findings.json> --base <base-ref> [--head HEAD|WORKING_TREE]
  ```
- Resolve any verified `CRITICAL` findings and re-verify (bounded by a circuit breaker of **`max_review_rounds: 2`**; if criticals still remain after 2 fix-and-re-review rounds, STOP and escalate to the user).
- Note: final living-doc freshness stamp sync happens in Step 8, so defer pure doc-stamp drift warnings until Step 8.

### Step 8 — 4-Point Done-Gate & Living Doc Sync
Before reporting completion, verify all 4 Done-Gate checks:
1. **Artifact Visibility:** Durable outputs exist (`plan.md`, `feature.md`, test output, verified review summary).
2. **Requirement Traceability:** Every explicit AC maps to verified code (`file:line`) and passing test evidence.
3. **Negative-Space Check:** Every *"never / only / must not"* constraint has explicit verification, not assumption.
4. **Convention Parity & Doc Sync:** Code matches repo conventions; `feature.md` freshness stamp is updated (`feature-pipeline doc-check <feature.md>` returns `PASS`).

Update the compact **Execution Log** table at the bottom of `plan.md` recording which steps ran, were skipped (with reason), and their outcomes.

### Step 9 — Guardrail Check & PR Gate (HARD STOP)
- Run `feature-pipeline guard check --plan <plan.md>` to verify branch safety, zero secret leaks, and zero unchecked plan tasks.
- **Git-mutation boundary:**
  - If the user's repo workflow forbids automatic local commits, leave changes uncommitted until Step 9 approval (run Step 7 `verify` with `--head WORKING_TREE` and stamp `feature.md` once committed).
  - If local commits on the approved feature branch are permitted (e.g., code commit → Step 7 `verify` → Step 8 doc/plan commit), **NEVER** run `git push` or open a Pull Request automatically.
- Present a concise summary (branch, commits/diff summary, test/review verdict, proposed PR title/body) and wait for explicit user approval.

---

## Skill Map

| Stage | Delegated Skill / Command |
|---|---|
| Optional Step 0 | `co-brainstorm` |
| Step 2 | `grilling` |
| Steps 1, 3, 8 | `plan-and-living-doc` + `feature-pipeline doc-check` |
| Step 5 (bugs) | `ticket-source-loop` + `feature-pipeline loop-config` |
| Step 6 | `e2e-verify-loop` |
| Step 7 | `layered-review` + `feature-pipeline verify` |
| Step 9 | `feature-pipeline guard check` |
