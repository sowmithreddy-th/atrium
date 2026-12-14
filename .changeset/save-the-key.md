---
"@atrium-memory/server": patch
---

Saving the encryption key from the administration page now works the way a person keeps it. **Show
the key to save it** opens a page with the key to copy into a password manager, a file to download,
and **I have saved it**. The page no longer goes on saying nobody has a copy after one was
downloaded, and only saving or downloading counts as a copy kept. The downloaded file starts with a
few lines saying which server it opens and how to put it back, and the server reads such a file as
its key file as it is.
