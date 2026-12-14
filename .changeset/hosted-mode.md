---
"@atrium-memory/server": minor
"@atrium-memory/cloudflare": patch
---

`packages/cloudflare/src/hosted` is a free service on Cloudflare where everyone has their own Atrium: one person's home per Durable Object, with their own database and key and a monthly fair-use limit on the model (200 facts a person). Groups (`/g/<name>`) are only lists of who shares with whom: asking about someone works only while the two of you are in a group where they share, checked with the group each time, and nothing is copied into a group. Everyone connects their assistants at the same one address, `/mcp`.
