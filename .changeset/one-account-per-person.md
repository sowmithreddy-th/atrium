---
"@clonaar/core": minor
"@clonaar/server": minor
"@clonaar/store-sqlite": minor
---

The family-hosting doors are gone, now that a hosted service gives each person their own home (`createServer({ home })`): `createServer` no longer takes `hosted`, and the server no longer exports `Hosting` or `AccountHosting`; `/account/continue`, the administrator's "Delete this server" and `sessions.endVia` / `WebSession.via` / the store's `deleteWebSessionsVia` are removed. `createServer` returns `clonaar-memory()`, the running Clonaar Memory once it is set up.
