---
name: grilling
description: Interview the user relentlessly along a dependency-ordered design tree until every assumption is resolved and both sides share the exact same understanding.
version: "1.0.0"
metadata:
  group: feature-pipeline
  portable: true
---

# Grilling — Dependency-Ordered Design Interview

Interview the user relentlessly until you reach a shared understanding. Map every open decision as a **design tree**: each settled decision unlocks the branches that depend on it.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are already settled — the questions you can ask *now* without guessing at answers you have not heard yet. Ask the entire frontier in one round: number each question, include concrete options/examples when helpful, and state your recommended answer. Then wait for the user's answers before starting the next round.

Format each round like this:

```markdown
❓ **Q1** — **<question title>**: <concise question with concrete trade-offs or options>

➡️ Recommended: <your recommended answer and 1-sentence reason>

---

❓ **Q2** — **<question title>**: <concise question>

➡️ Recommended: <your recommended answer and 1-sentence reason>
```

## Rules

1. **Dependencies dictate rounds:** Each round of answers reshapes the tree and pushes the frontier outward. Never ask a question in round N whose options depend on an unsettled question in round N — defer it to round N+1.
2. **Facts are your job; decisions are the user's:** Never ask the user a factual question you can answer by reading code, configs, git history, or docs. Inspect the codebase first, then bring only genuine product/design decisions to the user.
3. **Fold answers immediately:** Record every settled answer into the active living doc (`feature.md`) or plan (`plan.md`) in the same turn so nothing is lost across long threads.
4. **Stop condition:** Grilling finishes when the frontier is empty — every branch visited, no silent assumptions remaining, and the user confirms shared understanding. Do not write production code before that confirmation.
