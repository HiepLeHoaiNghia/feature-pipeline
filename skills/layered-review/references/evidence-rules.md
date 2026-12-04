# Evidence Rules for Layered Review

Read this before assembling any reviewer's brief.

| # | Rule | Why |
|---|---|---|
| R1 | **A scan result states its scope and never forbids checking.** Write *"the scan looked for X in Y and found none; absence is not proof. The reviewer still has to check this area themselves."*, never *"already checked, do not re-derive"*. | Reassurance language causes reviewers to skip real bugs in that area. |
| R2 | **Facts added to a brief are data with provenance** (command, ref, count), never assurances. Facts may **add** context; they never remove part of the diff and never declare an area safe. | A wrongly excluded item is silent; a wrongly included one is cheap to check. |
| R3 | **"Not applicable" is different from "scanned, found nothing".** A check that cannot run on this repo must say so explicitly. | Prevents unrun checks from reading as "clean". |
| R4 | **Skip and narrow decisions are veto-only.** A heuristic may force more review, never grant a skip. | Prevents silent false-neutral skips on subtle bugs. |
| R5 | **Combine reviewers by union, never by majority vote.** Keep at least one diff-focused pass without extra framing. | Real vulnerabilities are often caught by only 1 of N passes; majority vote drops them. |
| R6 | **Reviewers are strictly read-only.** Any reviewer that edits working-tree files invalidates its stage. | Preserves `Maker != Checker` separation. |
| R7 | **Verify citations after the run, by machine**, not by asking the reviewer to self-verify in-session. | Machine verification catches fabricated `file:line` references cheaply and reliably. |
| R8 | **Hand over small, concrete slices** when pre-fetching facts; don't dump huge raw logs or assume a tool will be called without context. | Keeps reviewer focus on the actual diff. |
| R9 | **Say where the diff is.** Open every brief with *"The complete diff is below."* / *"Toàn bộ diff nằm bên dưới."* | Prevents reviewers from wasting turns re-running `git diff`. |
| R10 | **A PASS is not proof.** An advisory risk buried inside a `PASS` is a finding the verdict ignored — surface it. | Models sometimes return `PASS` while mentioning a real issue in prose. |

## Wording That Works (R1, R3)
- Scan hit: `Rule X, deterministic scan, N hit(s) below; report each: ...`
- Scan found nothing: `Rule X: the scan found none of its literal markers in added code lines. Absence is not proof; the reviewer still has to check this area themselves.`
- Cannot run: `Check Y does not apply here (reason). Verify by reading if the diff introduces relevant changes.`

## Never Write
`"Already checked"`, `"do not re-derive"`, `"do not re-scan"`, `"safe here"`, or any sentence telling a reviewer an area is clean.
