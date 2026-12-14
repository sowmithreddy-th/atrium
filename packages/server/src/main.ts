#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { serve } from '@hono/node-server';
import { resetPassword, USAGE } from './cli.js';
import { type Config, loadConfig } from './config.js';
import { openDatabase } from './encryption.js';
import { checkModel, createPlacer } from './model.js';
import { createServer } from './server.js';

const VERSION = (createRequire(import.meta.url)('../package.json') as { version: string }).version;

/**
 * A server set up while Clonaar Memory was called Atrium keeps its files: its database, atrium.db,
 * when none exists under the new name in the same folder, and the key beside it, atrium.key, when no
 * key file was named and none exists under the new name.
 */
function keepOldFiles(config: Config): Config {
  if (config.database === ':memory:') return config;
  const folder = dirname(config.database);
  const oldDatabase = join(folder, 'atrium.db');
  const database =
    !existsSync(config.database) && existsSync(oldDatabase) ? oldDatabase : config.database;
  const newKey = join(folder, 'clonaar-memory.key');
  const oldKey = join(folder, 'atrium.key');
  const keyFile =
    config.keyFile === newKey && !existsSync(newKey) && existsSync(oldKey)
      ? oldKey
      : config.keyFile;
  return { ...config, database, ...(keyFile ? { keyFile } : {}) };
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'help' || command === '--help' || command === '-h') {
    console.log(USAGE);
    return;
  }
  if (command === '--version' || command === '-v') {
    console.log(VERSION);
    return;
  }
  if (command !== undefined && command !== 'reset-password') {
    console.error(`Unknown command: ${command}\n\n${USAGE}`);
    process.exit(2);
  }

  const config = keepOldFiles(loadConfig());
  const { store, encryption, created } = await openDatabase(config);
  if (created && encryption?.path) {
    console.log(
      `Made an encryption key in ${encryption.path}. Every memory is locked with it. Keep a copy somewhere other than this server: without it, the database and its backups cannot be opened.`,
    );
  }
  if (command === 'reset-password') {
    try {
      console.log(await resetPassword(store, config, args[0]));
    } finally {
      store.close();
    }
    return;
  }
  const clonaar = await createServer({
    store,
    config,
    encryption,
    version: VERSION,
    createPlacer: (model) => createPlacer(model, config.modelTimeoutMs),
    checkModel: (model) => checkModel(model, { timeoutMs: config.modelTimeoutMs }),
    updates: { allowed: config.updateCheck },
  });

  const server = serve(
    { fetch: clonaar.fetch, hostname: config.host, port: config.port },
    async (info) => {
      const name = clonaar.serverName ? ` as ${clonaar.serverName}` : '';
      console.log(`Clonaar Memory ${VERSION} is listening on port ${info.port}${name}`);
      // Inside a container the address it listens on is not the one a browser uses.
      const host =
        config.environment.publicUrl ?? `http://localhost:${config.browserPort ?? info.port}`;
      await clonaar.announce(host);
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
