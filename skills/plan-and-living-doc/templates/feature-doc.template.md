---
feature: <Feature Name>
status: active # draft | active | deprecated
owner: <Team / Role>
---

# <Feature Name>

> One-sentence summary of what this feature does in business terms.

## 1. Overview & Entry Points
| Type | Location (`file:line`) | Purpose | Status |
|---|---|---|---|
| API / Command | `path/to/handler:10` | <What it triggers> | `verified` |
| Worker / Cron | `path/to/job:25` | <Schedule & action> | `verified` |

## 2. Core Rules & Invariants
- <Rule 1 — exact formula, permission, or state transition> (`path/to/file:line`, `verified`)
- <Rule 2 — cross-checked on second code path if money/time/auth> (`path/to/file:line`, `verified`)

## 3. Data Model & Configuration
- **Tables / Entities:** `<table_name>` (`path/to/model:line`, `verified`)
- **Feature Flags / Env Keys:** `<FLAG_NAME>` — default `<value>` (`path/to/config:line`, `verified`)

## 4. Known Traps, Tech Debt & Decisions
- `⚠️ Decision / Trap:` <Known quirk or intentional exception> (`path/to/file:line`)

## 5. Changelog
- `YYYY-MM-DD` (`<TICKET-ID>`): Initial documentation from code.

---
Verified against code as of: <short-sha>@<YYYY-MM-DD>
