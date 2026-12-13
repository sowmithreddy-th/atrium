import { randomBytes } from 'node:crypto';
import { challengeOf, type Placer, type RegisteredClient, routeOf } from '@atrium-ai/core';
import { checkModel, loadConfig } from '@atrium-ai/server';
import { SqliteStore } from '@atrium-ai/store-sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { GroupBook, type GroupStorage } from './group-book.js';
import { FRONT, HomePlace } from './home-place.js';
import type { Service } from './pages.js';
import { route } from './router.js';
import type { GroupDoor } from './wiring.js';

/**
 * The whole hosted service in memory, as the Worker runs it: the router, a home per person with
 * its own database, and the groups, each with its own storage. Only the Durable Objects' wrapping
 * (objects.ts) and the model are left out.
 */

const DOMAIN = 'atrium.example';
const SITE = `https://${DOMAIN}`;

const service: Service = { name: 'Atrium Cloud', domain: DOMAIN, monthlyFacts: 200 };

/** Shares everything but statements with "secret" in them; finds by words. */
const placer: Placer = {
  async placeMany(statements) {
    return statements.map((text) =>
      text.includes('secret')
        ? { placement: 'private' as const, reasons: [{ kind: 'kept_private' as const }] }
        : { placement: 'shared' as const, reasons: [] },
    );
  },
};

function kv(): GroupStorage & { values: Map<string, unknown> } {
  const values = new Map<string, unknown>();
  return {
    values,
    get: (key) => structuredClone(values.get(key)),
    put: (key, value) => void values.set(key, structuredClone(value)),
    delete: (key) => void values.delete(key),
  };
}

const stores: SqliteStore[] = [];
afterEach(() => {
  for (const store of stores.splice(0)) store.close();
});

function world() {
  const config = loadConfig({
    ATRIUM_SERVER_NAME: DOMAIN,
    ATRIUM_PUBLIC_URL: SITE,
    ATRIUM_MODEL_PROVIDER: 'openai',
    ATRIUM_MODEL: 'gpt-5.4-mini',
    OPENAI_API_KEY: 'sk-not-a-real-key',
    ATRIUM_UPDATE_CHECK: 'off',
  });
  const groups = new Map<string, GroupBook>();
  /** Groups that cannot be reached just now. */
  const down = new Set<string>();
  const homes = new Map<string, HomePlace>();
  /** Homes whose database was opened: a typo must open nothing. */
  const opened: string[] = [];
  const clients = new Map<string, RegisteredClient>();

  const book = (name: string) => {
    let found = groups.get(name);
    if (!found) {
      found = new GroupBook(kv());
      groups.set(name, found);
    }
    return found;
  };
  const groupDoor = (name: string): GroupDoor => {
    const it = book(name);
    const reach = async <T>(run: () => T | Promise<T>): Promise<T> => {
      if (down.has(name)) throw new Error('The group could not be reached.');
      return structuredClone(await run());
    };
    return {
      create: (n, title, founder) => reach(() => it.create(n, title, founder)),
      view: (u, name) => reach(() => it.view(u, name)),
      summary: (u, name) => reach(() => it.summary(u, name)),
      people: (u) => reach(() => it.people(u)),
      sharesWith: (r, s) => reach(() => it.sharesWith(r, s)),
      together: (a, b) => reach(() => it.together(a, b)),
      invite: (by) => reach(() => it.invite(by)),
      newLink: (by) => reach(() => it.newLink(by)),
      letBack: (by, u) => reach(() => it.letBack(by, u)),
      invitation: (secret, u) => reach(() => it.invitation(secret, u)),
      join: (secret, person, shares) => reach(() => it.join(secret, person, shares)),
      share: (u, on) => reach(() => it.share(u, on)),
      leave: (u) => reach(() => it.leave(u)),
      remove: (by, u) => reach(() => it.remove(by, u)),
      makeAdmin: (by, u) => reach(() => it.makeAdmin(by, u)),
      dismissAdmin: (by, u) => reach(() => it.dismissAdmin(by, u)),
      rename: (by, title) => reach(() => it.rename(by, title)),
      end: (by) => reach(() => it.end(by)),
    };
  };

  const place = (username: string): HomePlace => {
    let found = homes.get(username);
    if (found) return found;
    const storage = kv();
    let store: SqliteStore | undefined;
    found = new HomePlace({
      username,
      service,
      kv: storage,
      config,
      version: '0.0.0-test',
      async open() {
        opened.push(username);
        store ??= await SqliteStore.open(':memory:');
        stores.push(store);
        return { store };
      },
      async wipe() {
        store?.close();
        store = undefined;
        storage.values.clear();
      },
      createPlacer: () => placer,
      checkModel: (model) => checkModel(model, { timeoutMs: 1 }).catch(() => ({ model })),
      group: groupDoor,
      home: (other) => place(other).visitor,
      clients: {
        add: async (client) => void clients.set(client.id, client),
        get: async (id) => clients.get(id),
      },
      photos: false,
      alone: (work) => work(),
    });
    homes.set(username, found);
    return found;
  };

  const fetch = (request: Request) =>
    route(request, {
      service,
      home: (username) => place(username),
      front: place(FRONT),
      allow: async () => true,
      human: async () => true,
      async invitation(group, secret) {
        const found = await book(group).invitation(secret, '');
        return found && !found.member ? { title: found.title, people: found.people } : undefined;
      },
    });

  return { fetch, groups, down, opened };
}

