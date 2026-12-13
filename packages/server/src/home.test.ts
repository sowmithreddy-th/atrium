import { randomBytes } from 'node:crypto';
import {
  challengeOf,
  type Member,
  type Network,
  type PersonId,
  type Placer,
  type RegisteredClient,
  routeOf,
} from '@atrium-ai/core';
import { SqliteStore } from '@atrium-ai/store-sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_CLIENT_POLICY } from './app.js';
import type { HomeGroups, HomeHosting, HomeLinks } from './home.js';
import { createServer } from './server.js';

const DOMAIN = 'atrium.example';
const BASE = `https://${DOMAIN}`;

const placer: Placer = {
  async placeMany(statements) {
    return statements.map(() => ({ placement: 'shared', reasons: [] }));
  },
};

/** The password a browser derives for this username: a password key for its address. */
function keyFor(username: string): string {
  return `pk1:${randomBytes(32).toString('base64url')}:${username}@${DOMAIN}`;
}

const links: HomeLinks = {
  front: '/',
  signIn: (next, problem) =>
    `/sign-in?${new URLSearchParams({ next, ...(problem ?? {}) }).toString()}`,
  signUpFor: (next) => `/sign-up?${new URLSearchParams({ next }).toString()}`,
  signUp: (problem) => `/sign-up?${new URLSearchParams(problem).toString()}`,
  forgot: (problem) => `/forgot?${new URLSearchParams(problem).toString()}`,
  groups: '/groups',
  group: (name) => `/g/${name}`,
};

const stores: SqliteStore[] = [];
afterEach(() => {
  for (const store of stores.splice(0)) store.close();
});

/** A home alone: its groups are a fixed list, and nobody else is in them. */
async function home(username: string, options: { groups?: string[] } = {}) {
  const store = await SqliteStore.open(':memory:');
  stores.push(store);
  const deleted: string[] = [];
  const clients = new Map<string, RegisteredClient>();
  const groups = fakeGroups(username, options.groups ?? []);
  const network: Network = {
    people: async () => [] as Member[],
    sharedGroups: async () => [],
    mayRead: async () => false,
    ask: async () => undefined,
  };
  const hosting: HomeHosting = {
    service: 'Atrium Cloud',
    username,
    network,
    clients: {
      add: async (client) => void clients.set(client.id, client),
      get: async (id) => clients.get(id),
    },
    groups,
    photoOf: async () => undefined,
    photoVersions: async () => new Map(),
    deleteHome: async () => void deleted.push(username),
    links,
  };
  const server = await createServer({
    store,
    config: {
      environment: {
        serverName: DOMAIN,
        publicUrl: BASE,
        model: { provider: 'openai', id: 'gpt-5.4-mini', apiKey: 'sk-test' },
      },
      clientPolicy: DEFAULT_CLIENT_POLICY,
      adminToken: undefined,
    },
    version: '0.0.0-test',
    createPlacer: () => placer,
    checkModel: async (model) => ({ model }),
    home: hosting,
    log: () => {},
  });
  return { server, store, deleted, clients, groups };
}

/**
 * The service's groups, for one home: kept here in memory, with one other person in each, so the
 * pages can be driven. The real ones are in packages/cloudflare.
 */
