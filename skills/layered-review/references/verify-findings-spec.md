# Machine Citation Check (`verify-findings`): Behaviour Spec

**What it proves, and what it does not.** It proves the *position* of a citation: the file exists, the line is in range, and the quoted text is present. It does **not** prove the finding's claim is semantically true.

## Input & Output
- **Input:** a gate artifact JSON (`gate-artifact.schema.json`), the target git repo at `--head` (default `HEAD`), and optionally `--base` to compute diff hunk ranges.
- **Outcome per finding:**
  - **verified**: `citationVerified: true`, `patchAnchored` (true/false/null), and `reAnchoredFrom` if the quote was found at another line.
  - **dropped**: removed from `criticals`/`warnings` and appended to `excluded[]` with the reason.
  - **unverifiable**: kept unchanged (for findings with no file or `line: 0`).

## Rules (V1–V9)
| # | Rule |
|---|---|
| V1 | No `file`, or `line` missing or `<= 0`: **unverifiable**, passed through unchanged. |
| V2 | A `file` that escapes the repository root (`../`) or does not exist at the reviewed head: **dropped**. |
| V3 | Line count excludes the trailing empty string after a final newline. A line past the last real line is out of range. |
| V4 | Without a `quote`: **verified** if `1 <= line <= lineCount` (bounds check only); otherwise **dropped**. |
| V5 | With a `quote`: collapse whitespace runs to a single space. If the quote appears within `line +- 2`, **verified** at the cited line. |
| V6 | Quote not within `line +- 2`: search the whole file using sliding windows of 1, 2, 3, then 4 lines (first match wins). Found → **verified** at the real line with `reAnchoredFrom`. Not found → **dropped**. |
| V7 | `patchAnchored`: `true` if the verified line lies inside a new-side diff hunk of `base...head`; `false` marks pre-existing code outside the diff (kept, not dropped). |
| V8 | For checked findings (V2–V7), the machine result replaces the reviewer's `citationVerified`. |
| V9 | Reads files from `git show <head>:<path>` (falling back to working tree if untracked/uncommitted). |
