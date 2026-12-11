---
"@atrium-ai/server": minor
"@atrium-ai/cloudflare": patch
---

A deleted hosted Atrium leaves every member's list at once: `Hosting.deleteAtrium(people)` now receives the members' usernames. With accounts kept elsewhere, the administrator's page no longer offers to sign a member out: each person signs out of their own account and disconnects their own assistants, and removing someone ends everything.
