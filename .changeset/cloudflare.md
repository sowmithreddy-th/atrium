---
"@atrium-memory/server": minor
"@atrium-memory/store-sqlite": minor
---

Atrium runs on Cloudflare Workers, on the free plan: the "Deploy to Cloudflare" button puts it on a
person's own Cloudflare account, and the copy it makes updates itself each week from new releases.
The whole server runs in one Durable Object, with the memories in its own SQLite database and their
key in Workers KV.

For it, `createServer` takes a chosen `setupCode`, the setup page fills in the web address it was
opened at when that is https, the server package exports `createServer`, `createPlacer` and
`checkModel`, and `@atrium-memory/store-sqlite/sql` exports `isLockedDatabase`.
