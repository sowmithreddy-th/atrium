import { DurableObject } from 'cloudflare:workers';
import type { RegisteredClient } from '@clonaar/core';
import { checkModel, createPlacer, loadConfig } from '@clonaar/server';
import server from '@clonaar/server/package.json' with { type: 'json' };
import { openStore } from '../open-store.js';
import { GroupBook } from './group-book.js';
import { FRONT, HomePlace } from './home-place.js';
import { DEFAULT_MODEL, type HostedEnv, serviceOf } from './settings.js';
import type { GroupDoor, HomeDoor } from './wiring.js';

/**
 * The service's Durable Objects. Each is a thin holder: the rules are in group-book.ts,
 * home-place.ts and wiring.ts, which the tests run as they are.
 */

/** One person's home, `idFromName(<username>)`; the one named `~` holds nobody (router.ts). */
export class PersonHome extends DurableObject<HostedEnv> {
  #place: HomePlace | undefined;

  #home(): HomePlace {
    if (this.#place) return this.#place;
    const env = this.env;
    const service = serviceOf(env);
    const username = this.ctx.storage.kv.get('home:username');
    if (typeof username !== 'string') {
      throw new Error('This home was opened without its name.');
    }
    const local = service.domain === 'localhost' || service.domain.endsWith('.localhost');
    const config = loadConfig({
      CLONAAR_SERVER_NAME: service.domain,
      // On this computer the address has a port and no https, so links follow the request instead.
      ...(local ? {} : { CLONAAR_PUBLIC_URL: `https://${service.domain}` }),
      CLONAAR_MODEL_PROVIDER: 'openai',
      CLONAAR_MODEL: env.HOSTED_MODEL?.trim() || DEFAULT_MODEL,
      ...(env.HOSTED_MODEL_BASE_URL ? { CLONAAR_MODEL_BASE_URL: env.HOSTED_MODEL_BASE_URL } : {}),
      ...(env.OPENAI_API_KEY ? { OPENAI_API_KEY: env.OPENAI_API_KEY } : {}),
      // The service updates everyone by deploying; nothing checks GitHub per home.
      CLONAAR_UPDATE_CHECK: 'off',
    });
    const keyName = `home:${username}`;
    this.#place = new HomePlace({
      username,
      service,
      kv: this.ctx.storage.kv,
      config,
      version: server.version,
      open: () => openStore(this.ctx.storage, env.KEYS, keyName, 'hosted'),
      wipe: async () => {
        await env.KEYS.delete(keyName);
        await this.ctx.storage.deleteAll();
        // The name is kept, so the home still knows whose it was.
        this.ctx.storage.kv.put('home:username', username);
      },
      createPlacer: (model) => createPlacer(model, config.modelTimeoutMs),
      checkModel: (model) => checkModel(model, { timeoutMs: config.modelTimeoutMs }),
      group: (name) => groupDoor(env, name),
      home: (other) => homeDoor(env, other),
      clients: {
        add: (client) => env.CLIENTS.get(env.CLIENTS.idFromName('clients')).add(client),
        get: (id) => env.CLIENTS.get(env.CLIENTS.idFromName('clients')).get(id),
      },
      photos: env.HOSTED_PHOTOS === 'on',
      alone: (work) => this.ctx.blockConcurrencyWhile(work),
      background: (work) => this.ctx.waitUntil(work),
    });
    return this.#place;
  }

  /** Names the home the first time it is reached; a home's name never changes. */
  #named(username: string): void {
    const kv = this.ctx.storage.kv;
    const kept = kv.get('home:username');
    if (kept === undefined) {
      kv.put('home:username', username);
    } else if (kept !== username) {
      throw new Error('This home was reached under another name.');
    }
  }

  async open(username: string, request: Request): Promise<Response> {
    this.#named(username);
    try {
      return await this.#home().fetch(request);
    } catch (error) {
      console.error(error);
      return new Response(
        'Your memories could not be opened just now. Please try again in a minute.\n',
        {
          status: 503,
          headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '30' },
        },
      );
    }
  }

  mayBeReadBy(username: string, reader: string, name: string) {
    this.#named(username);
    return this.#home().visitor.mayBeReadBy(reader, name);
  }
  answer(
    username: string,
    asker: string,
    name: string,
    input: { question: string; limit: number },
  ) {
    this.#named(username);
    return this.#home().visitor.answer(asker, name, input);
  }
  photoFor(username: string, viewer: string) {
    this.#named(username);
    return this.#home().visitor.photoFor(viewer);
  }
  photoVersionFor(username: string, viewer: string) {
    this.#named(username);
    return this.#home().visitor.photoVersionFor(viewer);
  }
  sharedCountFor(username: string, viewer: string) {
    this.#named(username);
    return this.#home().visitor.sharedCountFor(viewer);
  }
  forgetGroup(username: string, name: string) {
    this.#named(username);
    return this.#home().visitor.forgetGroup(name);
  }
  removeCard(username: string, person: string) {
    this.#named(username);
    return this.#home().visitor.removeCard(person);
  }
}

