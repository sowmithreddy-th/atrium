---
"@atrium-memory/core": minor
"@atrium-memory/store-sqlite": minor
"@atrium-memory/server": minor
"@atrium-memory/client": minor
---

Looking someone up no longer leaves a trace. Atrium kept a record of who asked about a person and
which of their memories answered, and showed it on that person's page as "What people's assistants
saw". That spoiled surprises (a gift question shows in the facts read) and made people shy to ask.
Now only the time of each answer is kept, and the page shows one line, "Assistants of people you
approved receive only what you share. Your private memories are never sent.", with how many
questions what you share answered in the last 30 days. The old records are deleted when the server
upgrades. Removed: `GET /v1/audit`, `auditLog()` in the TypeScript client and `audit_log()` in the
Python client, and the `AuditEntry` type.
