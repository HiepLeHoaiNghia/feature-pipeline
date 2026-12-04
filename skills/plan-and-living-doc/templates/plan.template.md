---
ticket: <TICKET-ID>
status: draft # draft | approved | in-progress | done
risk: medium # low | medium | high
created_at: YYYY-MM-DD
updated_at: YYYY-MM-DD
---

# Plan: <Short Title>

## 1. Goal & Context
- **Problem:** <What problem this solves and why now>
- **References:** <Ticket link, spec link, existing living doc path>

## 2. Scope
- **In scope:**
  - <Concrete deliverable 1>
- **Out of scope (explicitly deferred):**
  - <Item not included in this change>

## 3. Codebase Grounding
| Area | File (`file:line`) | Current Behavior / Notes |
|---|---|---|
| Entry point | `path/to/route.ts:42` | <Observed behavior> |
| Core logic | `path/to/service.ts:108` | <Observed behavior> |

## 4. Implementation Phases
### Phase 1 — <Phase Name>
- [ ] <Actionable step 1>
- [ ] <Actionable step 2>
- **Verify:** `<exact test or check command>`

### Phase 2 — <Phase Name>
- [ ] <Actionable step 1>
- **Verify:** `<exact test or check command>`

## 5. Threat Check & Rollback
- **Untrusted Input:** <Check or N/A>
- **Access & Boundary:** <Check or N/A>
- **Sensitive Data:** <Check or N/A>
- **Concurrency & Resources:** <Check or N/A>
- **Existing Assets:** <Check or N/A>
- **Rollback plan:** <How to revert safely if needed>

## 6. Living Doc Sync
- [ ] Update `<path/to/feature.md>` (or mark `N/A — no behavior change`)

## 7. Execution Log
| Step | Status | Evidence / Notes |
|---|---|---|
| 1. Intake & Pre-Grill | pending | |
| 2. Grilling | pending | |
| 3. Threat Check & Plan | pending | |
| 4. Risk Gate & Freeze | pending | |
| 5. Implementation | pending | |
| 6. E2E Verify Loop | pending | |
| 7. Layered Review + Verify | pending | |
| 8. Done-Gate & Doc Sync | pending | |
| 9. Guard Check & PR Gate | pending | |

## Changelog
- `YYYY-MM-DD`: Draft created.
