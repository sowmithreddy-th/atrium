---
"@atrium-ai/core": minor
"@atrium-ai/server": patch
---

A username being chosen can no longer have two dots, dashes or underscores in a row (`priya..k`), which read as a typing slip; usernames made before keep working, and someone invited with one may keep it. `handleProblem` and `HANDLE_RULES` say the rule, and the setup page now checks the username as it is typed, as the join page does.