type World = ReturnType<typeof world>;

/** The key a browser derives from a password, for this username. */
function keyFor(username: string, password = 'tomatoes grow in june'): string {
  // Deterministic per username and password, as the browser's derivation is.
  const seed = Buffer.from(`${username}:${password}`).toString('base64url').padEnd(43, 'x');
  return `pk1:${seed.slice(0, 43)}:${username}@${DOMAIN}`;
}

/** A browser on the service's one address, with its own cookies. */
function browser(w: World) {
  let cookie = '';
  const go = async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('cookie', cookie);
    headers.set('sec-fetch-site', 'same-origin');
    const response = await w.fetch(new Request(`${SITE}${path}`, { ...init, headers }));
    for (const set of response.headers.getSetCookie()) {
      const [pair = ''] = set.split(';');
      const [name] = pair.split('=');
      if (name === '__Host-atrium-session') {
        cookie = /Max-Age=0/i.test(set) ? '' : pair;
      }
    }
    return response;
  };
  const post = (path: string, fields: Record<string, string>) =>
    go(path, { method: 'POST', body: new URLSearchParams(fields) });
  const token = async (path: string) => {
    const html = await (await go(path)).text();
    const found = /name="form" value="([^"]+)"/.exec(html)?.[1];
    if (!found) throw new Error(`No form on ${path}`);
    return found;
  };
  return { go, post, token, cookie: () => cookie };
}

type Browser = ReturnType<typeof browser>;

async function signUp(w: World, username: string, name: string, next?: string): Promise<Browser> {
  const b = browser(w);
  const password = keyFor(username);
  const made = await b.post('/account/create', {
    username,
    name,
    password,
    confirm: password,
    ...(next ? { next } : {}),
  });
  expect(made.status).toBe(303);
  expect(made.headers.get('location')).toBe(next ?? '/account');
  return b;
}

async function remember(b: Browser, ...statements: string[]) {
  const form = await b.token('/account');
  await b.post('/account/memories', { form, statements: statements.join('\n') });
}

/** Starts a group, as its administrator, and returns a way to invite people into it. */
async function startGroup(b: Browser, name: string, title: string) {
  const form = await b.token('/groups');
  const made = await b.post('/groups', { form, name, title });
  expect(made.headers.get('location')).toBe(`/g/${name}?done=started`);
  return async () => {
    const page = await b.go(`/g/${name}`);
    const link =
      /value="https:\/\/atrium\.example(\/g\/[a-z0-9-]+\/join\?invite=atg_[A-Za-z0-9_-]+)"/.exec(
        await page.text(),
      )?.[1];
    if (!link) throw new Error('No invitation link');
    return link;
  };
}

async function join(b: Browser, link: string, share = true) {
  const form = await b.token(link);
  const name = /^\/g\/([a-z0-9-]+)\//.exec(link)?.[1];
  const invite = new URL(`${SITE}${link}`).searchParams.get('invite') ?? '';
  const joined = await b.post(`/g/${name}/join`, {
    form,
    invite,
    ...(share ? { share: 'on' } : {}),
  });
  expect(joined.headers.get('location')).toBe(`/g/${name}?done=joined`);
}

