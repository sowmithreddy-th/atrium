import { DurableObject } from 'cloudflare:workers';
import { checkModel, createPlacer, createServer, loadConfig } from '@atrium-ai/server';
import server from '@atrium-ai/server/package.json' with { type: 'json' };
import { openStore } from '../open-store.js';
import { Account, attempt } from './account.js';
import { meteredPlacer } from './meter.js';
import { deletedAtriumPage, noAtriumPage, respond } from './pages.js';
import {
  apexOrigin,
  count,
  DEFAULT_MODEL,
  DEFAULT_MONTHLY_FACTS,
  type HostedEnv,
  serviceOf,
} from './settings.js';

const NAME = 'hosted:name';
const CODE = 'hosted:code';
const DELETED = 'hosted:deleted';

/** Twelve letters and digits that cannot be mistaken for each other, as the server's own code. */
function setupCode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = [...bytes].map((byte) => letters[byte % letters.length]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8).join('')}`;
}

type Server = Awaited<ReturnType<typeof createServer>>;

/**
 * One family's Atrium: the whole server in its own Durable Object (`idFromName(<name>)`), with its
 * own SQLite database and its own key, as the one-family Cloudflare version runs. Families share
 * nothing but the code and the model's bill.
 */
export class FamilyAtrium extends DurableObject<HostedEnv> {
  #server: Promise<Server> | undefined;

  /**
   * Takes the name for a new family and returns the code that opens its setup page, or why not.
   * A name is taken once, and a deleted Atrium's name is never given out again, so a link or a
   * connected assistant from before can never reach someone else's memories.
   */
  async claim(name: string): Promise<{ code: string } | 'taken'> {
    const kv = this.ctx.storage.kv;
    if (kv.get(DELETED) || kv.get(NAME)) {
      return 'taken';
    }
    const code = setupCode();
    kv.put(NAME, name);
    kv.put(CODE, code);
    return { code };
  }

  override async fetch(request: Request): Promise<Response> {
    const kv = this.ctx.storage.kv;
    const service = serviceOf(this.env);
    if (kv.get(DELETED)) {
      return respond(deletedAtriumPage(service), 410);
    }
    const name = kv.get(NAME);
    if (typeof name !== 'string') {
      const url = new URL(request.url);
      return respond(noAtriumPage(service, apexOrigin(url, service.domain)), 404);
    }
    let running: Server;
    try {
      running = await this.#running(name);
    } catch (error) {
      console.error(error);
      return new Response('This Atrium could not start. Please try again in a minute.\n', {
        status: 503,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '30' },
      });
    }
    return running.fetch(request);
  }

  /** The server, started on first use. */
  async #running(name: string): Promise<Server> {
    this.#server ??= this.#start(name, String(this.ctx.storage.kv.get(CODE)));
    try {
      return await this.#server;
    } catch (error) {
      this.#server = undefined;
      throw error;
    }
  }

  /** The doors the account service uses (see the server's `hosted-accounts.ts`). */
  async #doors() {
    const kv = this.ctx.storage.kv;
    const name = kv.get(NAME);
    if (kv.get(DELETED) || typeof name !== 'string') {
      return undefined;
    }
    const doors = (await this.#running(name)).accounts;
    if (!doors) {
      throw new Error('A hosted Atrium runs with accounts kept by the service.');
    }
    return doors;
  }

  /** Sets up a just-claimed Atrium with its first administrator. */
  async setUp(
    _name: string,
    input: { displayName: string; handle: string; password: string },
  ): Promise<{ member: string } | { problem: string }> {
    const doors = await this.#doors();
    return doors ? doors.setUp(input) : { problem: 'This Atrium no longer exists.' };
  }

  async handOff(handle: string, password: string, via?: string): Promise<string | undefined> {
    return (await this.#doors())?.handOff(handle, password, via);
  }

  async signOutVia(via: string[]): Promise<number> {
    return (await (await this.#doors())?.signOutVia(via)) ?? 0;
  }

  async invitation(token: string): Promise<boolean> {
    return (await (await this.#doors())?.invitation(token)) ?? false;
  }

  async acceptInvite(
    token: string,
    input: { name: string; handle: string; password: string },
  ): Promise<{ member: string } | { problem: string } | 'gone'> {
    const doors = await this.#doors();
    return doors ? doors.acceptInvite(token, input) : 'gone';
  }

  async #start(name: string, code: string): Promise<Server> {
    const env = this.env;
    const service = serviceOf(env);
    const host = `${name}.${service.domain}`;
    const local = service.domain === 'localhost' || service.domain.endsWith('.localhost');
    const config = loadConfig({
      ATRIUM_SERVER_NAME: host,
      // On this computer the address has a port and no https, so links follow the request instead.
      ...(local ? {} : { ATRIUM_PUBLIC_URL: `https://${host}` }),
      ATRIUM_MODEL_PROVIDER: 'openai',
      ATRIUM_MODEL: env.HOSTED_MODEL?.trim() || DEFAULT_MODEL,
      ...(env.HOSTED_MODEL_BASE_URL ? { ATRIUM_MODEL_BASE_URL: env.HOSTED_MODEL_BASE_URL } : {}),
      ...(env.OPENAI_API_KEY ? { OPENAI_API_KEY: env.OPENAI_API_KEY } : {}),
      // The service updates every family by deploying; nothing checks GitHub per family.
      ATRIUM_UPDATE_CHECK: 'off',
    });
    const { store, encryption } = await openStore(
      this.ctx.storage,
      env.KEYS,
      `family:${name}`,
      'hosted',
    );
    const limit = count(env.HOSTED_MONTHLY_FACTS, DEFAULT_MONTHLY_FACTS);
    return createServer({
      store,
      config,
      encryption,
      version: server.version,
      createPlacer: (model) =>
        meteredPlacer(createPlacer(model, config.modelTimeoutMs), {
          tally: this.ctx.storage.kv,
          limit,
          service: service.name,
        }),
      checkModel: (model) => checkModel(model, { timeoutMs: config.modelTimeoutMs }),
      setupCode: code,
      hosted: {
        name: service.name,
        deleteAtrium: (people) => this.#delete(name, people),
        removed: (username) => this.#offLists(name, [username]),
        accounts: {
          signInUrl: (next, here) =>
            `${apexOrigin(here, service.domain)}/continue?${new URLSearchParams({ group: name, next })}`,
          joinUrl: (token, here) =>
            `${apexOrigin(here, service.domain)}/join?${new URLSearchParams({ group: name, invite: token })}`,
          accountUrl: (here) => `${apexOrigin(here, service.domain)}/account`,
          signOutUrl: (here) => `${apexOrigin(here, service.domain)}/sign-out`,
        },
      },
      photos: env.HOSTED_PHOTOS === 'on',
      background: (work) => this.ctx.waitUntil(work),
    });
  }

  /** Takes this Atrium off these people's lists of Atriums. One that fails is cleaned when opened. */
  async #offLists(name: string, people: readonly string[]): Promise<void> {
    await Promise.allSettled(
      people.map((username) =>
        this.env.ACCOUNTS.get(this.env.ACCOUNTS.idFromName(username)).removeGroup(name),
      ),
    );
  }

  /** Everything goes: the database, the count, the code, and the key in KV. Only a mark stays. */
  async #delete(name: string, people: readonly string[]): Promise<void> {
    await this.env.KEYS.delete(`family:${name}`);
    // It leaves every member's list now, rather than when each next tries to open it.
    await this.#offLists(name, people);
    await this.ctx.storage.deleteAll();
    this.ctx.storage.kv.put(DELETED, true);
    this.#server = undefined;
  }
}

