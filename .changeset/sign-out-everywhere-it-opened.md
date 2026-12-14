---
"@atrium-memory/store-sqlite": patch
---

The database gains a `web_sessions.via` column, which nothing writes any more; it stays so that databases already holding it keep opening.
