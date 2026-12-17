import type { ClientBook, ClonaarMemoryStore } from '@clonaar/core';
import {
  type Config,
  createServer,
  type Encryption,
  type HomeHosting,
  type HomeLinks,
  type ServerOptions,
} from '@clonaar/server';
import { meteredPlacer, type Tally } from './meter.js';
import { deletedPage, respond, type Service } from './pages.js';
import { type GroupDoor, type HomeDoor, type Wiring, wire } from './wiring.js';

/**
 * One person's home: their whole Clonaar Memory, with only them in it, in its own Durable Object
 * (`idFromName(<username>)`), with its own database and key. The people they share with are only
 * cards here; each answers from their own home, asked through the groups both are in.
 */

/** The home that holds nobody: it answers what needs no person (see router.ts). */
export const FRONT = '~';

/** Where a home keeps its marks: its Durable Object's own storage (`ctx.storage.kv`). */
export interface HomeStorage extends Tally {
  delete(key: string): void;
}

export interface HomeDeps {
  readonly username: string;
  readonly service: Service;
  readonly kv: HomeStorage;
  readonly config: Config;
  readonly version: string;
  /** Opens the home's database, made and locked with a new key the first time. */
  open(): Promise<{ store: ClonaarMemoryStore; encryption?: Encryption | undefined }>;
  /** The database and its key, gone for good. */
  wipe(): Promise<void>;
  readonly createPlacer: ServerOptions['createPlacer'];
  readonly checkModel: ServerOptions['checkModel'];
  group(name: string): GroupDoor;
  home(username: string): HomeDoor;
  readonly clients: ClientBook;
  readonly photos: boolean;
  /** Runs `work` with no other request in the home meanwhile (`blockConcurrencyWhile`). */
  alone<T>(work: () => Promise<T>): Promise<T>;
  background?(work: Promise<void>): void;
}

type Server = Awaited<ReturnType<typeof createServer>>;

const CREATED = 'home:created';
const DELETED = 'home:deleted';
const GROUPS = 'home:groups';

/** The service's own pages a home sends people to (see pages.ts and router.ts). */
export const LINKS: HomeLinks = {
  front: '/',
  signIn: (next, problem) =>
    `/sign-in?${new URLSearchParams({ ...(next !== '/account' ? { next } : {}), ...(problem ?? {}) })}`,
  signUpFor: (next) => `/sign-up?${new URLSearchParams({ next })}`,
  signUp: (problem) => `/sign-up?${new URLSearchParams(problem)}`,
  forgot: (problem) => `/forgot?${new URLSearchParams(problem)}`,
  groups: '/groups',
  group: (name) => `/g/${encodeURIComponent(name)}`,
};

export class HomePlace {
  readonly #deps: HomeDeps;
  #server: Promise<Server> | undefined;
  #running: Server | undefined;
  readonly #wiring: Wiring;

