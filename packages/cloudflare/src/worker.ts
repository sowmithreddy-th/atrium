import { DurableObject } from 'cloudflare:workers';
import {
  checkModel,
  createPlacer,
  createServer,
  type Encryption,
  loadConfig,
} from '@atrium-ai/server';
import server from '@atrium-ai/server/package.json' with { type: 'json' };
import { isLockedDatabase, newKey, SqlStore } from '@atrium-ai/store-sqlite/sql';
import { durableDatabase } from './durable-database.js';

/**
 * Atrium on Cloudflare Workers, on the free plan. Every request goes to one Durable Object, which
 * runs the whole server: one copy, so the setup code, sign-in limits and sessions are the same for
 * every request, and the family's memories live in that object's own SQLite database.
 */

export interface Env {
  readonly ATRIUM: DurableObjectNamespace<AtriumServer>;
  /** Holds the key that locks the memories, apart from the database. */
  readonly KEYS: KVNamespace;
  /** A setup code chosen when deploying; see `.dev.vars.example`. */
  readonly ATRIUM_SETUP_CODE?: string;
}

const KEY_NAME = 'encryption-key';
/** A chosen setup code is the only thing between the internet and a new server's setup page. */
const SHORTEST_SETUP_CODE = 12;

export default {
  fetch(request, env) {
    return env.ATRIUM.get(env.ATRIUM.idFromName('atrium')).fetch(request);
  },
} satisfies ExportedHandler<Env>;

type Server = Awaited<ReturnType<typeof createServer>>;

export class AtriumServer extends DurableObject<Env> {
  #server: Promise<Server> | undefined;
  #announced = false;

  override async fetch(request: Request): Promise<Response> {
    this.#server ??= start(this.ctx, this.env);
    let server: Server;
    try {
      server = await this.#server;
    } catch (error) {
      // Tried again on the next request: a key store that did not answer may answer then.
      this.#server = undefined;
      console.error(error);
      const message = error instanceof Error ? error.message : 'Atrium could not start.';
      return new Response(`Atrium could not start. ${message}\n`, {
        status: 503,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '30' },
      });
    }
    if (!this.#announced) {
      this.#announced = true;
      await server.announce(new URL(request.url).origin);
    }
    return server.fetch(request);
  }
}

async function start(ctx: DurableObjectState, env: Env): Promise<Server> {
  const config = loadConfig(settingsFrom(env));
  const { store, encryption } = await openStore(ctx.storage, env.KEYS);
  const chosen = env.ATRIUM_SETUP_CODE?.trim();
  if (chosen && chosen.length < SHORTEST_SETUP_CODE) {
    console.log(
      `ATRIUM_SETUP_CODE is shorter than ${SHORTEST_SETUP_CODE} characters, so it is not used. Use the code below, or choose a longer one in the Worker's settings.`,
    );
  }
  return createServer({
    store,
    config,
    encryption,
    version: server.version,
    createPlacer: (model) => createPlacer(model, config.modelTimeoutMs),
    checkModel: (model) => checkModel(model, { timeoutMs: config.modelTimeoutMs }),
    setupCode: chosen && chosen.length >= SHORTEST_SETUP_CODE ? chosen : undefined,
    updates: { allowed: config.updateCheck },
    // The day's check for a newer version finishes after the response is sent.
    background: (work) => ctx.waitUntil(work),
  });
}

/**
 * Opens the database, locked with the key in KV. A database that was never locked gets a new key,
 * saved to KV before the database is locked with it; a locked one whose key cannot be read is
 * never given a new one, since that would lose every memory in it.
 */
async function openStore(
  storage: DurableObjectStorage,
  keys: KVNamespace,
): Promise<{ store: SqlStore; encryption: Encryption }> {
  const db = durableDatabase(storage);
  let key = await keys.get(KEY_NAME);
  if (key === null) {
    if (isLockedDatabase(db)) {
      throw new Error(
        'Its memories are locked with a key that its key store (Workers KV, binding KEYS) does not hold any more. Nothing was changed.',
      );
    }
    key = newKey();
    await keys.put(KEY_NAME, key);
    if ((await keys.get(KEY_NAME)) !== key) {
      throw new Error('Its key store (Workers KV, binding KEYS) did not keep a new key.');
    }
  }
  const store = await SqlStore.fromDatabase(db, { key });
  return { store, encryption: { source: 'cloudflare', key } };
}

/** The Worker's text settings, the way the Docker version reads them from its environment. */
function settingsFrom(env: Env): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}
