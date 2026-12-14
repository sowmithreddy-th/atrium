---
"@atrium-memory/server": minor
---

Add `atrium reset-password <username>`, which prints a link that lets a member choose a new
password. It is for the one case the pages cannot cover: the only administrator forgot theirs. Run it
on the server's machine, for example `docker compose exec atrium node dist/main.js reset-password priya`.
`atrium help` lists the commands.
