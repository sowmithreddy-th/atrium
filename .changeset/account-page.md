---
"@atrium-memory/core": minor
"@atrium-memory/store-sqlite": minor
"@atrium-memory/server": minor
---

Add the members' web page at `/account`. Members sign in with their access key and manage their
memories, approvals, blocks and connected assistants, and see who read what they share. Sign-in
uses web sessions in core (`atrium.sessions`), stored in a new `web_sessions` table; signing a member
out everywhere now also ends their web sessions.