/**
 * How many new Atriums one internet address has started today, kept in its own small Durable
 * Object (`idFromName` of the address's hash, so the address itself is never stored).
 */
export class SignupLimit extends DurableObject<HostedEnv> {
  /** Counts one more if today's count is under `perDay`; false when it is not. */
  async take(perDay: number, today: string): Promise<boolean> {
    const kv = this.ctx.storage.kv;
    const day = kv.get('day');
    const used = day === today ? Number(kv.get('count')) || 0 : 0;
    if (used >= perDay) {
      return false;
    }
    kv.put('day', today);
    kv.put('count', used + 1);
    return true;
  }
}

/**
 * One person's account (see `account.ts`), in its own Durable Object, `idFromName(<username>)`:
 * a username is taken once, for everyone, because only one object can ever hold it.
 */
export class HostedAccount extends DurableObject<HostedEnv> {
  #account(): Account {
    const kv = this.ctx.storage.kv;
    return new Account(
      {
        get: (key) => kv.get(key),
        put: (key, value) => kv.put(key, value),
        delete: (key) => void kv.delete(key),
        list: (prefix) => kv.list({ prefix }),
      },
      serviceOf(this.env).domain,
    );
  }

  create(input: { username: string; name: string; passwordKey: string }) {
    return attempt(() => this.#account().create(input));
  }
  signIn(passwordKey: string) {
    return attempt(() => this.#account().signIn(passwordKey));
  }
  session(token: string) {
    return this.#account().session(token);
  }
  signOut(token: string) {
    return this.#account().signOut(token);
  }
  sessionIds() {
    return this.#account().sessionIds();
  }
  groups() {
    return this.#account().groups();
  }
  newCredential(host: string) {
    return attempt(() => this.#account().newCredential(host));
  }
  addGroup(token: string, name: string, credential: string) {
    return attempt(async () => {
      await this.#account().addGroup(token, name, credential);
      return null;
    });
  }
  credential(token: string, name: string) {
    return attempt(async () => (await this.#account().credential(token, name)) ?? null);
  }
  removeGroup(name: string) {
    this.#account().removeGroup(name);
  }
  hasRecoveryKey() {
    return this.#account().hasRecoveryKey();
  }
  makeRecoveryKey(token: string) {
    return attempt(() => this.#account().makeRecoveryKey(token));
  }
  changePassword(token: string, current: string, next: string) {
    return attempt(() => this.#account().changePassword(token, current, next));
  }
  recover(recoveryKey: string, next: string) {
    return attempt(() => this.#account().recover(recoveryKey, next));
  }
  remove(token: string, passwordKey: string) {
    return attempt(() =>
      this.#account()
        .remove(token, passwordKey)
        .then(() => null),
    );
  }
}
