---
"@atrium-memory/core": minor
"@atrium-memory/store-sqlite": minor
"@atrium-memory/server": minor
"@atrium-memory/client": minor
---

See that saving works:

- **Where each memory came from.** Every new memory records whether it was saved on the member's
  page, through the HTTP API or by an assistant, and which one: the name it signed in with, or the
  program an access key was made for. Keys made on the member's page carry that program's name.
  `GET /v1/memories` and the download include `savedVia`; readers through `/v1/ask` never see it.
- **What your assistants saved.** The member's page shows, under Your AI assistants, how many
  memories each assistant saved in each of the last 14 days, so a quiet connection is easy to spot.
- **One-line confirmation.** The connector asks the assistant to tell the member in one short line
  what it saved.
- **Standing instructions.** Each assistant's steps end with optional words to paste into its own
  instructions (Custom instructions, CLAUDE.md, Cursor User Rules, and so on), so it remembers to use
  Atrium in every chat.
- The store adds a migration: `tokens.label`, `memories.saved_via` and `memories.saved_by`.
