---
"@atrium-ai/server": minor
---

A server can be run by a service for a family (`hosted` in `createServer`): the setup page takes the code from the sign-up and never asks for a model or key, the administration page says whose model sorts facts, and the administrator can delete the whole Atrium after typing its name. `packages/cloudflare/src/hosted` is that service on Cloudflare: one front page where a family picks a name, and each family's Atrium in its own Durable Object, with its own database and key and a monthly fair-use limit on the model.