function fakeGroups(
  username: string,
  names: string[],
): HomeGroups & { state: Map<string, FakeGroup> } {
  const state = new Map<string, FakeGroup>(
    names.map((name) => [
      name,
      {
        title: name.toUpperCase(),
        createdAt: new Date('2026-12-01'),
        people: new Map([
          ['ravi', { name: 'Ravi', admin: true, shares: true, joinedAt: new Date('2026-12-01') }],
          [
            username,
            { name: 'Priya', admin: false, shares: true, joinedAt: new Date('2026-12-02') },
          ],
        ]),
        invites: new Set<string>(),
      },
    ]),
  );
  const mine = (name: string) => {
    const group = state.get(name);
    const me = group?.people.get(username);
    return group && me ? { group, me } : undefined;
  };
  const summary = (name: string, group: FakeGroup) => ({
    name,
    title: group.title,
    members: group.people.size,
    shares: group.people.get(username)?.shares ?? false,
    admin: group.people.get(username)?.admin ?? false,
  });
  const asAdmin = (name: string) => {
    const found = mine(name);
    if (!found) return 'gone' as const;
    return found.me.admin ? found : ('admin' as const);
  };
  return {
    state,
    list: async () =>
      [...state].filter(([name]) => mine(name)).map(([name, group]) => summary(name, group)),
    view: async (name) => {
      const found = mine(name);
      if (!found) return undefined;
      return {
        ...summary(name, found.group),
        createdAt: found.group.createdAt,
        people: [...found.group.people].map(([who, person]) => ({
          username: who,
          name: person.name,
          admin: person.admin,
          joinedAt: person.joinedAt,
        })),
      };
    },
    start: async (name, title) => {
      if (state.has(name)) return 'taken';
      state.set(name, {
        title,
        createdAt: new Date(),
        people: new Map([
          [username, { name: 'Priya', admin: true, shares: true, joinedAt: new Date() }],
        ]),
        invites: new Set(),
      });
      return undefined;
    },
    invite: async (name) => {
      const found = mine(name);
      if (!found) return 'gone';
      if (found.group.invites.size === 0) {
        found.group.invites.add(`atg_${randomBytes(24).toString('base64url')}`);
      }
      const [secret = ''] = found.group.invites;
      return { secret, expiresAt: new Date('2026-12-20') };
    },
    newLink: async (name) => {
      const found = asAdmin(name);
      if (typeof found === 'string') return found;
      found.group.invites.clear();
      const secret = `atg_${randomBytes(24).toString('base64url')}`;
      found.group.invites.add(secret);
      return { secret, expiresAt: new Date('2026-12-20') };
    },
    invitation: async (name, token) => {
      const group = state.get(name);
      if (group?.people.has(username)) {
        return { name, title: group.title, people: [], member: true };
      }
      if (!group?.invites.has(token)) return undefined;
      return {
        name,
        title: group.title,
        people: [...group.people.values()].map((person) => person.name),
        member: group.people.has(username),
      };
    },
    join: async (name, token, shares) => {
      const group = state.get(name);
      if (!group?.invites.has(token)) return 'gone';
      group.people.set(username, { name: 'Priya', admin: false, shares, joinedAt: new Date() });
      return undefined;
    },
    share: async (name, on) => {
      const found = mine(name);
      if (!found) return 'gone';
      found.me.shares = on;
      return undefined;
    },
    leave: async (name) => {
      const found = mine(name);
      if (!found) return 'gone';
      found.group.people.delete(username);
      return undefined;
    },
    remove: async (name, who) => {
      const found = asAdmin(name);
      if (typeof found === 'string') return found;
      return found.group.people.delete(who) ? undefined : 'gone';
    },
    letBack: async (name) => {
      const found = asAdmin(name);
      return typeof found === 'string' ? found : undefined;
    },
    makeAdmin: async (name, who) => {
      const found = asAdmin(name);
      if (typeof found === 'string') return found;
      const person = found.group.people.get(who);
      if (!person) return 'gone';
      person.admin = true;
      return undefined;
    },
    dismissAdmin: async (name, who) => {
      const found = asAdmin(name);
      if (typeof found === 'string') return found;
      const person = found.group.people.get(who);
      if (!person) return 'gone';
      person.admin = false;
      return undefined;
    },
    rename: async (name, title) => {
      const found = asAdmin(name);
      if (typeof found === 'string') return found;
      found.group.title = title;
      return undefined;
    },
    end: async (name) => {
      const found = asAdmin(name);
      if (typeof found === 'string') return found;
      state.delete(name);
      return undefined;
    },
  };
}

interface FakeGroup {
  title: string;
  createdAt: Date;
  people: Map<string, { name: string; admin: boolean; shares: boolean; joinedAt: Date }>;
  invites: Set<string>;
}

