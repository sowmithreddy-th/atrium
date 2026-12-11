---
"@atrium-ai/core": minor
"@atrium-ai/store-sqlite": minor
"@atrium-ai/server": minor
"@atrium-ai/cloudflare": patch
---

Signing out of a hosted account signs that browser out of every Atrium it opened through the account; changing the password or using the recovery key signs every other browser out of them too. A web session can remember the sign-in elsewhere it came from (`WebSession.via`, `sessions.endVia`, a new store method `deleteWebSessionsVia` and a migration adding `web_sessions.via`).