  constructor(deps: HomeDeps) {
    this.#deps = deps;
    const kv = deps.kv;
    this.#wiring = wire({
      username: deps.username,
      domain: deps.service.domain,
      clonaar: () => {
        const clonaar = this.#running?.clonaar();
        if (!clonaar) throw new Error('This home is not running.');
        return clonaar;
      },
      list: {
        get: () => (kv.get(GROUPS) as string[] | undefined) ?? [],
        set: (names) => kv.put(GROUPS, names),
      },
      group: deps.group,
      home: deps.home,
    });
  }

  /** Whether the home is somebody's: made, and not deleted. The front home is always open. */
  #lived(): boolean {
    const kv = this.#deps.kv;
    return !kv.get(DELETED) && (this.#deps.username === FRONT || kv.get(CREATED) === true);
  }

  async fetch(request: Request): Promise<Response> {
    const kv = this.#deps.kv;
    const url = new URL(request.url);
    const path = url.pathname;
    const making = request.method === 'POST' && path === '/account/create';
    if (kv.get(DELETED)) {
      if (making) {
        return taken(request);
      }
      // Signing in to a deleted account reads as any wrong sign-in: it says so on the form.
      if (
        request.method === 'POST' &&
        (path === '/account/sign-in' || path === '/account/forgot')
      ) {
        return nobody(request, path);
      }
      return gone(path, this.#deps.service);
    }
    if (making && this.#deps.username !== FRONT) {
      return this.#deps.alone(() => this.#create(request));
    }
    if (!this.#lived()) {
      return nobody(request, path);
    }
    return (await this.#start()).fetch(request);
  }

  /** A new person's first visit; a failed one leaves nothing behind. */
  async #create(request: Request): Promise<Response> {
    const kv = this.#deps.kv;
    if (kv.get(CREATED) === true) {
      return taken(request);
    }
    const response = await (await this.#start()).fetch(request);
    const location = response.headers.get('location') ?? '';
    if (response.status === 303 && !location.startsWith('/sign-up')) {
      kv.put(CREATED, true);
      return response;
    }
    await this.#stop();
    return response;
  }

  /** The server, started on first use. */
  async #start(): Promise<Server> {
    this.#server ??= this.#begin();
    try {
      return await this.#server;
    } catch (error) {
      this.#server = undefined;
      throw error;
    }
  }

  async #begin(): Promise<Server> {
    const deps = this.#deps;
    const { store, encryption } = await deps.open();
    const wiring = this.#wiring;
    const hosting: HomeHosting = {
      service: deps.service.name,
      username: deps.username,
      network: wiring.network,
      clients: deps.clients,
      groups: wiring.groups,
      photoOf: (person) => wiring.photoOf(person),
      photoVersions: () => wiring.photoVersions(),
      sharedCounts: () => wiring.sharedCounts(),
      deleteHome: () => this.#delete(),
      links: LINKS,
    };
    const server = await createServer({
      store,
      config: deps.config,
      ...(encryption ? { encryption } : {}),
      version: deps.version,
      createPlacer: (model) =>
        meteredPlacer(deps.createPlacer(model), {
          tally: deps.kv,
          limit: deps.service.monthlyFacts,
          questions: deps.service.monthlyQuestions,
          service: deps.service.name,
        }),
      checkModel: deps.checkModel,
      home: hosting,
      photos: deps.photos,
      ...(deps.background ? { background: deps.background } : {}),
      log: () => {},
    });
    this.#running = server;
    return server;
  }

  /** Everything goes: the database and its key, the count, the list. Only the mark stays. */
  async #stop(): Promise<void> {
    this.#server = undefined;
    this.#running = undefined;
    await this.#deps.wipe();
  }

  async #delete(): Promise<void> {
    await this.#wiring.leaveEverything();
    await this.#stop();
    this.#deps.kv.put(DELETED, true);
  }

  /** What another home asks of this one (see wiring.ts `HomeDoor`); a home nobody has answers no. */
  readonly visitor: HomeDoor = {
    mayBeReadBy: (reader, name) => this.#visit(false, (door) => door.mayBeReadBy(reader, name)),
    answer: (asker, name, input) =>
      this.#visit(undefined, (door) => door.answer(asker, name, input)),
    photoFor: (viewer) => this.#visit(undefined, (door) => door.photoFor(viewer)),
    photoVersionFor: (viewer) => this.#visit(undefined, (door) => door.photoVersionFor(viewer)),
    sharedCountFor: (viewer) => this.#visit(undefined, (door) => door.sharedCountFor(viewer)),
    forgetGroup: (name) => this.#visit(undefined, (door) => door.forgetGroup(name)),
    removeCard: (person) => this.#visit(undefined, (door) => door.removeCard(person)),
  };

  async #visit<T>(none: T, run: (door: HomeDoor) => Promise<T>): Promise<T> {
    if (!this.#lived() || this.#deps.username === FRONT) {
      return none;
    }
    await this.#start();
    return run(this.#wiring.visitor);
  }
}

/** A sign-up for a username that was had before: never given again. */
async function taken(request: Request): Promise<Response> {
  const form = await request.formData().catch(() => undefined);
  const username = String(form?.get('username') ?? '');
  const name = String(form?.get('name') ?? '');
  return redirect(
    `/sign-up?${new URLSearchParams({ error: 'taken', ...(username ? { username } : {}), ...(name ? { name } : {}) })}`,
  );
}

const API = /^\/(mcp|v1|oauth)(\/|$)/;

/** A home whose person deleted it. */
function gone(path: string, service: Service): Response {
  if (API.test(path)) {
    return unauthorized();
  }
  if (path === '/account' || path.startsWith('/account/') || path.startsWith('/g')) {
    return redirect('/', clearSession());
  }
  return respond(deletedPage(service), 410);
}

/** A home nobody has made: answered without opening anything, so a typo makes nothing. */
async function nobody(request: Request, path: string): Promise<Response> {
  if (request.method === 'POST' && (path === '/account/sign-in' || path === '/account/forgot')) {
    const form = await request.formData().catch(() => undefined);
    const username = String(form?.get('username') ?? '');
    const next = String(form?.get('next') ?? '');
    const page = path === '/account/sign-in' ? '/sign-in' : '/forgot';
    return redirect(
      `${page}?${new URLSearchParams({ ...(next && page === '/sign-in' ? { next } : {}), error: 'wrong', ...(username ? { username } : {}) })}`,
    );
  }
  if (API.test(path)) {
    return unauthorized();
  }
  return redirect('/sign-in', clearSession());
}

function unauthorized(): Response {
  return Response.json(
    { error: 'invalid_token', error_description: 'This key or sign-in no longer works.' },
    { status: 401 },
  );
}

function clearSession(): Record<string, string> {
  return {
    'set-cookie': '__Host-clonaar-session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0',
  };
}

function redirect(location: string, headers: Record<string, string> = {}): Response {
  const response = new Response(null, {
    status: 303,
    headers: { location, 'cache-control': 'no-store', ...headers },
  });
  if (headers['set-cookie']) {
    response.headers.append(
      'set-cookie',
      'clonaar-session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0',
    );
  }
  return response;
}
