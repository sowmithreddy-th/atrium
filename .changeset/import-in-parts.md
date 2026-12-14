---
"@atrium-memory/server": patch
---

The memories page imports a long file in parts of 50, one request each, saying how far it has got.
On Cloudflare's free plan a request may call the model only 50 times, so a whole file of a few
hundred memories ran out partway and left the rest private and unchecked. A short file, or a browser
without the page's script, sends the file whole as before.
