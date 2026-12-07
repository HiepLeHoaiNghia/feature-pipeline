<div align="center">

# feature-pipeline

**Deterministic Node.js verifier that catches hallucinated `file:line` AI code-review citations, blocks `main` commits, and detects stale docs — paired with 7 composable skills.**

Zero-dependency CLI guardrails + portable delivery workflow for **Claude Code**, **Codex**, **Cursor**, **Gemini CLI / Antigravity**, **omp**, and any `.agents/skills` host.

[![CI](https://github.com/HiepLeHoaiNghia/feature-pipeline/actions/workflows/ci.yml/badge.svg)](https://github.com/HiepLeHoaiNghia/feature-pipeline/actions/workflows/ci.yml)
![Node >=22](https://img.shields.io/badge/node-%3E%3D22-3fb950?style=flat-square)
![Zero Dependencies](https://img.shields.io/badge/dependencies-0-388bfd?style=flat-square)
![7 Composable Skills](https://img.shields.io/badge/skills-7%20modular-d29922?style=flat-square)
![License: MIT](https://img.shields.io/badge/license-MIT-8b949e?style=flat-square)

</div>

<p align="center">
  <img src="docs/assets/demo-cli.gif" alt="feature-pipeline live CLI demo: multi-provider setup, pre-commit guardrail blocking main, living-doc drift check, and deterministic review citation verifier" width="100%" />
</p>

> **Why I built this:** Prompt-only rules fail silently — AI reviewers still invent `file:line` quotes that don't exist in the diff, and agents still try to commit straight to `main` or skip tests under long context. I moved the critical checks into a 0-dependency Node.js CLI (`verify`, `guard`, `doc-check`) that runs in git hooks and CI with zero background MCP token overhead, and kept the 7 skills modular so you can adopt one piece or the whole pipeline.

---

## Why `feature-pipeline`?

| Without `feature-pipeline` | With `feature-pipeline` |
|---|---|
| AI jumps straight into code on ambiguous specs | **Scope Gate + Grilling** resolves dependencies in Q&A rounds and freezes a risk-badged `plan.md` first |
| AI edits production code without reproducing bugs | **`ticket-source-loop`** (Zero-Config) enforces `prove RED → freeze test → minimal fix → revert-on-fail` |
| AI deletes or weakens assertions to turn tests green | **`e2e-verify-loop`** auto-detects your test/E2E runner and repairs root causes up to a hard `max_cycles: 3` cap |
| AI code reviewers hallucinate `file:line` bugs | **`layered-review` + `verify`** runs 4 independent read-only reviewers and mechanically drops fabricated citations |
| Docs silently rot & agents commit directly to `main` | **`doc-check` + `guard`** verifies git SHA freshness stamps and blocks protected branches, secret leaks, and unchecked plans |

---

## Architecture — Full Pipeline or Standalone Skills

<p align="center">
  <img src="docs/assets/pipeline-architecture.svg" alt="feature-pipeline 9-step architecture diagram with Human Gates, Self-Healing Loops, CLI Verifiers, Standalone Skills, and Multi-Provider Support" width="100%" />
</p>

---

## Install (Under 1 Minute)

Requires **Node.js 22+**. Zero external npm dependencies. Zero Docker.

### Option 1 — Install from npm (Recommended)

```bash
npm install -g @hieple1209/feature-pipeline
feature-pipeline setup --check   # preview detected AI coding agents on this machine
feature-pipeline setup           # safely install all 7 skills (preserves local edits)
```

Or preview/run once without a global install:

```bash
npx @hieple1209/feature-pipeline setup --check
```

### Option 2 — Install from GitHub Source

```bash
git clone https://github.com/HiepLeHoaiNghia/feature-pipeline.git
cd feature-pipeline
node bin/cli.mjs setup --check
node bin/cli.mjs setup
npm link                         # optional: puts `feature-pipeline` on your PATH
```

### Option 3 — Ask Your AI Agent

Open any coding agent with shell access and paste:

> Install and set up `feature-pipeline` from `https://github.com/HiepLeHoaiNghia/feature-pipeline` (preview detected providers with `--check` first and confirm before installing).

### Option 4 — Project-Local Install or Native Plugin

- **Per-project team setup (`.agents/skills` + `.cursor/skills` + optional git pre-commit hook):**
  ```bash
  feature-pipeline enable          # install skills locally into current repo
  feature-pipeline enable --guard  # also install portable git pre-commit guardrail
  feature-pipeline disable         # remove only feature-pipeline skills (keeps custom skills)
  ```
- **Claude Code native plugin:**
  ```bash
  claude plugin marketplace add HiepLeHoaiNghia/feature-pipeline
  claude plugin install feature-pipeline
  ```
- **Antigravity native plugin:**
  ```bash
  git clone https://github.com/HiepLeHoaiNghia/feature-pipeline.git ~/.gemini/config/plugins/feature-pipeline
  ```

### Supported Providers (Auto-Detected by `setup`)

| Provider | Skills Destination | Notes |
|---|---|---|
| **Claude Code** | `$CLAUDE_CONFIG_DIR/skills/` (`~/.claude/skills/`) | Respects custom `CLAUDE_CONFIG_DIR` + `.claude-plugin/` |
| **Codex** | `$CODEX_HOME/skills/` (`~/.codex/skills/`) | Respects custom `CODEX_HOME` |
| **Gemini CLI / Antigravity** | `~/.gemini/skills/` | Also ships `plugin.json` + `hooks.json` |
| **Cursor** | `~/.cursor/skills/` | Plus project `.cursor/skills/` via `enable` |
| **omp** | `~/.omp/agent/skills/` | Detected via folder or `omp` on `PATH` |
| **Universal (Open Agent Skills)** | `~/.agents/skills/` | Fallback for Windsurf, Cline, Copilot, etc. |

---

## Prompt Cheat-Sheet (Full Pipeline vs Standalone)

Use the full orchestrator for new features, or invoke any individual skill directly:

| Goal | What to say to your AI agent | Skill triggered |
|---|---|---|
| **Build a new multi-file feature end-to-end** | *"Run `feature-pipeline` to add coupon codes to `POST /orders`."* | `feature-pipeline` *(Steps 1–9; auto-skips Step 0)* |
| **Evaluate a raw idea before speccing** | *"Run `co-brainstorm`: should we add loyalty points right now?"* | `co-brainstorm` *(5 one-question turns → 1-page Brief)* |
| **Stress-test an ambiguous spec** | *"Use `grilling` to interview me on this checkout spec."* | `grilling` *(dependency-ordered `Q1..Qn` rounds)* |
| **Fix a bug with prove-RED discipline** | *"Use `ticket-source-loop` to fix double-refund in `src/wallet.js`."* | `ticket-source-loop` *(Zero-Config Default Profile)* |
| **Repair failing E2E / regression tests** | *"Run `e2e-verify-loop` until the Playwright suite is green."* | `e2e-verify-loop` *(frozen assertions, `max_cycles: 3`)* |
| **Deep multi-angle PR review** | *"Run `layered-review` against `main` and verify all citations."* | `layered-review` + `feature-pipeline verify` |

---

## Included Skills (7)

| Skill | Role | Core Invariant |
|---|---|---|
| [`feature-pipeline`](skills/feature-pipeline/SKILL.md) | 9-step feature orchestrator | Scope Gate, 3 Pre-Grill Checks, 5-Point Threat Check, Risk Gate (`🟢/🟡/🔴`), 4-Point Done-Gate, PR Gate |
| [`co-brainstorm`](skills/co-brainstorm/SKILL.md) | Optional Step 0 filter | One Socratic question per turn → Build / Defer / Drop + 1-page Brief |
| [`grilling`](skills/grilling/SKILL.md) | Design-tree interview | Resolves decision frontier with recommendations; facts looked up from code, never asked |
| [`plan-and-living-doc`](skills/plan-and-living-doc/SKILL.md) | Planning & Living KB | Approval-gated `plan.md` + `feature.md` tied to `file:line` and git freshness stamps |
| [`ticket-source-loop`](skills/ticket-source-loop/SKILL.md) | Autonomous bug-fix loop | Works **zero-config** (chat / GitHub `gh` / Backlog MCP); prove RED → freeze → minimal fix → revert-on-fail |
| [`e2e-verify-loop`](skills/e2e-verify-loop/SKILL.md) | Bounded E2E/test repair | Auto-detects Playwright, Cypress, Hurl, Vitest, Jest, Node `test`, Pytest, Go, Cargo; circuit breaker at 3 cycles |
| [`layered-review`](skills/layered-review/SKILL.md) | 4-way review + verifier | 4 read-only reviewers in parallel + deterministic V1–V9 citation verifier (`scripts/verify-findings.mjs`) |

---

## Zero-Config Default Profile & Optional Override

Every loop and guardrail works immediately **with zero config files**:

```bash
feature-pipeline loop-config         # print active Zero-Config defaults
feature-pipeline loop-config --init  # optional: create .feature-pipeline.yaml to override keys
```

<details>
<summary>View optional <code>.feature-pipeline.yaml</code> schema</summary>

```yaml
loop:
  source: auto          # auto (chat -> github -> backlog) | chat | github | backlog
  assignee: me          # me | any
  max_tickets: 3
  max_attempts: 8
  escalate_after: 3
  isolation: auto       # auto | branch | worktree
  test_runner: auto     # or explicit command, e.g. "pytest -q"
  base_branch: auto     # or e.g. "develop"
  outward_gate: confirm

e2e:
  runner: auto          # or explicit command, e.g. "pnpm exec playwright test"
  max_cycles: 3
  freeze_assertions: true
  full_regression_on_green: true

guard:
  protected_branches: [main, master, production, prod, staging]
  block_secrets: true
  require_plan_complete: true
```

</details>

---

## CLI & Mechanical Guardrails (Works in Hooks & CI)

Because the guardrails are a zero-dependency CLI (not locked to a single IDE's MCP server), you can enforce them identically across **every AI agent, git pre-commit hook, and CI pipeline**:

```bash
# 1. Verify review citations mechanically (drops hallucinated files, out-of-range lines, or fake quotes)
feature-pipeline verify --repo . --artifact review-stage1.json --base main

# 2. Detect living-doc drift via git SHA stamp (PASS = 0, STALE = 1, UNSTAMPED = 2)
feature-pipeline doc-check docs/features/coupons/feature.md

# 3. Check protected branch, staged secret leaks, and unchecked plan tasks
feature-pipeline guard check --plan plans/coupons/plan.md

# 4. Install / remove universal git pre-commit hook (warns if custom core.hooksPath is active)
feature-pipeline guard install
feature-pipeline guard uninstall
```

Drop directly into GitHub Actions to block stale docs on PRs:

```yaml
- name: Verify living-doc freshness
  run: node path/to/feature-pipeline/bin/cli.mjs doc-check docs/features/coupons/feature.md
```

---

## Optional Accelerators

All 7 skills work **out of the box with zero external tools** — when no code-graph MCP is present, `co-brainstorm`, `plan-and-living-doc`, and `layered-review` automatically fall back to direct file search (`Grep`/`Read`).

- **CodeGraph MCP (Optional — Recommended for Large Monorepos):** If you work on a large multi-module codebase, installing a CodeGraph MCP server (`codegraph_explore`) unlocks faster multi-hop caller/callee tracing and deeper blast-radius analysis in `layered-review` (`design-impact`), `plan-and-living-doc`, and `co-brainstorm`. Nothing breaks without it.

---

## Rule Maintenance & Tests

- Rule evolution & dogfood lessons: [`docs/rule-changelog.md`](docs/rule-changelog.md)
- Built-in Node test suite (zero external test dependencies):

```bash
npm test
```

## Pro Packs & Commercial Workflows (Optional)

`feature-pipeline` is **100% free and MIT-licensed forever**. Need a zero-downtime DB Migration & Money-Flow Ledger Auditor plus a zero-dependency static security & DDL gate (`check-security-gates.mjs`)? Check out **[Feature Pipeline Pro ($14)](https://buy.polar.sh/polar_cl_GZDUIeDKpO0z9krXgjv6QtFHWL9YicouF6hk84LxavU)** or the **[AI Pro Skills All-Access Bundle ($29)](https://buy.polar.sh/polar_cl_Y5S4infxMZ1Xvbi5OB5AODKtoaKRoluxeTh7x120tmn)** (includes private repo updates).

## License

[MIT](LICENSE)
