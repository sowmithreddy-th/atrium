import { readFileSync } from 'node:fs';
import { createClonaarMemory, type Placer } from '@clonaar/core';
import { createApp } from '@clonaar/server';
import { SqliteStore } from '@clonaar/store-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ClonaarMemoryAdmin, ClonaarMemoryClient } from './client.js';
import { ClonaarMemoryApiError, SERVER_ERROR_CODES } from './http.js';

const BASE = 'https://clonaar.example';
const ADMIN = 'a'.repeat(40);

const placer: Placer = {
  async placeMany(statements) {
    return statements.map((text) => {
      if (text.includes('PIN')) {
        return { placement: 'never_store', reasons: [{ kind: 'never_store' }] };
      }
      if (text.includes('secret')) {
        return { placement: 'private', reasons: [{ kind: 'kept_private' }] };
      }
      return { placement: 'shared', reasons: [] };
    });
  },
};

let store: SqliteStore;
let serverFetch: typeof fetch;
let admin: ClonaarMemoryAdmin;

beforeEach(async () => {
  store = await SqliteStore.open(':memory:');
  const app = createApp({
    clonaar: createClonaarMemory({ store, placer, serverName: 'home.example' }),
    adminToken: ADMIN,
  });
  // The real server, reached in memory: the client is exercised exactly as over the network.
  serverFetch = (async (input: string | URL | Request, init?: RequestInit) =>
    app.request(String(input), init)) as typeof fetch;
  admin = new ClonaarMemoryAdmin({ baseUrl: BASE, token: ADMIN, fetch: serverFetch });
});

afterEach(() => store.close());

async function memberClient(handle: string) {
  await admin.addMember({ handle, displayName: handle });
  const token = await admin.issueToken(handle);
  return new ClonaarMemoryClient({ baseUrl: `${BASE}/`, token, fetch: serverFetch });
}

async function apiError(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ClonaarMemoryApiError);
  return error as ClonaarMemoryApiError;
}

