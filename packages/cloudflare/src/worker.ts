import { DurableObject } from 'cloudflare:workers';
import { checkModel, createPlacer, createServer, loadConfig } from '@clonaar/server';
import server from '@clonaar/server/package.json' with { type: 'json' };
import { openStore } from './open-store.js';

/**
 * Clonaar Memory on Cloudflare Workers, on the free plan. Every request goes to one Durable Object, which
 * runs the whole server: one copy, so the setup code, sign-in limits and sessions are the same for
 * every request, and the family's memories live in that object's own SQLite database.
 */

export interface Env {
  readonly CLONAAR?: DurableObjectNamespace<ClonaarMemoryServer>;
  /** The same binding in copies deployed while Clonaar Memory was called Atrium. */
  readonly ATRIUM?: DurableObjectNamespace<ClonaarMemoryServer>;
  /** Holds the key that locks the memories, apart from the database. */
  readonly KEYS: KVNamespace;
  /** A setup code chosen when deploying; see `.dev.vars.example`. */
  readonly CLONAAR_SETUP_CODE?: string;
  /** The setup code's name in copies deployed while Clonaar Memory was called Atrium. */
  readonly ATRIUM_SETUP_CODE?: string;
}

/** A chosen setup code is the only thing between the internet and a new server's setup page. */
const SHORTEST_SETUP_CODE = 12;

export default {
  fetch(request, env) {
    const servers = env.CLONAAR ?? env.ATRIUM;
    if (!servers) {
      return new Response('This Worker has no Durable Object binding named CLONAAR.\n', {
        status: 500,
      });
    }
    // 'atrium' names the one object that holds the data. It was chosen when Clonaar Memory was called
    // Atrium and must never change: another name would open an empty server.
    return servers.get(servers.idFromName('atrium')).fetch(request);
  },
} satisfies ExportedHandler<Env>;

type Server = Awaited<ReturnType<typeof createServer>>;

export class ClonaarMemoryServer extends DurableObject<Env> {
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
      const message = error instanceof Error ? error.message : 'Clonaar Memory could not start.';
      return new Response(`Clonaar Memory could not start. ${message}\n`, {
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
  const { store, encryption } = await openStore(
    ctx.storage,
    env.KEYS,
    'encryption-key',
    'cloudflare',
  );
  const chosen = (env.CLONAAR_SETUP_CODE ?? env.ATRIUM_SETUP_CODE)?.trim();
  if (chosen && chosen.length < SHORTEST_SETUP_CODE) {
    console.log(
      `CLONAAR_SETUP_CODE is shorter than ${SHORTEST_SETUP_CODE} characters, so it is not used. Use the code below, or choose a longer one in the Worker's settings.`,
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

/** The Worker's text settings, the way the Docker version reads them from its environment. */
function settingsFrom(env: Env): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}

/**
 * The same class under its name from when Clonaar Memory was called Atrium: copies deployed then name
 * it in their own wrangler.jsonc, and keep updating with this code.
 */
export { ClonaarMemoryServer as AtriumServer };