/** An access key for the API, made on the person's page. */
async function accessKey(b: Browser): Promise<string> {
  const page = await b.post('/account/keys', { form: await b.token('/account') });
  const key = /\b(at[a-z]_[A-Za-z0-9_-]{20,}~[a-z0-9._]+)/.exec(await page.text())?.[1];
  if (!key) throw new Error('No key');
  return key;
}

/** What `about` shares with whoever holds `key`, as sorted texts, or the refusal's status. */
async function ask(w: World, key: string, about: string): Promise<string[] | number> {
  const response = await w.fetch(
    new Request(`${SITE}/v1/ask`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ about, question: '' }),
    }),
  );
  if (response.status !== 200) return response.status;
  const body = (await response.json()) as { memories: { text: string }[] };
  return body.memories.map((memory) => memory.text).sort();
}

/** Priya and Ravi, in one group, each sharing; Priya has one private memory. */
async function family(w: World) {
  const priya = await signUp(w, 'priya', 'Priya');
  await remember(priya, 'Loves mango ice cream', 'Has a secret plan');
  const invite = await startGroup(priya, 'sharmas', 'The Sharmas');
  const ravi = await signUp(w, 'ravi', 'Ravi');
  await remember(ravi, 'Plays the tabla');
  await join(ravi, await invite());
  return { priya, ravi, invite, priyaKey: await accessKey(priya), raviKey: await accessKey(ravi) };
}

