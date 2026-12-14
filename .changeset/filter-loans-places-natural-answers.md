---
"@atrium-memory/filter": patch
"@atrium-memory/core": patch
---

Three fixes found while making the README demo:

- A loan or debt of any kind ("has student loans", "has a mortgage") now stays private. Before, only debt someone was struggling with did, and gpt-5.4-mini shared those two in 2 of 3 runs; saving up and ordinary budgets are still shared. The prompt version moves to 4, so old verdicts are judged again.
- For a meal, the kind of place someone likes ("prefers quiet restaurants") now counts as relevant even when the options do not say which kind they are. Asked alone, it was left out in 5 of 15 runs; now in 0 of 15.
- The answering rules ask for the answer first and the reason in a few plain words, never "from Sam's fact that".
