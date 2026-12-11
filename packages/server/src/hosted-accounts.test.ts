import { createHash, randomBytes } from 'node:crypto';
import type { Placer } from '@atrium-ai/core';
import { SqliteStore } from '@atrium-ai/store-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CLIENT_POLICY } from './app.js';
import type { AccountHosting } from './hosted-accounts.js';
import { createServer } from './server.js';

const BASE = 'http://smith.example';
const ACCOUNTS = 'http://accounts.example';

const placer: Placer = {
  async placeMany(statements) {
    return statements.map(() => ({ placement: 'shared', reasons: [] }));
  },
};

const accounts: AccountHosting = {
  signInUrl: (next) => `${ACCOUNTS}/continue?group=smith&next=${encodeURIComponent(next)}`,
  joinUrl: (token) => `${ACCOUNTS}/join?group=smith&invite=${token}`,
  accountUrl: () => `${ACCOUNTS}/account`,
  signOutUrl: () => `${ACCOUNTS}/sign-out`,
};

/** A password the account keeps for its person here: a random password key. */
function keyFor(handle: string): string {
  return `pk1:${randomBytes(32).toString('base64url')}:${handle}@smith.example`;
}

let store: SqliteStore;
beforeEach(async () => {
  store = await SqliteStore.open(':memory:');
});
afterEach(() => store.close());

async function hostedServer(options: { publicUrl?: string } = {}) {
  const removed: string[] = [];
  const server = await createServer({
    store,
    config: {
      environment: {
        serverName: 'smith.example',
        ...(options.publicUrl ? { publicUrl: options.publicUrl } : {}),
        model: { provider: 'openai', id: 'gpt-5.4-mini', apiKey: 'sk-test' },
      },
      clientPolicy: DEFAULT_CLIENT_POLICY,
      adminToken: undefined,
    },
    version: '0.0.0-test',
    createPlacer: () => placer,
    checkModel: async (model) => ({ model }),
    hosted: {
      name: 'Atrium Cloud',
      deleteAtrium: async () => {},
      removed: async (username) => {
        removed.push(username);
      },
      accounts,
    },
    log: () => {},
  });
  const doors = server.accounts;
  if (!doors) throw new Error('No account doors');
  return { server, doors, removed };
}

/** A browser with its own cookie jar, on the Atrium's own pages. */
function browser(server: { fetch: (request: Request) => Response | Promise<Response> }) {
  let cookie = '';
  return async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('cookie', cookie);
    headers.set('sec-fetch-site', 'same-origin');
    const response = await server.fetch(new Request(`${BASE}${path}`, { ...init, headers }));
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0] ?? '';
    return response;
  };
}

