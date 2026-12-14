---
"@atrium-memory/store-sqlite": minor
"@atrium-memory/server": minor
---

The database is now locked with an encryption key, so a copy of the file or a backup cannot be read
without it:

- **What is locked:** each memory's text and the reasons beside it, and every saved setting, the
  model's API key among them, with AES-256-GCM. Each value is bound to its row, so a locked value
  copied to another memory does not open.
- **The key** is made on the first start and kept in `atrium.key` beside the database
  (`ATRIUM_KEY_FILE` to move it), readable only by the server's own user, or given in
  `ATRIUM_ENCRYPTION_KEY`. A server that is updated locks its existing database the first time it
  starts and wipes the readable copies from the file. A locked database with a missing or wrong key
  refuses to start; a new key is never made for it.
- **The administration page** shows where the key is, offers it as a download, and reminds the
  administrator until a copy has been taken.
- `SqliteStore.open(path, { key })` and `newKey()` in `@atrium-memory/store-sqlite` do the same for
  applications. Without a key, nothing changes.

It protects copies of the file, not a running server, which holds the key so it can sort facts and
answer while nobody is there.
