# feature-pipeline

> **Portable End-to-End Feature Delivery Pipeline, Multi-Provider Skill Kit & Mechanical Guardrails for AI Coding Agents.**
> Zero dependencies. Zero Docker. Works across **Claude Code**, **Codex**, **Cursor**, **Gemini CLI / Antigravity**, **omp**, and any tool supporting `.agents/skills`.

---

## Why `feature-pipeline`?

AI coding agents fail in predictable ways when left without structure: they skip clarifying ambiguous specs, modify code without reproducing bugs, weaken tests to turn CI green, hallucinate code citations during review, or commit directly to `main`.

`feature-pipeline` solves this with **7 composable skills**, **human-in-the-loop approval gates**, and **deterministic Node.js CLI guardrails** that run identically across every agent provider:

```text
[Scope Gate] (skip trivial 1-line edits)
   ↓
[Optional Step 0: co-brainstorm] (only for raw open-ended ideas)
   ↓
[Step 1: Intake + 3 Pre-Grill Checks] (trace code, critique spec, synthesize thread)
   ↓
[Step 2: grilling] (dependency-ordered Q&A rounds → fold answers into feature.md)
   ↓
[Step 3: 5-Point Threat Check + plan-and-living-doc] (plan.md + file:line feature.md)
   ↓
[Step 4: Risk Gate (🟢/🟡/🔴) & Brief Freeze]  ◄── HUMAN APPROVAL
   ↓
[Step 5: Build / ticket-source-loop] (Zero-Config Default Profile: prove RED → freeze → minimal fix)
   ↓
[Step 6: e2e-verify-loop] (auto-detect runner → bounded self-healing loop, max_cycles: 3)
   ↓
[Step 7: layered-review + CLI verify] (V1–V9 machine citation verifier)
   ↓
[Step 8: 4-Point Done-Gate + doc-check] (git freshness stamp verification)
   ↓
[Step 9: guard check + PR Gate]  ◄── HUMAN APPROVAL
```

---

## Install (Under 1 Minute)

Requires **Node.js 22+**. Zero external npm packages.

### Option 1 — Universal Multi-Provider CLI (Recommended)

```bash
git clone https://github.com/HiepLeHoaiNghia/feature-pipeline.git
cd feature-pipeline
node bin/cli.mjs setup --check   # preview detected AI agents on this machine
node bin/cli.mjs setup           # install all 7 skills safely (never clobbers edited files)
```

Optional global CLI link:

```bash
npm link
feature-pipeline setup --check
```

Supported providers detected automatically by `setup`:

| Provider | Installed Skills Path | Notes |
|---|---|---|
| **Claude Code** | `$CLAUDE_CONFIG_DIR/skills/` (`~/.claude/skills/`) | Also supports native `/plugin install` |
| **Codex** | `$CODEX_HOME/skills/` (`~/.codex/skills/`) | Auto-detected via folder or `codex` on PATH |
| **Gemini CLI / Antigravity** | `~/.gemini/skills/` | Also supports native `plugin.json` |
| **Cursor** | `~/.cursor/skills/` | Plus `.cursor/skills/` via `enable` |
| **omp** | `~/.omp/agent/skills/` | Auto-detected via folder or `omp` on PATH |
| **Universal (Open Agent Skills)** | `~/.agents/skills/` | Fallback target for Windsurf / Cline / Copilot / etc. |

For a shared team repo, install locally inside the project instead of user-wide:

```bash
feature-pipeline enable          # installs into .agents/skills/ and .cursor/skills/
feature-pipeline enable --guard  # also installs portable git pre-commit guardrail
feature-pipeline disable         # cleanly removes only feature-pipeline skills
```

### Option 2 — Native Plugin Install (Claude Code / Antigravity)

- **Claude Code:**
  ```bash
  claude plugin marketplace add HiepLeHoaiNghia/feature-pipeline
  claude plugin install feature-pipeline
  ```
- **Antigravity:**
  ```bash
  git clone https://github.com/HiepLeHoaiNghia/feature-pipeline.git ~/.gemini/config/plugins/feature-pipeline
  ```

---

## Included Skills (7)

| Skill | Role in Pipeline | Key Guarantee |
|---|---|---|
| [`feature-pipeline`](skills/feature-pipeline/SKILL.md) | End-to-end orchestrator | Scope Gate, Pre-Grill Checks, 5-Point Threat Check, Risk Gate, 4-Point Done-Gate, PR Gate |
| [`co-brainstorm`](skills/co-brainstorm/SKILL.md) | Optional Step 0 filter | Decides Build / Defer / Drop before planning raw ideas |
| [`grilling`](skills/grilling/SKILL.md) | Dependency-ordered interview | Resolves decision tree in frontier rounds with recommendations; zero silent assumptions |
| [`plan-and-living-doc`](skills/plan-and-living-doc/SKILL.md) | Grounded plans & living docs | `plan.md` approval gate + `feature.md` tied to `file:line` and git freshness stamps |
| [`ticket-source-loop`](skills/ticket-source-loop/SKILL.md) | Autonomous bug-fix loop | **Zero-Config Default Profile** (chat / GitHub `gh` / Backlog MCP), prove RED → freeze → minimal fix → revert-on-fail |
| [`e2e-verify-loop`](skills/e2e-verify-loop/SKILL.md) | Bounded E2E & test repair | Auto-detects Playwright/Cypress/Hurl/Vitest/Jest/Pytest/Go/Cargo; frozen assertions + circuit breaker (`max_cycles: 3`) |
| [`layered-review`](skills/layered-review/SKILL.md) | 2-stage code review + verifier | Spec/AC + Standards + Security + Blast-Radius + deterministic `verify-findings.mjs` (V1–V9) |

---

## Zero-Config Default Profile & Optional Override

`ticket-source-loop`, `e2e-verify-loop`, and `guard` work immediately **without any config file**:

```bash
feature-pipeline loop-config         # inspect active defaults
feature-pipeline loop-config --init  # optional: create .feature-pipeline.yaml to override specific keys
```

Example optional `.feature-pipeline.yaml`:

```yaml
loop:
  source: auto          # auto | chat | github | backlog
  assignee: me
  max_tickets: 3
  max_attempts: 8
  base_branch: develop

e2e:
  runner: auto          # or explicit command, e.g. "pnpm exec playwright test"
  max_cycles: 3
  freeze_assertions: true

guard:
  protected_branches: [main, master, production, prod, staging]
  block_secrets: true
  require_plan_complete: true
```

---

## CLI & Mechanical Guardrails

Every guardrail is provider-agnostic (pure Node.js + standard Git hooks), so it protects Claude Code, Codex, Cursor, Antigravity, and terminal commits alike:

```bash
# 1. Mechanically verify every cited file:line & verbatim quote in a review artifact (V1-V9)
feature-pipeline verify --repo . --artifact review-stage1.json --base main

# 2. Detect living-doc drift via git freshness stamp (`PASS` | `STALE` | `UNSTAMPED`)
feature-pipeline doc-check docs/features/checkout/feature.md

# 3. Run portable guardrails (protected branch, staged secret scan, unchecked plan tasks)
feature-pipeline guard check --plan plans/my-feature/plan.md

# 4. Install / remove universal git pre-commit hook (never overwrites custom user hooks without --force)
feature-pipeline guard install
feature-pipeline guard uninstall
```

---

## Rule Maintenance & Tests

- Evolution & rule-pruning history: [`docs/rule-changelog.md`](docs/rule-changelog.md)
- Run the full automated test suite (Node built-in test runner, zero external deps):

```bash
npm test
```

## License

MIT
