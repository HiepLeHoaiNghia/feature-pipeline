---
name: plan-and-living-doc
description: >
  Portable workflow for grounded implementation planning (plan.md with human approval gate)
  and code-synced living documentation (feature.md with file:line citations and git freshness stamps).
  Zero custom CLI dependencies; works in any repo and language.
version: "1.1.0"
metadata:
  group: feature-pipeline
  portable: true
---

# Plan & Living Doc — Grounded Planning & Code-Synced Knowledge Base

Two tightly linked habits that turn a repository's own docs into reliable AI memory:
1. **Plan (`plan.md`)**: ground every non-trivial change in existing docs + real code and **stop for human approval** before writing code.
2. **Living Doc (`feature.md`)**: keep feature documentation tied to `file:line` and a git freshness stamp (`Verified against code as of: <commit>@<date>`) so drift is detected mechanically.

---

## Scope Gate (read first)

- Use **Plan mode** for multi-step changes: new features, refactors touching multiple files, schema/API changes, or ambiguous requirements.
- **Skip Plan mode** for trivial 1-line edits, typo fixes, or pure explanation questions — answer or apply directly without creating a plan file.
- Use **Living Doc modes** (`doc-init`, `doc-audit`, `doc-survey`) whenever documenting a feature, updating docs after a PR, or checking if existing docs drifted from code.

---

## Step 0 — Resolve Context (all modes, once per run)

Resolve these items before writing anything. Never guess or hardcode repo-specific paths:

| # | Item | How to resolve |
|---|---|---|
| 1 | **Repo root** | Explicit path from user, else git root (`git rev-parse --show-toplevel`). |
| 2 | **Templates** | Existing template in repo (`docs/` or `.github/`), else use `templates/plan.template.md` and `templates/feature-doc.template.md` bundled with this skill. |
| 3 | **Doc & Plan locations** | Follow the repo's existing convention (e.g. `docs/features/`, `plans/`). If none exists, propose a location and ask the user once. |
| 4 | **Exploration tier** | **Tier A:** CodeGraph MCP (if installed; always pass explicit repo path). **Tier B:** `Grep` + `Read` directly on entry points (no external tools required). |

---

## Mode 1: `plan` — Grounded Implementation Plan

> **HARD GATE:** Do NOT write or edit production code during Plan mode. Output `plan.md` and **STOP for explicit user approval**.

1. **Read existing context first:**
   - Check for existing living docs (`feature.md`, `ARCHITECTURE.md`, `README.md`) and repo conventions (`AGENTS.md`, `CLAUDE.md`, linter configs).
   - Trace affected code paths using Step 0 Exploration Tier (A or B). List real `file:line` references.
2. **Surface ambiguities & risks:**
   - Flag any missing Acceptance Criteria (AC), schema/migration locks, backward-compatibility risks, or cross-module side effects.
   - If critical requirements are ambiguous, ask focused questions before finalizing the plan.
3. **Write `plan.md` from `templates/plan.template.md`:**
   - Include: Goal, Scope / Out-of-Scope, Affected Files (`file:line`), Ordered Phases with checkable `[ ]` tasks, Verification Criteria (exact test/check commands), and Risks/Rollback.
4. **Stop & request approval:**
   - Present a short summary of the plan, key trade-offs, and ask the user to approve before moving to implementation.
5. **After implementation (closing the loop):**
   - Tick `[x]` on completed tasks, record any deviations in `## Changelog`, and run `doc-audit` / update the corresponding `feature.md` if behavior changed.

---

## Claim Discipline (mandatory for all Living Doc modes)

1. **Every factual claim carries `file:line`.** Claims without a code citation must be marked `not verified`.
2. **Tag claims `verified` (line directly read) or `inferred`.** Never write an `inferred` claim as settled fact — mark it as `⚠️ Decision / Verification required`.
3. **Second-source rule for high-risk logic** (money, timezones, auth/RBAC, rounding, soft-delete, defaults): confirm from a second code path before stating as a global invariant.
4. **Old docs are leads, not evidence.** When an existing doc contradicts code, cite both locations as a stale-doc finding rather than silently picking one.
5. **Never invent rationale.** Only state *why* a rule exists if recorded in a ticket, ADR, PR, or commit message; otherwise write `rationale not recorded`.

---

## Mode 2: `doc-init` — Create a Living Doc from Real Code

1. Resolve the target feature/module and confirm its entry points exist.
2. Explore using Step 0 tier: routes/handlers, services, data models, scheduled jobs, feature flags/config keys, and callers.
3. Copy `templates/feature-doc.template.md` (or the repo's own template) and fill every section using Claim Discipline.
4. Add exactly **one** freshness stamp at the end of the doc using current git `HEAD`:
   ```markdown
   Verified against code as of: <short-sha>@<YYYY-MM-DD>
   ```
   *(Obtain `<short-sha>` via `git rev-parse --short HEAD`.)*
5. Report what was verified, what was flagged as `inferred` / `not verified`, and which exploration tier was used.

---

## Mode 3: `doc-audit` — Drift Check via Git Freshness Stamp

1. **Read the freshness stamp** (`Verified against code as of: <sha>@<date>`).
   - If missing → report **`UNSTAMPED`** and stop. Do not fabricate a `PASS`/`STALE` verdict; offer to add an initial stamp after a full check.
2. **Cheap git triage:**
   ```bash
   git log <stamped-sha>..HEAD --oneline -- <code paths referenced in the doc>
   ```
   - Zero commits touching referenced paths → report **`PASS`** (no drift).
3. **Targeted re-verification:**
   - If commits exist, re-read only the affected `file:line` claims (formulas, enums, permissions, state transitions).
4. **Verdict:**
   - **`PASS`** — all claims still match code; offer to refresh the freshness stamp to current `HEAD`.
   - **`STALE`** — list each mismatched sentence alongside the current `file:line` behavior; do not silently rewrite prose without user confirmation.
   - **`UNVERIFIED`** — claims whose code paths could not be located.

---

## Mode 4: `doc-survey` — Map an Undocumented Repository

1. **Inventory:** From build manifests and entry points, list servers/CLIs/workers, DB models, API routes, cron/async jobs, external integrations, and test suites.
2. **Partition into bounded contexts:** Group by business domain (aim for 4–8 contexts), mapping owned files, entities, and entry points.
3. **Spot-check high-risk areas:** Directly read at least 5 high-risk paths (money, auth, state transitions, deletion) to verify claims.
4. **Output a ranked doc queue:** Order contexts by active task relevance and business risk, then hand off to `doc-init` one context at a time.

---

## Boundaries

- Never auto-commit, push, or open a PR; the user reviews and approves all changes.
- Never modify global agent configs or git hooks.
- Never include secrets, customer data, or internal personal paths in plans or docs.