/** A browser with its own cookie jar. */
function browser(server: { fetch: (request: Request) => Response | Promise<Response> }) {
  let cookie = '';
  const go = async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('cookie', cookie);
    headers.set('sec-fetch-site', 'same-origin');
    const response = await server.fetch(new Request(`${BASE}${path}`, { ...init, headers }));
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0] ?? '';
    return response;
  };
  const post = (path: string, fields: Record<string, string>) =>
    go(path, { method: 'POST', body: new URLSearchParams(fields) });
  return { go, post, cookie: () => cookie };
}

async function formToken(page: Response): Promise<string> {
  const match = /name="form" value="([^"]+)"/.exec(await page.text());
  if (!match?.[1]) throw new Error('No form token');
  return match[1];
}

async function signedUp(username: string, options: { groups?: string[] } = {}) {
  const made = await home(username, options);
  const b = browser(made.server);
  const password = keyFor(username);
  const created = await b.post('/account/create', { username, name: 'Priya', password });
  expect(created.status).toBe(303);
  expect(created.headers.get('location')).toBe('/account');
  return { ...made, b, password };
}

describe('a home', () => {
  it('is created once, by its own username, and names itself in its session', async () => {
    const { server, b } = await signedUp('priya');
    expect(routeOf(decodeURIComponent(b.cookie().split('=')[1] ?? ''))).toBe('priya');
    const page = await b.go('/account');
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('Priya');

    const again = await browser(server).post('/account/create', {
      username: 'priya',
      name: 'Someone',
      password: keyFor('priya'),
    });
    expect(again.headers.get('location')).toBe('/sign-up?error=taken&username=priya&name=Someone');

    const other = await browser(server).post('/account/create', {
      username: 'ravi',
      name: 'Ravi',
      password: keyFor('ravi'),
    });
    expect(other.headers.get('location')).toBe('/sign-up?error=invalid&username=ravi&name=Ravi');
  });

  it('leaves nothing behind when the password will not do', async () => {
    const { server, store } = await home('priya');
    const made = await browser(server).post('/account/create', {
      username: 'priya',
      name: 'Priya',
      password: 'short',
    });
    expect(made.headers.get('location')).toMatch(/^\/sign-up\?error=password/);
    expect(await store.listMembers()).toEqual([]);
  });

  it('has no setup, administration or invitations', async () => {
    const { b } = await signedUp('priya');
    expect((await b.go('/v1/admin/members')).status).toBe(401);
    for (const path of ['/setup', '/admin', '/join/abc']) {
      expect((await b.go(path)).status).toBe(404);
    }
  });

  it('signs in on the service’s page, and says what went wrong there', async () => {
    const { server, password } = await signedUp('priya');
    const fresh = browser(server);
    expect((await fresh.go('/account')).headers.get('location')).toBe('/sign-in?next=%2Faccount');

    const wrong = await fresh.post('/account/sign-in', {
      username: 'priya',
      password: keyFor('priya'),
      next: '/account',
    });
    expect(wrong.headers.get('location')).toBe(
      '/sign-in?next=%2Faccount&error=wrong&username=priya',
    );

    const right = await fresh.post('/account/sign-in', {
      username: 'priya',
      password,
      next: '/account',
    });
    expect(right.headers.get('location')).toBe('/account');
    expect((await fresh.go('/account')).status).toBe(200);
  });

  it('signs out to the service’s front page', async () => {
    const { b } = await signedUp('priya');
    const form = await formToken(await b.go('/account'));
    const out = await b.post('/account/sign-out', { form });
    expect(out.headers.get('location')).toBe('/');
  });

  it('chooses who sees a shared memory, only among the person’s own groups', async () => {
    const { b, store } = await signedUp('priya', { groups: ['family', 'friends'] });
    const form = await formToken(await b.go('/account'));
    await b.post('/account/memories', { form, statements: 'Loves jazz' });
    const [memory] = await store.listMemories('priya@atrium.example' as PersonId);
    if (!memory) throw new Error('not saved');
    const page = await (await b.go('/account')).text();
    expect(page).toContain('Seen by: Everyone in your groups');

    await b.post(`/account/memories/${memory.id}/audience`, {
      form,
      audience: 'some',
      'group:family': '1',
      'group:strangers': '1',
    });
    expect((await store.getMemory(memory.id))?.audience).toEqual(['family']);
    expect(await (await b.go('/account')).text()).toContain('Seen by: Only FAMILY');

    const none = await b.post(`/account/memories/${memory.id}/audience`, {
      form,
      audience: 'some',
    });
    expect(none.headers.get('location')).toContain('error=audience-none');
    await b.post(`/account/memories/${memory.id}/audience`, { form, audience: 'everyone' });
    expect((await store.getMemory(memory.id))?.audience).toBeUndefined();
  });

  it('deletes the account only with the password', async () => {
    const { b, password, deleted } = await signedUp('priya');
    const form = await formToken(await b.go('/account'));
    const wrong = await b.post('/account/delete', { form, password: keyFor('priya') });
    expect(wrong.headers.get('location')).toContain('error=');
    expect(deleted).toEqual([]);

    const right = await b.post('/account/delete', { form, password });
    expect(right.headers.get('location')).toBe('/?done=deleted');
    expect(deleted).toEqual(['priya']);
  });

  it('opens with the recovery key when the password is forgotten', async () => {
    const { server, b } = await signedUp('priya');
    const page = await (await b.go('/account')).text();
    const form = /name="form" value="([^"]+)"/.exec(page)?.[1] ?? '';
    const made = await b.post('/account/recovery-key', { form });
    const shown = await made.text();
    const recovery = /([A-Z0-9]{4}(?:-[A-Z0-9]{4}){7})/.exec(shown)?.[1];
    if (!recovery) throw new Error(`No recovery key in ${made.status}`);

    const lost = browser(server);
    const wrong = await lost.post('/account/forgot', {
      username: 'priya',
      recovery: 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA',
      password: keyFor('priya'),
    });
    expect(wrong.headers.get('location')).toBe('/forgot?error=wrong&username=priya');

    const next = keyFor('priya');
    const back = await lost.post('/account/forgot', {
      username: 'priya',
      recovery,
      password: next,
    });
    expect(back.headers.get('location')).toBe('/account');
    expect((await lost.go('/account')).status).toBe(200);
    // The browser signed in before is signed out.
    expect((await b.go('/account')).status).toBe(303);
  });

  it('starts an assistant’s sign-in only once its person is signed in here', async () => {
    const { server, b, clients } = await signedUp('priya');
    const registered = await server.fetch(
      new Request(`${BASE}/oauth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] }),
      }),
    );
    const { client_id: clientId } = (await registered.json()) as { client_id: string };
    expect(clients.has(clientId)).toBe(true);
    const verifier = randomBytes(32).toString('base64url');
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
      code_challenge: challengeOf(verifier),
      code_challenge_method: 'S256',
      resource: `${BASE}/mcp`,
    });

    const signedOut = await browser(server).go(`/oauth/authorize?${query}`);
    expect(signedOut.status).toBe(303);
    const next = new URL(signedOut.headers.get('location') ?? '', BASE).searchParams.get('next');
    expect(next).toBe(`/oauth/authorize?${query}`);

    const consent = await b.go(next ?? '');
    expect(consent.status).toBe(200);
    const html = await consent.text();
    const request = /name="request" value="([^"]+)"/.exec(html)?.[1] ?? '';
    expect(routeOf(request)).toBe('priya');
    const form = /name="form" value="([^"]+)"/.exec(html)?.[1];
    const allowed = await b.post('/oauth/authorize', {
      request,
      decision: 'allow',
      ...(form ? { form } : {}),
    });
    const code = new URL(allowed.headers.get('location') ?? '').searchParams.get('code') ?? '';
    expect(routeOf(code)).toBe('priya');

    const tokens = await server.fetch(
      new Request(`${BASE}/oauth/token`, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          client_id: clientId,
          redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
          code_verifier: verifier,
          resource: `${BASE}/mcp`,
        }),
      }),
    );
    const body = (await tokens.json()) as { access_token: string; refresh_token: string };
    expect(routeOf(body.access_token)).toBe('priya');
    expect(routeOf(body.refresh_token)).toBe('priya');
  });
});

describe('a home’s groups', () => {
  it('starts a group, checks its address, and lists it', async () => {
    const { b, groups } = await signedUp('priya');
    const form = await formToken(await b.go('/groups'));
    const bad = await b.post('/groups', { form, title: 'The Sharmas', name: 'Bad Name!' });
    expect(bad.status).toBe(400);
    expect(await bad.text()).toContain('Use lowercase letters');

    const made = await b.post('/groups', { form, title: 'The Sharmas', name: 'sharmas' });
    expect(made.headers.get('location')).toBe('/g/sharmas?done=started');
    expect(groups.state.get('sharmas')?.people.get('priya')?.admin).toBe(true);
    const again = await b.post('/groups', { form, title: 'Others', name: 'sharmas' });
    expect(await again.text()).toContain('That address is taken');
    expect(await (await b.go('/groups')).text()).toContain('The Sharmas');
  });

  it('makes a group’s address from its name when none is chosen, finding a free one', async () => {
    const { b, groups } = await signedUp('priya');
    const form = await formToken(await b.go('/groups'));
    const first = await b.post('/groups', { form, title: 'The Sharmas' });
    expect(first.headers.get('location')).toBe('/g/the-sharmas?done=started');
    const second = await b.post('/groups', { form, title: 'The  Sharmas!' });
    expect(second.headers.get('location')).toBe('/g/the-sharmas-2?done=started');
    const own = await b.post('/groups', { form, title: 'Priya’s family and friends' });
    expect(own.headers.get('location')).toBe('/g/priyas-family-and-friends?done=started');
    const script = await b.post('/groups', { form, title: 'शर्मा परिवार' });
    expect(script.headers.get('location')).toBe('/g/group?done=started');
    expect(groups.state.get('the-sharmas-2')?.title).toBe('The  Sharmas!');
  });

  it('offers inviting as the first step, made with one press', async () => {
    const { b } = await signedUp('priya');
    const html = await (await b.go('/account')).text();
    const steps = html.slice(html.indexOf('Get started'));
    expect(steps.indexOf('Invite your family or friends')).toBeLessThan(
      steps.indexOf('Connect your assistant'),
    );
    expect(html).toContain('name="title" value="Priya’s family and friends"');
  });

  it('shows one group only to its members, never whether others share', async () => {
    const { b, groups } = await signedUp('priya', { groups: ['family'] });
    const ravi = groups.state.get('family')?.people.get('ravi');
    if (!ravi) throw new Error('no ravi');
    const before = await (await b.go('/g/family')).text();
    expect(before).toContain('Ravi');
    expect(before).toContain('You share with this group');
    expect(before).not.toContain('Make an invitation link');
    ravi.shares = false;
    const after = await (await b.go('/g/family')).text();
    const strip = (html: string) =>
      html.replace(/name="form" value="[^"]+"/g, '').replace(/nonce[^>]+/g, '');
    expect(strip(after)).toBe(strip(before));
    expect((await b.go('/g/strangers')).status).toBe(404);
  });

  it('turns sharing off and on, and leaves without deleting anything', async () => {
    const { b, groups, store } = await signedUp('priya', { groups: ['family'] });
    const accountForm = await formToken(await b.go('/account'));
    await b.post('/account/memories', { form: accountForm, statements: 'Loves jazz' });
    const form = await formToken(await b.go('/g/family'));
    const off = await b.post('/g/family/sharing', { form, on: 'off' });
    // Back to the part of the page where they acted.
    expect(off.headers.get('location')).toBe('/g/family?done=sharing-off#sharing');
    expect(groups.state.get('family')?.people.get('priya')?.shares).toBe(false);
    await b.post('/g/family/sharing', { form, on: 'on' });
    expect(groups.state.get('family')?.people.get('priya')?.shares).toBe(true);

    const left = await b.post('/g/family/leave', { form });
    expect(left.headers.get('location')).toBe('/groups?done=left');
    expect(groups.state.get('family')?.people.has('priya')).toBe(false);
    expect(await store.listMemories('priya@atrium.example' as PersonId)).toHaveLength(1);
  });

  it('shows everyone in a group its link; only administrators replace it, remove and end', async () => {
    const { b, groups } = await signedUp('priya', { groups: ['family'] });
    const page = await (await b.go('/g/family')).text();
    expect(page).toMatch(
      /value="https:\/\/atrium\.example\/g\/family\/join\?invite=atg_[A-Za-z0-9_-]+"/,
    );
    expect(page).not.toContain('Make a new link');
    const form = await formToken(await b.go('/g/family'));
    const where = async (path: string, fields: Record<string, string> = {}) =>
      (await b.post(path, { form, ...fields })).headers.get('location');
    expect(await where('/g/family/invite')).toBe('/g/family?error=admin#invite');
    expect(await where('/g/family/remove', { person: 'ravi' })).toBe('/g/family?error=admin');
    const me = groups.state.get('family')?.people.get('priya');
    if (!me) throw new Error('not in it');
    me.admin = true;
    const [before] = groups.state.get('family')?.invites ?? [];
    expect(await where('/g/family/invite')).toBe('/g/family?done=new-link#invite');
    const [after] = groups.state.get('family')?.invites ?? [];
    expect(after).not.toBe(before);
    // An administrator can make someone an administrator, and dismiss them again; they stay in.
    expect(await where('/g/family/admins', { person: 'ravi' })).toMatch(/done=admin-made/);
    expect(groups.state.get('family')?.people.get('ravi')?.admin).toBe(true);
    expect(await where('/g/family/admins/dismiss', { person: 'ravi' })).toMatch(
      /done=admin-dismissed/,
    );
    expect(groups.state.get('family')?.people.get('ravi')).toMatchObject({ admin: false });
    await where('/g/family/remove', { person: 'ravi' });
    expect(groups.state.get('family')?.people.has('ravi')).toBe(false);
    expect(await where('/g/family/end')).toBe('/groups?done=ended');
  });

  it('joins with the group’s link, naming who will see what was shared', async () => {
    const { server, groups } = await home('priya');
    const token = 'atg_aaaaaaaaaaaaaaaaaaaaaaaa';
    groups.state.set('family', {
      title: 'The Sharmas',
      createdAt: new Date(),
      people: new Map([
        ['ravi', { name: 'Ravi', admin: true, shares: true, joinedAt: new Date() }],
      ]),
      invites: new Set([token]),
    });
    const b = browser(server);
    const path = `/g/family/join?invite=${token}`;
    // Signed out: to make an account, and back here after.
    const out = await b.go(path);
    expect(out.headers.get('location')).toBe(`/sign-up?${new URLSearchParams({ next: path })}`);
    const made = await b.post('/account/create', {
      username: 'priya',
      name: 'Priya',
      password: keyFor('priya'),
      next: path,
    });
    expect(made.headers.get('location')).toBe(path);

    const html = await (await b.go(path)).text();
    expect(html).toContain('Join The Sharmas');
    expect(html).toContain('1 person is in it: Ravi.');
    expect(html).toContain('will see the memories you have already shared');
    const form = /name="form" value="([^"]+)"/.exec(html)?.[1] ?? '';
    // Left unticked: in, but sharing nothing with them.
    const joined = await b.post('/g/family/join', { form, invite: token });
    expect(joined.headers.get('location')).toBe('/g/family?done=joined');
    expect(groups.state.get('family')?.people.get('priya')?.shares).toBe(false);
    // Opening it again goes to the group; the link still works for everyone else.
    expect((await b.go(path)).headers.get('location')).toBe('/g/family');
    expect(groups.state.get('family')?.invites.has(token)).toBe(true);
  });
});
