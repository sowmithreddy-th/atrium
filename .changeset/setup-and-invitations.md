---
"@atrium-memory/core": minor
"@atrium-memory/store-sqlite": minor
"@atrium-memory/server": minor
---

Set up and run a server from the browser. A server started with no settings shows a setup page,
opened with a one-time code from its log, that asks for its name, its model (checked before it is
saved) and the first administrator's account. Administrators invite people at `/admin` with a link
that works once for seven days; each person chooses their own password, and the same page sends
password reset links, makes administrators, signs people out and removes them. Members sign in with
a username and password (scrypt hashes, a pause after five wrong tries), on their page and when
connecting an assistant, and can make an access key there with the command to paste into Claude
Code or Cursor. Every environment variable is now optional and still wins over what the pages save.

Core adds `atrium.accounts` (passwords and sign-in links), administrators (`admin` on `Member`,
`setAdmin`, `removeMember`) and settings in the store; `connections.approve` now takes a password or
a key. The SQLite store migrates to version 4. Administrators' own access keys also open the admin
API; `ATRIUM_ADMIN_TOKEN` remains for scripts.
