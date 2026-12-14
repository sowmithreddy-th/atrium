---
"@atrium-memory/core": minor
"@atrium-memory/server": minor
"@atrium-memory/store-sqlite": minor
---

A memory is **private** or **shared**, nothing between. The choice of which groups see one shared memory ("Seen by: Only Family") is gone: a shared memory is seen by everyone in the groups you share with, except people you blocked or stopped sharing with. A memory someone had limited to some groups becomes private when the database is upgraded (the safe side), and can be shared again from your page. `Atrium.setAudience`, `AtriumStore.setAudience`, `Memory.audience` and `POST /account/memories/:id/audience` are removed.
