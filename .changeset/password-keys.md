---
"@atrium-memory/core": minor
"@atrium-memory/server": minor
"@atrium-memory/store-sqlite": minor
---

Passwords are now turned into a "password key" in the person's own browser before they are sent:
600,000 rounds of PBKDF2-SHA256, salted with their address. The server keeps a salted hash of the
key, so it no longer spends processor time on every sign-in, which lets Atrium run on small free
plans. Where a page has no Web Crypto (opened over plain http from another computer) the server runs
the same step. A password saved by an earlier version still works when it is typed, and is stored
the new way then.

The memory lock uses Web Crypto too, with the same stored form, and `SqliteStore.open`,
`SqlStore.fromDatabase` and `openDatabase` now return promises.

The new-password boxes on the account page no longer share the id `password` with the section's
heading, so their label points at the box.
