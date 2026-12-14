---
"@atrium-memory/core": patch
"@atrium-memory/server": patch
---

Ordinary mistakes no longer end in "Something went wrong on the server". An empty password, or one a
page's script did not prepare, is refused with a sentence instead of running PBKDF2 on the server,
which Cloudflare Workers refuse (opening private memories, starting again, changing a password, and
signing in). A form whose upload broke off is a bad request, and an assistant sending `null` as its
token request is refused, not an error. A new test sends every route, signed out and in, odd values
the way people and programs really send them, as Cloudflare runs, and fails on any server error.
