---
"@atrium-memory/core": minor
"@atrium-memory/store-sqlite": minor
"@atrium-memory/server": minor
---

**Sign-in history.** Each person's page lists every link made for them to choose a password, who
made it, and when one was used, and warns at the top for two weeks after a password is changed with a
reset link. Nothing lets an administrator remove these lines, so an administrator who uses a reset
link to sign in as someone cannot hide it. `accounts.createLink` takes the administrator who made the
link, and `accounts.events` lists the history; stores gain `addAccountEvent` and `listAccountEvents`.
