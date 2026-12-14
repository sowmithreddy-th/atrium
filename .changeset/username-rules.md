---
"@atrium-memory/core": minor
"@atrium-memory/server": minor
---

A username being chosen now follows the rules big apps use for a username people are known by everywhere: lowercase letters, numbers, dots and underscores, up to 30, starting and ending with a letter or number, with no two dots or underscores in a row, and not a reserved word such as `admin`. A username chosen here can then be used unchanged elsewhere. Usernames made before keep working, and someone invited with one may keep it. A username suggested from a name now uses a dot (`mary.jane`). `handleProblem`, `HANDLE_RULES`, `HANDLE_RESERVED` and `HANDLE_MAX` say the rules; the setup page checks the username as it is typed, as the join page does.