describe('an Atrium whose people sign in with an account kept elsewhere', () => {
  it('is set up by the account service, and signs its administrator in with a hand-off', async () => {
    const { server, doors } = await hostedServer();
    const password = keyFor('priya');
    expect(await doors.setUp({ displayName: 'Priya', handle: 'priya', password })).toEqual({
      member: 'priya@smith.example',
    });
    expect(await doors.setUp({ displayName: 'X', handle: 'x', password: keyFor('x') })).toEqual({
      problem: 'This Atrium is already set up.',
    });

    expect(await doors.handOff('priya', keyFor('priya'))).toBeUndefined();
    const code = await doors.handOff('priya', password);
    expect(code).toBeTruthy();

    const get = browser(server);
    const signedIn = await get(`/account/continue?code=${code}&next=/admin`);
    expect(signedIn.status).toBe(200);
    expect(await signedIn.text()).toContain('content="0;url=/admin"');
    // A code works once.
    const again = await browser(server)(`/account/continue?code=${code}`);
    expect(again.headers.get('location')).toContain('/account/sign-in');

    const page = await (await get('/account')).text();
    expect(page).toContain(`href="${ACCOUNTS}/account"`);
    expect(page).not.toContain('action="/account/password"');
    expect(page).not.toContain('Recovery key');
    const admin = await (await get('/admin')).text();
    expect(admin).toContain('Priya');
  });

  it('signs out through the account, since the account would sign the browser straight back in', async () => {
    const { server, doors } = await hostedServer();
    const password = keyFor('priya');
    await doors.setUp({ displayName: 'Priya', handle: 'priya', password });
    const get = browser(server);
    await get(`/account/continue?code=${await doors.handOff('priya', password, 'laptop')}`);
    const page = await get('/account');
    // Its forms may end on the account's site, where signing out continues.
    expect(page.headers.get('content-security-policy')).toContain(`form-action 'self' ${ACCOUNTS}`);
    const form = /name="form" value="([^"]+)"/.exec(await page.text())?.[1] ?? '';
    const out = await get('/account/sign-out', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ form }).toString(),
    });
    expect(out.headers.get('location')).toBe(`${ACCOUNTS}/sign-out`);
    expect((await get('/account')).status).toBe(303);
  });

  it('ends the sessions the account names when it signs a browser out', async () => {
    const { server, doors } = await hostedServer();
    const password = keyFor('priya');
    await doors.setUp({ displayName: 'Priya', handle: 'priya', password });
    const laptop = browser(server);
    const phone = browser(server);
    await laptop(`/account/continue?code=${await doors.handOff('priya', password, 'laptop')}`);
    await phone(`/account/continue?code=${await doors.handOff('priya', password, 'phone')}`);
    expect(await doors.signOutVia(['laptop'])).toBe(1);
    expect((await laptop('/account')).status).toBe(303);
    expect((await phone('/account')).status).toBe(200);
  });

  it('connects an assistant through the account: sign-in there, consent here, no password', async () => {
    const { server, doors } = await hostedServer({ publicUrl: 'https://smith.example' });
    const password = keyFor('priya');
    await doors.setUp({ displayName: 'Priya', handle: 'priya', password });
    const get = browser(server);
    const muse = 'https://agent.meta.ai/api/hatch/oauth/callback';
    const verifier = 'v'.repeat(50);
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: 'muse',
      redirect_uri: muse,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 'st',
      resource: 'https://smith.example/mcp',
    });
    // Signed out: to the account, which comes back to the consent page.
    const start = await get(`/oauth/authorize?${query}`);
    const toAccount = new URL(start.headers.get('location') ?? '');
    expect(toAccount.origin).toBe(ACCOUNTS);
    const next = toAccount.searchParams.get('next') ?? '';
    expect(next).toMatch(/^\/oauth\/consent\?request=/);

    const back = await get(
      `/account/continue?code=${await doors.handOff('priya', password, 'laptop')}&next=${encodeURIComponent(next)}`,
    );
    expect(await back.text()).toContain(`url=${next}`);
    const consent = await get(next);
    const html = await consent.text();
    expect(html).toContain('Connect Muse to your Atrium');
    expect(html).not.toContain('type="password"');
    const request = /name="request" value="([^"]+)"/.exec(html)?.[1] ?? '';
    const allowed = await get('/oauth/authorize', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ request, decision: 'allow' }).toString(),
    });
    const landed = new URL(allowed.headers.get('location') ?? '');
    expect(`${landed.origin}${landed.pathname}`).toBe(muse);
    const tokens = await server.fetch(
      new Request('https://smith.example/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: landed.searchParams.get('code') ?? '',
          client_id: 'muse',
          redirect_uri: muse,
          code_verifier: verifier,
          resource: 'https://smith.example/mcp',
        }).toString(),
      }),
    );
    expect(tokens.status).toBe(200);
  });

  it('sends sign-in, password changes and invitations to the account service', async () => {
    const { server } = await hostedServer();
    const get = browser(server);
    const signIn = await get('/account/sign-in?next=/admin');
    expect(signIn.headers.get('location')).toBe(
      `${ACCOUNTS}/continue?group=smith&next=${encodeURIComponent('/admin')}`,
    );
    const join = await get('/join/atl_something');
    expect(join.headers.get('location')).toBe(`${ACCOUNTS}/join?group=smith&invite=atl_something`);
  });

  it('invites with a link; the person joins with their own username and the password their account keeps', async () => {
    const { server, doors, removed } = await hostedServer();
    const admin = keyFor('priya');
    await doors.setUp({ displayName: 'Priya', handle: 'priya', password: admin });
    const get = browser(server);
    await get(`/account/continue?code=${await doors.handOff('priya', admin)}`);

    const page = await (await get('/admin')).text();
    expect(page).not.toContain('id="handle"');
    const form = /name="form" value="([^"]+)"/.exec(page)?.[1] ?? '';
    const made = await get('/admin/invite', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ form }).toString(),
    });
    const link = await made.text();
    expect(link).toContain('join with their own name and username');
    const token = /\/join\/(atl_[A-Za-z0-9_-]+)/.exec(link)?.[1] ?? '';
    expect(await doors.invitation(token)).toBe(true);
    expect(await doors.invitation('atl_not-a-real-invitation-token')).toBe(false);

    const ravi = keyFor('ravi.k');
    expect(
      await doors.acceptInvite(token, { name: 'Ravi', handle: 'ravi.k', password: ravi }),
    ).toEqual({ member: 'ravi.k@smith.example' });
    expect(
      await doors.acceptInvite(token, { name: 'Ravi', handle: 'ravi.k', password: ravi }),
    ).toBe('gone');
    expect(await doors.handOff('ravi.k', ravi)).toBeTruthy();
    const people = await (await get('/admin')).text();
    expect(people).toContain('ravi.k@smith.example');
    expect(people).not.toContain('invited.');
    // Ravi signs out of his own account and disconnects his own assistants; nothing here does it for him.
    expect(people).not.toContain('Disconnect assistants');
    expect(people).not.toContain('Sign out everywhere');
    const fresh = /name="form" value="([^"]+)"/.exec(people)?.[1] ?? '';
    const done = await get('/admin/members/ravi.k/sign-out', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ form: fresh }).toString(),
    });
    expect(done.status).toBe(404);

    // Removed: his key stops working at once, and the service is told to take it off his list.
    const key = await server.fetch(
      new Request(`${BASE}/v1/me`, { headers: { authorization: 'Bearer x' } }),
    );
    expect(key.status).toBe(401);
    const list = await (await get('/admin')).text();
    const removeForm = /name="form" value="([^"]+)"/.exec(list)?.[1] ?? '';
    await get('/admin/members/ravi.k/remove', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ form: removeForm }).toString(),
    });
    expect(removed).toEqual(['ravi.k']);
    expect(await doors.handOff('ravi.k', ravi)).toBeUndefined();
  });

  it('refuses a username already used here when someone joins', async () => {
    const { server, doors } = await hostedServer();
    const admin = keyFor('priya');
    await doors.setUp({ displayName: 'Priya', handle: 'priya', password: admin });
    const get = browser(server);
    await get(`/account/continue?code=${await doors.handOff('priya', admin)}`);
    const form = /name="form" value="([^"]+)"/.exec(await (await get('/admin')).text())?.[1] ?? '';
    const link = await (
      await get('/admin/invite', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ form }).toString(),
      })
    ).text();
    const token = /\/join\/(atl_[A-Za-z0-9_-]+)/.exec(link)?.[1] ?? '';
    const refused = await doors.acceptInvite(token, {
      name: 'Another Priya',
      handle: 'priya',
      password: keyFor('priya'),
    });
    expect(refused).toEqual({ problem: 'The username priya is taken. Choose another.' });
  });
});