describe('ClonaarMemoryClient', () => {
  it('saves, lists, moves and deletes memories with real dates', async () => {
    const mom = await memberClient('mom');

    const results = await mom.memories.save(['Loves gardening', 'Has a secret', 'PIN is 4821']);

    expect(results.map((result) => result.status)).toEqual(['stored', 'stored', 'refused']);
    const [first] = results;
    expect(first?.status === 'stored' && first.memory.createdAt).toBeInstanceOf(Date);

    const privateOnes = await mom.memories.list({ placement: 'private' });
    expect(privateOnes.map((memory) => memory.text)).toEqual(['Has a secret']);

    const moved = await mom.memories.setPlacement(privateOnes[0]?.id ?? '', 'shared');
    expect(moved).toMatchObject({ placement: 'shared', placedBy: 'owner' });

    await mom.memories.delete(moved.id);
    expect(await mom.memories.list()).toHaveLength(1);
  });

  it('shares with everyone, stops sharing with one person, asks and blocks', async () => {
    const mom = await memberClient('mom');
    const ravi = await memberClient('ravi');
    await mom.memories.save(['Is getting back into gardening']);
    const overview = await mom.sharing.overview();
    expect(overview.sharedWith).toEqual(['ravi@home.example']);
    expect(overview.canAsk).toEqual(['ravi@home.example']);

    expect(await mom.sharing.stop('ravi')).toMatchObject({ person: 'ravi@home.example' });
    expect((await mom.sharing.overview()).stopped.map((one) => one.person)).toEqual([
      'ravi@home.example',
    ]);
    expect((await mom.sharing.overview()).stopped[0]?.createdAt).toBeInstanceOf(Date);
    expect((await apiError(ravi.ask('mom'))).code).toBe('not_available');
    await mom.sharing.resume('ravi');

    const answer = await ravi.ask('mom', { question: 'gift ideas', limit: 5 });
    expect(answer.about.displayName).toBe('mom');
    expect(answer.memories.map((memory) => memory.text)).toEqual([
      'Is getting back into gardening',
    ]);

    await mom.blocks.add('ravi');
    expect(await mom.blocks.list()).toHaveLength(1);
    expect((await apiError(ravi.ask('mom'))).code).toBe('not_available');
    await mom.blocks.remove('ravi');
    expect((await ravi.ask('mom')).memories).toHaveLength(1);
  });

  it('reports invalid input and a bad token with codes', async () => {
    const mom = await memberClient('mom');

    const invalid = await apiError(mom.memories.save([]));
    expect(invalid).toMatchObject({ code: 'invalid', status: 400 });
    expect(invalid.message).toContain('statements');

    const stranger = new ClonaarMemoryClient({
      baseUrl: BASE,
      token: 'cmk_nope',
      fetch: serverFetch,
    });
    expect(await apiError(stranger.me())).toMatchObject({ code: 'unauthorized', status: 401 });
  });

  it('reports an unreachable server as a network error', async () => {
    const offline = new ClonaarMemoryClient({
      baseUrl: BASE,
      token: 'cmk_x',
      fetch: (async () => {
        throw new TypeError('fetch failed');
      }) as typeof fetch,
    });

    expect(await apiError(offline.me())).toMatchObject({ code: 'network', status: 0 });
  });

  it('says when the server did not answer in time, not that it could not be reached', async () => {
    const slow = new ClonaarMemoryClient({
      baseUrl: BASE,
      token: 'cmk_x',
      timeoutMs: 10,
      fetch: ((_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        })) as typeof fetch,
    });

    expect(await apiError(slow.me())).toMatchObject({
      code: 'network',
      status: 0,
      message: 'The Clonaar Memory server did not answer in time.',
    });
  });

  it('lists no connections for a member who connected no assistant', async () => {
    const mom = await memberClient('mom');

    expect(await mom.connections.list()).toEqual([]);
    expect((await apiError(mom.connections.remove('nope'))).code).toBe('not_found');
  });
});

describe('ClonaarMemoryAdmin', () => {
  it('adds members, lists them and signs them out', async () => {
    const mom = await memberClient('mom');

    expect((await admin.listMembers()).map((member) => member.id)).toEqual(['mom@home.example']);
    expect(await admin.revokeTokens('mom')).toBe(1);
    expect((await apiError(mom.me())).code).toBe('unauthorized');
  });

  it('is refused with a member token', async () => {
    const mom = await memberClient('mom');
    const notAdmin = new ClonaarMemoryAdmin({ baseUrl: BASE, token: 'cmk_x', fetch: serverFetch });

    expect((await apiError(notAdmin.listMembers())).code).toBe('unauthorized');
    expect(await mom.me()).toMatchObject({ id: 'mom@home.example' });
  });

  it('requires a token', () => {
    expect(() => new ClonaarMemoryAdmin({ baseUrl: BASE, token: '' })).toThrow(TypeError);
  });
});

describe('error codes', () => {
  it('knows every code docs/api.md lists', () => {
    const doc = readFileSync(new URL('../../../docs/api.md', import.meta.url), 'utf8');
    const documented = [...doc.matchAll(/^\| `([a-z_]+)`\s*\| \d{3}\s*\|/gm)].map(
      ([, code]) => code,
    );
    expect([...SERVER_ERROR_CODES].sort()).toEqual(documented.sort());
  });

  it('reports a server that is not set up as not_set_up, not as unreachable', async () => {
    const notSetUp = new ClonaarMemoryClient({
      baseUrl: BASE,
      token: 'cmk_x',
      fetch: async () =>
        new Response(JSON.stringify({ code: 'not_set_up', detail: 'Open /setup.' }), {
          status: 503,
          headers: { 'content-type': 'application/problem+json' },
        }),
    });
    expect(await apiError(notSetUp.me())).toMatchObject({ code: 'not_set_up', status: 503 });
  });
});
