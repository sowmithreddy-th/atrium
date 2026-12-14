# @clonaar/cloudflare

Clonaar Memory on Cloudflare Workers, on the free plan. A Worker sends every request to one Durable Object,
which runs the whole server (`createServer` from `@clonaar/server`) with the memories in the
object's own SQLite database (`durableDatabase`, an `SqlDatabase` for `SqlStore`). The key that locks
them is kept apart, in Workers KV.

People deploy the ready-made copy in [`deploy/cloudflare`](../../deploy/cloudflare), which
`scripts/release/cloudflare-deploy.mjs` builds from this package at every release; the
[run a server](https://sowmithreddy-th.github.io/clonaar-memory/guides/run-a-server/#on-cloudflare-free)
guide walks through it.

```sh
pnpm build                       # from the repository root
cd packages/cloudflare
pnpm exec wrangler dev           # http://localhost:8787, with the code from .dev.vars
pnpm exec wrangler deploy        # to your own account
```

For local runs, copy `.dev.vars.example` to `.dev.vars` and set `CLONAAR_SETUP_CODE`. Every setting the
Docker version reads from its environment is read from the Worker's variables the same way.

What was measured on a free account: each request takes 0 to 5 ms of processor time, setup once 13 ms,
under the plan's 10 ms a request; the bundle is about 0.7 MB compressed, under its 3 MB.