describe('the hosted service', () => {
  it('gives each person their own home, named in every secret it gives out', async () => {
    const w = world();
    const priya = await signUp(w, 'priya', 'Priya');
    expect(routeOf(decodeURIComponent(priya.cookie().split('=')[1] ?? ''))).toBe('priya');
    expect((await priya.go('/account')).status).toBe(200);
    expect(routeOf(await accessKey(priya))).toBe('priya');
    expect((await priya.go('/')).headers.get('location')).toBe('/account');

    const again = await browser(w).post('/account/create', {
      username: 'priya',
      name: 'Someone',
      password: keyFor('priya', 'another one here'),
      confirm: keyFor('priya', 'another one here'),
    });
    expect(again.headers.get('location')).toBe('/sign-up?error=taken&username=priya&name=Someone');
  });

  it('signs in at the home of the username typed, and opens nothing for a stranger', async () => {
    const w = world();
    await signUp(w, 'priya', 'Priya');
    const b = browser(w);
    const wrong = await b.post('/account/sign-in', {
      username: 'priya',
      password: keyFor('priya', 'not the password'),
    });
    expect(wrong.headers.get('location')).toBe('/sign-in?error=wrong&username=priya');
    const right = await b.post('/account/sign-in', {
      username: 'priya',
      password: keyFor('priya'),
    });
    expect(right.headers.get('location')).toBe('/account');
    expect((await b.go('/account')).status).toBe(200);

    const before = w.opened.length;
    const nobody = await browser(w).post('/account/sign-in', {
      username: 'nobody',
      password: keyFor('nobody'),
    });
    expect(nobody.headers.get('location')).toBe('/sign-in?error=wrong&username=nobody');
    expect(w.opened.slice(before)).not.toContain('nobody');
  });

  it('signs out for good: the page asks to sign in again, and the old cookie opens nothing', async () => {
    const w = world();
    const priya = await signUp(w, 'priya', 'Priya');
    const old = priya.cookie();
    expect(old).not.toBe('');
    const out = await priya.post('/account/sign-out', { form: await priya.token('/account') });
    expect(out.headers.get('location')).toBe('/');
    expect(priya.cookie()).toBe('');
    const after = await priya.go('/account');
    expect(after.status).toBe(303);
    expect(after.headers.get('location')).toMatch(/^\/sign-in/);
    const stale = await w.fetch(
      new Request(`${SITE}/account`, { headers: { cookie: old, 'sec-fetch-site': 'same-origin' } }),
    );
    expect(stale.status).toBe(303);
    // Coming back with it: from the front page to signing in, and no further.
    let path = '/';
    for (let hop = 0; hop < 3 && !path.startsWith('/sign-in'); hop++) {
      const r = await w.fetch(
        new Request(`${SITE}${path}`, {
          headers: { cookie: old, 'sec-fetch-site': 'same-origin' },
        }),
      );
      path = r.headers.get('location') ?? 'stopped';
    }
    expect(path).toMatch(/^\/sign-in/);
    const signIn = await w.fetch(new Request(`${SITE}${path}`, { headers: { cookie: old } }));
    expect(signIn.status).toBe(200);
  });

  it('checks the sign-up form before any home is touched', async () => {
    const w = world();
    const b = browser(w);
    const mismatch = await b.post('/account/create', {
      username: 'priya',
      name: 'Priya',
      password: keyFor('priya'),
      confirm: keyFor('priya', 'something else'),
    });
    expect(mismatch.headers.get('location')).toBe(
      '/sign-up?error=mismatch&username=priya&name=Priya',
    );
    const badName = await b.post('/account/create', {
      username: 'Pri ya!',
      name: 'Priya',
      password: 'x',
      confirm: 'x',
    });
    expect(badName.headers.get('location')).toContain('error=username');
    expect(w.opened).toEqual([]);
  });

  it('answers only while two people share a group, and never with private memories', async () => {
    const w = world();
    const { raviKey, priyaKey } = await family(w);
    expect(await ask(w, raviKey, 'priya')).toEqual(['Loves mango ice cream']);
    expect(await ask(w, priyaKey, 'ravi')).toEqual(['Plays the tabla']);
    expect(await ask(w, raviKey, 'meera')).toBeTypeOf('number');
  });

  it('stops sharing with a group at the switch, and starts again', async () => {
    const w = world();
    const { priya, raviKey } = await family(w);
    const form = await priya.token('/g/sharmas');
    await priya.post('/g/sharmas/sharing', { form, on: 'off' });
    expect(await ask(w, raviKey, 'priya')).toBeTypeOf('number');
    await priya.post('/g/sharmas/sharing', { form, on: 'on' });
    expect(await ask(w, raviKey, 'priya')).toEqual(['Loves mango ice cream']);
  });

  it('stops sharing with one person in every group they share, silently, until shared again', async () => {
    const w = world();
    const { priya, ravi, raviKey, priyaKey } = await family(w);
    // A second group with Ravi in it, and Meera, who is in only that one.
    const friends = await startGroup(priya, 'friends', 'Friends');
    await join(ravi, await friends());
    const meera = await signUp(w, 'meera', 'Meera');
    await join(meera, await friends());
    const meeraKey = await accessKey(meera);

    // Beside each name, how much they share with you, counted in their own home.
    const before = await (await ravi.go('/g/friends')).text();
    expect(before).toMatch(/Priya[\s\S]*?1 thing shared with you/);
    expect(before).toMatch(/You share 1 thing with this group/);

    // From Ravi's row in one group: he reads nothing of Priya's through either group.
    const stop = await priya.post('/g/friends/withhold', {
      form: await priya.token('/g/friends'),
      person: 'ravi',
    });
    expect(stop.headers.get('location')).toBe('/g/friends?done=withheld#people');
    expect(await ask(w, raviKey, 'priya')).toBeTypeOf('number');
    // Everyone else still does, and Priya still reads Ravi: it is one way.
    expect(await ask(w, meeraKey, 'priya')).toEqual(['Loves mango ice cream']);
    expect(await ask(w, priyaKey, 'ravi')).toEqual(['Plays the tabla']);

    // Her row is faint for him, saying only that she does not share now, never why.
    const after = await (await ravi.go('/g/friends')).text();
    expect(after).toMatch(/class="keep-row quiet"[\s\S]*?Priya[\s\S]*?Doesn’t share with you now/);
    expect(await (await meera.go('/g/friends')).text()).toMatch(
      /Priya[\s\S]*?1 thing shared with you/,
    );
    // His page says only what is true, as when she stops sharing with a whole group.
    expect(await (await ravi.go('/account')).text()).toMatch(
      /Priya[\s\S]*?they do not share with you now/,
    );
    // Ravi is not told: nothing on his pages names it.
    for (const path of ['/g/sharmas', '/g/friends', '/account']) {
      const page = await (await ravi.go(path)).text();
      expect(page).not.toContain('don’t share with them');
      expect(page).not.toContain('Share with Priya again');
    }
    // Priya sees it on his row in both groups and on her page, with the way back.
    for (const path of ['/g/sharmas', '/g/friends']) {
      const page = await (await priya.go(path)).text();
      expect(page).toContain('You don’t share with them');
      expect(page).toContain('Share with Ravi again');
    }
    expect(await (await priya.go('/account')).text()).toContain('Share with Ravi again');

    // Leaving a group and coming back does not undo it; nor does a new group.
    await ravi.post('/g/sharmas/leave', { form: await ravi.token('/g/sharmas') });
    const family2 = await startGroup(priya, 'family-two', 'Family two');
    await join(ravi, await family2());
    expect(await ask(w, raviKey, 'priya')).toBeTypeOf('number');

    // Shared again from her own page: he reads her as before.
    await priya.post('/account/people/ravi@atrium.example/share-again', {
      form: await priya.token('/account'),
    });
    expect(await ask(w, raviKey, 'priya')).toEqual(['Loves mango ice cream']);
  });

  it('keeps a memory meant for one group from another', async () => {
    const w = world();
    const { priya, raviKey } = await family(w);
    await remember(priya, 'Is planning a surprise for Ravi');
    const friends = await startGroup(priya, 'friends', 'Friends');
    const meera = await signUp(w, 'meera', 'Meera');
    await join(meera, await friends());
    const meeraKey = await accessKey(meera);

    const page = await (await priya.go('/account')).text();
    const id =
      /\/account\/memories\/([^/"]+)\/audience"[\s\S]*?Is planning a surprise|Is planning a surprise[\s\S]*?\/account\/memories\/([^/"]+)\/audience/.exec(
        page,
      );
    const memory = id?.[1] ?? id?.[2];
    if (!memory) throw new Error('No audience form');
    const saved = await priya.post(`/account/memories/${memory}/audience`, {
      form: await priya.token('/account'),
      audience: 'some',
      'group:friends': '1',
    });
    expect(saved.headers.get('location')).toContain('done=audience-saved');

    expect(await ask(w, raviKey, 'priya')).toEqual(['Loves mango ice cream']);
    expect(await ask(w, meeraKey, 'priya')).toEqual([
      'Is planning a surprise for Ravi',
      'Loves mango ice cream',
    ]);
    // Meera and Ravi share no group: neither can ask about the other.
    expect(await ask(w, meeraKey, 'ravi')).toBeTypeOf('number');
  });

  it('leaving a group ends the sharing both ways, and deletes nothing', async () => {
    const w = world();
    const { ravi, raviKey, priyaKey } = await family(w);
    const left = await ravi.post('/g/sharmas/leave', { form: await ravi.token('/g/sharmas') });
    expect(left.headers.get('location')).toBe('/groups?done=left');
    expect(await ask(w, raviKey, 'priya')).toBeTypeOf('number');
    expect(await ask(w, priyaKey, 'ravi')).toBeTypeOf('number');
    const own = await (await ravi.go('/account')).text();
    expect(own).toContain('Plays the tabla');
    expect((await ravi.go('/g/sharmas')).status).toBe(404);
  });

  it('an administrator removing someone ends their access, and they keep their memories', async () => {
    const w = world();
    const { priya, ravi, raviKey, invite } = await family(w);
    const removed = await priya.post('/g/sharmas/remove', {
      form: await priya.token('/g/sharmas'),
      person: 'ravi',
    });
    expect(removed.headers.get('location')).toBe('/g/sharmas?done=removed');
    expect(await ask(w, raviKey, 'priya')).toBeTypeOf('number');
    expect(await (await ravi.go('/groups')).text()).not.toContain('<strong>The Sharmas</strong>');
    expect(await (await ravi.go('/account')).text()).toContain('Plays the tabla');
    // The link everyone shares does not undo it.
    const link = await invite();
    expect((await ravi.go(link)).status).toBe(403);
    const secret = new URL(`${SITE}${link}`).searchParams.get('invite') ?? '';
    const back = await ravi.post('/g/sharmas/join', {
      form: await ravi.token('/groups'),
      invite: secret,
      share: 'on',
    });
    expect(back.status).toBe(403);
    expect(await ask(w, raviKey, 'priya')).toBeTypeOf('number');
    // Until an administrator lets them back in.
    expect(await (await priya.go('/g/sharmas')).text()).toContain('Let back in');
    await priya.post('/g/sharmas/let-back', {
      form: await priya.token('/g/sharmas'),
      person: 'ravi',
    });
    await join(ravi, link);
    expect(await ask(w, raviKey, 'priya')).toEqual(['Loves mango ice cream']);
  });

  it('shows an outsider nothing of a group, and lets them change nothing in it', async () => {
    const w = world();
    const { priya } = await family(w);
    const meera = await signUp(w, 'meera', 'Meera');
    const page = await meera.go('/g/sharmas');
    expect(page.status).toBe(404);
    const html = await page.text();
    expect(html).not.toContain('Priya');
    expect(html).not.toContain('Ravi');
    const form = await meera.token('/groups');
    const invited = await meera.post('/g/sharmas/invite', { form });
    expect(await invited.text()).not.toMatch(/atg_[A-Za-z0-9_-]{10,}/);
    for (const [path, fields] of [
      ['/g/sharmas/remove', { person: 'ravi' }],
      ['/g/sharmas/admins', { person: 'meera' }],
      ['/g/sharmas/rename', { title: 'Taken over' }],
      ['/g/sharmas/end', {}],
      ['/g/sharmas/sharing', { on: 'on' }],
    ] as const) {
      const done = await meera.post(path, { form, ...fields });
      expect(done.headers.get('location')).toContain('error=');
    }
    const still = await (await priya.go('/g/sharmas')).text();
    expect(still).toContain('The Sharmas');
    expect(still).toContain('Ravi');
  });

  it('opens nothing with a secret moved to another home', async () => {
    const w = world();
    const { priyaKey } = await family(w);
    const [secret] = priyaKey.split('~');
    expect(await ask(w, `${secret}~ravi`, 'priya')).toBe(401);
    const before = w.opened.length;
    expect(await ask(w, `${secret}~nobody`, 'priya')).toBe(401);
    expect(w.opened.slice(before)).not.toContain('nobody');
  });

  it('lets an invitation into one group open no other', async () => {
    const w = world();
    const { priya, invite } = await family(w);
    await startGroup(priya, 'cousins', 'Cousins');
    const link = await invite();
    const meera = await signUp(w, 'meera', 'Meera');
    const secret = new URL(`${SITE}${link}`).searchParams.get('invite') ?? '';
    const wrong = await meera.post('/g/cousins/join', {
      form: await meera.token('/groups'),
      invite: secret,
      share: 'on',
    });
    expect(wrong.headers.get('location')).not.toBe('/g/cousins?done=joined');
    expect((await priya.go('/g/cousins')).status).toBe(200);
    expect(await (await priya.go('/g/cousins')).text()).not.toContain('Meera');
    // The link still works where it belongs.
    await join(meera, link);
  });

  it('shows nothing when a group cannot be reached', async () => {
    const w = world();
    const { raviKey } = await family(w);
    w.down.add('sharmas');
    expect(await ask(w, raviKey, 'priya')).toBeTypeOf('number');
    w.down.delete('sharmas');
    expect(await ask(w, raviKey, 'priya')).toEqual(['Loves mango ice cream']);
  });

  it('a block ends access both ways, whatever the groups say', async () => {
    const w = world();
    const { priya, raviKey, priyaKey } = await family(w);
    const blocked = await priya.post('/account/blocks', {
      form: await priya.token('/account'),
      person: 'ravi',
    });
    expect(blocked.headers.get('location')).toContain('done=blocked');
    expect(await ask(w, raviKey, 'priya')).toBeTypeOf('number');
    expect(await ask(w, priyaKey, 'ravi')).toBeTypeOf('number');
  });

  it('hands the group on when its last administrator leaves, and ends it with its last person', async () => {
    const w = world();
    const { priya, ravi, invite } = await family(w);
    const meera = await signUp(w, 'meera', 'Meera');
    await join(meera, await invite());
    await priya.post('/g/sharmas/leave', { form: await priya.token('/g/sharmas') });
    expect(await (await ravi.go('/g/sharmas')).text()).toContain('Make a new link');
    await ravi.post('/g/sharmas/leave', { form: await ravi.token('/g/sharmas') });
    await meera.post('/g/sharmas/leave', { form: await meera.token('/g/sharmas') });
    // Ended, and its name is never given to another group.
    const again = await priya.post('/groups', {
      form: await priya.token('/groups'),
      name: 'sharmas',
      title: 'Others',
    });
    expect(await again.text()).toContain('That address is taken');
  });

  it('deletes an account for good: off every group, its secrets dead, its name never reused', async () => {
    const w = world();
    const { priya, raviKey, priyaKey } = await family(w);
    const form = await priya.token('/account');
    const cookie = priya.cookie();
    const deleted = await priya.post('/account/delete', { form, password: keyFor('priya') });
    expect(deleted.headers.get('location')).toBe('/?done=deleted');

    expect(await ask(w, raviKey, 'priya')).toBeTypeOf('number');
    expect(
      w.groups
        .get('sharmas')
        ?.people('ravi')
        ?.map((person) => person.username),
    ).toEqual(['ravi']);
    const old = await w.fetch(
      new Request(`${SITE}/v1/me`, { headers: { authorization: `Bearer ${priyaKey}` } }),
    );
    expect(old.status).toBe(401);
    const stale = await w.fetch(new Request(`${SITE}/account`, { headers: { cookie } }));
    expect(stale.headers.get('location')).toBe('/');
    const reuse = await browser(w).post('/account/create', {
      username: 'priya',
      name: 'Priya',
      password: keyFor('priya'),
      confirm: keyFor('priya'),
    });
    expect(reuse.headers.get('location')).toContain('error=taken');
  });

  it('brings someone new from an invitation through sign-up and back to it', async () => {
    const w = world();
    const priya = await signUp(w, 'priya', 'Priya');
    const invite = await startGroup(priya, 'sharmas', 'The Sharmas');
    const link = await invite();
    const out = await browser(w).go(link);
    expect(out.headers.get('location')).toBe(`/sign-up?${new URLSearchParams({ next: link })}`);
    const signUpPage = await (await browser(w).go(out.headers.get('location') ?? '')).text();
    expect(signUpPage).toContain('<h1>Join The Sharmas</h1>');
    expect(signUpPage).toContain('Priya is in it.');
    const signIn = await (
      await browser(w).go(`/sign-in?${new URLSearchParams({ next: link })}`)
    ).text();
    expect(signIn).toContain('Sign in, then you can join.');
    const ravi = await signUp(w, 'ravi', 'Ravi', link);
    const page = await (await ravi.go(link)).text();
    expect(page).toContain('1 person is in it: Priya.');
  });

  it('connects an assistant with one address for everyone, routed to its person’s home', async () => {
    const w = world();
    const priya = await signUp(w, 'priya', 'Priya');
    const redirect = 'https://claude.ai/api/mcp/auth_callback';
    const registered = await w.fetch(
      new Request(`${SITE}/oauth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ redirect_uris: [redirect], client_name: 'Claude' }),
      }),
    );
    expect(registered.status).toBe(201);
    const { client_id: clientId } = (await registered.json()) as { client_id: string };
    const verifier = randomBytes(32).toString('base64url');
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirect,
      code_challenge: challengeOf(verifier),
      code_challenge_method: 'S256',
      resource: `${SITE}/mcp`,
    });

    const signedOut = await browser(w).go(`/oauth/authorize?${query}`);
    expect(signedOut.headers.get('location')).toBe(
      `/sign-in?${new URLSearchParams({ next: `/oauth/authorize?${query}` })}`,
    );
    const consent = await (await priya.go(`/oauth/authorize?${query}`)).text();
    const request = /name="request" value="([^"]+)"/.exec(consent)?.[1] ?? '';
    const form = /name="form" value="([^"]+)"/.exec(consent)?.[1];
    const allowed = await priya.post('/oauth/authorize', {
      request,
      decision: 'allow',
      ...(form ? { form } : {}),
    });
    const code = new URL(allowed.headers.get('location') ?? '').searchParams.get('code') ?? '';
    const tokens = await w.fetch(
      new Request(`${SITE}/oauth/token`, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          client_id: clientId,
          redirect_uri: redirect,
          code_verifier: verifier,
          resource: `${SITE}/mcp`,
        }),
      }),
    );
    expect(tokens.status).toBe(200);
    const { access_token: access } = (await tokens.json()) as { access_token: string };
    expect(routeOf(access)).toBe('priya');

    const unauthenticated = await w.fetch(new Request(`${SITE}/mcp`, { method: 'POST' }));
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers.get('www-authenticate')).toContain('resource_metadata');
    const tools = await w.fetch(
      new Request(`${SITE}/mcp`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${access}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      }),
    );
    expect(tools.status).toBe(200);
    expect(await tools.text()).toContain('save_memories');
  });
});

describe('a group’s own rules', () => {
  it('has one link for everyone, for 7 days, until an administrator replaces it', async () => {
    let now = new Date('2026-12-11T10:00:00Z');
    const g = new GroupBook(kv(), () => now);
    g.create('sharmas', 'The Sharmas', { username: 'priya', name: 'Priya' });
    expect(g.invite('ravi')).toBe('gone');
    const link = g.invite('priya');
    if (typeof link === 'string') throw new Error(link);
    expect(link.expiresAt).toBe('2026-12-18T10:00:00.000Z');
    const [first, second] = await Promise.all([
      g.join(link.secret, { username: 'ravi', name: 'Ravi' }, true),
      g.join(link.secret, { username: 'meera', name: 'Meera' }, true),
    ]);
    expect([first, second]).toEqual([undefined, undefined]);
    expect(g.view('priya')?.members).toBe(3);
    // Anyone in it sees the same link; only an administrator makes a new one, ending the old.
    expect(g.invite('ravi')).toEqual(link);
    expect(g.newLink('ravi')).toBe('admin');
    const fresh = g.newLink('priya');
    if (typeof fresh === 'string') throw new Error(fresh);
    expect(await g.join(link.secret, { username: 'kiran', name: 'Kiran' }, true)).toBe('gone');
    now = new Date('2026-12-18T10:00:01Z');
    expect(await g.join(fresh.secret, { username: 'kiran', name: 'Kiran' }, true)).toBe('gone');
    // A link that ran out is followed by a new one the next time someone in it looks.
    const next = g.invite('ravi');
    if (typeof next === 'string') throw new Error(next);
    expect(next.secret).not.toBe(fresh.secret);
    expect(await g.join(next.secret, { username: 'kiran', name: 'Kiran' }, true)).toBeUndefined();
  });

  it('keeps its owner: no administrator removes or dismisses them, only they end it', async () => {
    const g = new GroupBook(kv());
    g.create('sharmas', 'The Sharmas', { username: 'priya', name: 'Priya' });
    const link = g.invite('priya');
    if (typeof link === 'string') throw new Error(link);
    for (const [username, name] of [
      ['ravi', 'Ravi'],
      ['meera', 'Meera'],
      ['kiran', 'Kiran'],
    ]) {
      await g.join(link.secret, { username: username ?? '', name: name ?? '' }, true);
    }
    expect(g.makeAdmin('priya', 'meera')).toBeUndefined();
    expect(g.view('meera')?.people.map((p) => [p.username, p.admin, p.owner])).toEqual([
      ['priya', true, true],
      ['ravi', false, false],
      ['meera', true, false],
      ['kiran', false, false],
    ]);
    // An administrator cannot take the group from its owner, nor end it.
    expect(g.dismissAdmin('meera', 'priya')).toBe('owner');
    expect(g.remove('meera', 'priya')).toBe('owner');
    expect(g.end('meera')).toBe('owner');
    expect(g.end('ravi')).toBe('admin');
    expect(g.view('priya')?.members).toBe(4);
    // But still runs the rest of it.
    expect(g.remove('meera', 'kiran')).toBeUndefined();
    // The owner leaving hands it to the administrator in longest, not to whoever is in longest.
    expect(g.leave('priya')).toBeUndefined();
    expect(g.view('meera')).toMatchObject({ owner: true, admin: true });
    expect(g.dismissAdmin('meera', 'ravi')).toBeUndefined();
    // With no administrator left to take it, whoever is in longest becomes owner and administrator.
    expect(g.leave('meera')).toBeUndefined();
    expect(g.view('ravi')).toMatchObject({ owner: true, admin: true });
    expect(g.end('ravi')).toEqual({ people: ['ravi'] });
  });

  it('never tells one member whether another shares', () => {
    const g = new GroupBook(kv());
    g.create('sharmas', 'The Sharmas', { username: 'priya', name: 'Priya' });
    expect(JSON.stringify(g.view('priya'))).not.toContain('shares":false');
    g.share('priya', false);
    expect(g.view('priya')?.shares).toBe(false);
    expect(g.view('priya')?.people[0]).not.toHaveProperty('shares');
    expect(g.sharesWith('ravi', 'priya')).toBe(false);
  });
});
