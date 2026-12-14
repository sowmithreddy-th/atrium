---
"@clonaar/core": minor
"@clonaar/store-sqlite": minor
"@clonaar/server": minor
"@clonaar/client": minor
"@clonaar/cloudflare": minor
---

Self-hosted Clonaar Memory now works like hosted: everyone on the server sees what you share, and
anyone you would rather not can be left out with **Stop sharing with them**, one way and silently,
until you choose **Share with them again**. "Only people I approve" and every approval step (ask to
read, approve, decline, remove, leave) are gone. Upgrading keeps who could read whom: a member who
had chosen "Only people I approve" now stops sharing with everyone they had not approved.

For programs: `/v1/access*` is replaced by `GET /v1/sharing` (`{ sharedWith, stopped, canAsk }`),
`PUT /v1/sharing/stopped/:person` and `DELETE /v1/sharing/stopped/:person`. The TypeScript client's
`access` becomes `sharing.overview()`, `sharing.stop()` and `sharing.resume()`; the Python client's
becomes `sharing_overview()`, `stop_sharing()` and `share_again()`. In the core, `setReaders`,
`requestAccess`, `approve`, `remove`, `leave` and `accessOverview` are removed; use `withhold`,
`shareAgain` and `listWithheld`. The SQLite store migrates to drop the approvals table.
