#!/usr/bin/env node
import { createRequire } from 'node:module';
import { SqliteStore } from '@atrium-ai/store-sqlite';
import { serve } from '@hono/node-server';
import { loadConfig } from './config.js';
import { checkModel, createPlacer } from './model.js';
import { createServer } from './server.js';

const VERSION = (createRequire(import.meta.url)('../package.json') as { version: string }).version;

async function main() {
  const config = loadConfig();
  const store = SqliteStore.open(config.database);
  const atrium = await createServer({
    store,
    config,
    version: VERSION,
    createPlacer,
    checkModel: (model) => checkModel(model),
  });

  const server = serve(
    { fetch: atrium.fetch, hostname: config.host, port: config.port },
    async (info) => {
      const name = atrium.serverName ? ` as ${atrium.serverName}` : '';
      console.log(`Atrium ${VERSION} is listening on port ${info.port}${name}`);
      // Inside a container the address it listens on is not the one a browser uses.
      const host = config.environment.publicUrl ?? `http://localhost:${info.port}`;
      await atrium.announce(host);
    },
  );

  const stop = () => {
    server.close(() => {
      store.close();
      process.exit(0);
    });
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
