---
"@atrium-memory/server": minor
---

**New versions.** Once a day, on a day it is used, Atrium downloads one small public file from
GitHub, `latest.json` on the newest release, and the administration page says when a newer Atrium is
out and how to update. It sends nothing about anyone: no names, no memories, no numbers. GitHub counts
how often the file is downloaded, which is how the people who make Atrium know how many Atriums are in
use. Turn it off under **Server** on the administration page, or with `ATRIUM_UPDATE_CHECK=off`.
