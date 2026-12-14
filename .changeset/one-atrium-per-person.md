---
"@atrium-memory/core": minor
"@atrium-memory/server": minor
"@atrium-memory/store-sqlite": minor
---

The family-hosting doors are gone, now that a hosted service gives each person their own home (`createServer({ home })`): `createServer` no longer takes `hosted`, and the server no longer exports `Hosting` or `AccountHosting`; `/account/continue`, the administrator's "Delete this Atrium" and `sessions.endVia` / `WebSession.via` / the store's `deleteWebSessionsVia` are removed. `createServer` returns `atrium()`, the running Atrium once it is set up.
