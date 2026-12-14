// Stops a Cloudflare build of this repository, the whole source, with the way that works instead.
//
// Cloudflare can be pointed at this repository (or a fork of it) by "Import a repository". It then
// installs every tool here, builds, and runs `wrangler deploy` at the top, which fails with a
// message about "the root of a workspace" that explains nothing. The Worker people should deploy
// is the small repository the Deploy to Cloudflare button uses. Cloudflare's builds set
// WORKERS_CI=1, so the build stops first and says so. CLONAAR_BUILD_ON_CLOUDFLARE=1 lets a build
// that knows what it is doing through.

if (process.env.WORKERS_CI && process.env.CLONAAR_BUILD_ON_CLOUDFLARE !== '1') {
  const button =
    'https://deploy.workers.cloudflare.com/?url=https://github.com/sowmithreddy-th/clonaar-memory-cloudflare';
  console.error(`
This is Clonaar Memory's source code, not the copy that runs on Cloudflare, so it cannot be deployed from here.

To run Clonaar Memory on Cloudflare, use the Deploy to Cloudflare button instead:

  ${button}

It copies the ready-to-run Clonaar Memory into a new repository of yours, asks for your setup code,
creates the store for the encryption key, and keeps your copy up to date.

Before pressing it: in Cloudflare, delete this Worker (Settings, then Delete), and in GitHub,
delete this repository or its fork if you made one, so the button can use the name "clonaar-memory".
Step by step: https://sowmithreddy-th.github.io/clonaar-memory/guides/run-a-server/#on-cloudflare-free
`);
  process.exit(1);
}
