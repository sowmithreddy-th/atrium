---
"@atrium-memory/server": patch
---

When a browser was signed in without the password (with an access key, say) and cannot open the
member's private memories, the password is now asked in one line at the top of the private memories,
where the locked ones are, instead of in a section of its own at the top of the page. Opening them
returns to Your memories. The warnings that need the recovery key, or ask for one to be made, stay at
the top.
