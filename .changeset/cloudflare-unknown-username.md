---
"@clonaar/core": patch
---

Signing in with a username that has no password, on Clonaar Memory for Cloudflare, no longer fails with a
server error. The comparison that keeps unknown usernames as slow as wrong passwords ran 600,000
rounds of PBKDF2 on the server, which Cloudflare Workers refuse; it now needs none, and a password a
server cannot check is a failed sign-in, never an error.