/** Another person's home, reached by RPC. */
export function homeDoor(env: HostedEnv, username: string): HomeDoor {
  const stub = env.HOMES.get(env.HOMES.idFromName(username));
  return {
    mayBeReadBy: (reader, name) => stub.mayBeReadBy(username, reader, name),
    answer: (asker, name, input) => stub.answer(username, asker, name, input),
    photoFor: (viewer) => stub.photoFor(username, viewer),
    photoVersionFor: (viewer) => stub.photoVersionFor(username, viewer),
    sharedCountFor: (viewer) => stub.sharedCountFor(username, viewer),
    forgetGroup: (name) => stub.forgetGroup(username, name),
    removeCard: (person) => stub.removeCard(username, person),
  } as HomeDoor;
}

/** A request handed to a person's home. */
export function openHome(env: HostedEnv, username: string, request: Request): Promise<Response> {
  return env.HOMES.get(env.HOMES.idFromName(username)).open(username, request);
}

export { FRONT };

/** One group, `idFromName(<name>)`: a list of people (group-book.ts). */
export class Group extends DurableObject<HostedEnv> {
  #book = new GroupBook(this.ctx.storage.kv);

  create(name: string, title: string, founder: { username: string; name: string }) {
    return this.#book.create(name, title, founder);
  }
  view(username: string, name?: string) {
    return this.#book.view(username, name);
  }
  summary(username: string, name?: string) {
    return this.#book.summary(username, name);
  }
  people(username: string) {
    return this.#book.people(username);
  }
  sharesWith(reader: string, subject: string) {
    return this.#book.sharesWith(reader, subject);
  }
  together(a: string, b: string) {
    return this.#book.together(a, b);
  }
  invite(by: string) {
    return this.#book.invite(by);
  }
  newLink(by: string) {
    return this.#book.newLink(by);
  }
  letBack(by: string, username: string) {
    return this.#book.letBack(by, username);
  }
  invitation(secret: string, username: string) {
    return this.#book.invitation(secret, username);
  }
  join(secret: string, person: { username: string; name: string }, shares: boolean) {
    return this.#book.join(secret, person, shares);
  }
  share(username: string, on: boolean) {
    return this.#book.share(username, on);
  }
  leave(username: string) {
    return this.#book.leave(username);
  }
  remove(by: string, username: string) {
    return this.#book.remove(by, username);
  }
  makeAdmin(by: string, username: string) {
    return this.#book.makeAdmin(by, username);
  }
  dismissAdmin(by: string, username: string) {
    return this.#book.dismissAdmin(by, username);
  }
  rename(by: string, title: string) {
    return this.#book.rename(by, title);
  }
  end(by: string) {
    return this.#book.end(by);
  }
}

export function groupDoor(env: HostedEnv, name: string): GroupDoor {
  return env.GROUPS.get(env.GROUPS.idFromName(name)) as unknown as GroupDoor;
}

/** The assistants that registered themselves: one place for every home (core `ClientBook`). */
export class Clients extends DurableObject<HostedEnv> {
  add(client: RegisteredClient): void {
    this.ctx.storage.kv.put(`client:${client.id}`, client);
  }
  get(id: string): RegisteredClient | undefined {
    return this.ctx.storage.kv.get(`client:${id}`) as RegisteredClient | undefined;
  }
}

/**
 * How many new accounts one internet address has made today, kept in its own small Durable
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
