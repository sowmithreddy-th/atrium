---
"@atrium-memory/core": minor
"@atrium-memory/server": minor
---

Members can take their memories with them, and bring them in. The memories file is now version 2,
with each memory's id, the filter's reasons and when it last changed, and is described in
docs/memories-format.md. A member's page imports a memories file from another server (each memory is
placed again, private ones stay private, none is added twice) and downloads the same memories as
plain text. The API has `GET /v1/memories/export` and `POST /v1/memories/import`, which takes files
up to 8 MB. Core exports `memoriesFile`, `memoriesText`, `readMemoriesFile` and
`Atrium.importMemories`.
