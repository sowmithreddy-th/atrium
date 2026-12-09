import { createAtrium, type Placer } from '@atrium-ai/core';
import { createApp } from '@atrium-ai/server';
import { SqliteStore } from '@atrium-ai/store-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AtriumAdmin, AtriumClient } from './client.js';
import { AtriumApiError } from './http.js';

const BASE = 'https://atrium.example';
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
let admin: AtriumAdmin;

beforeEach(async () => {
  store = await SqliteStore.open(':memory:');
  const app = createApp({
    atrium: createAtrium({ store, placer, serverName: 'home.example' }),
    adminToken: ADMIN,
  });
  // The real server, reached in memory: the client is exercised exactly as over the network.
  serverFetch = (async (input: string | URL | Request, init?: RequestInit) =>
    app.request(String(input), init)) as typeof fetch;
  admin = new AtriumAdmin({ baseUrl: BASE, token: ADMIN, fetch: serverFetch });
});

afterEach(() => store.close());

async function memberClient(handle: string) {
  await admin.addMember({ handle, displayName: handle });
  const token = await admin.issueToken(handle);
  return new AtriumClient({ baseUrl: `${BASE}/`, token, fetch: serverFetch });
}

async function apiError(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(AtriumApiError);
  return error as AtriumApiError;
}

describe('AtriumClient', () => {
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

  it('approves, asks, blocks and reads the audit log', async () => {
    const mom = await memberClient('mom');
    const ravi = await memberClient('ravi');
    await mom.memories.save(['Is getting back into gardening']);

    expect((await apiError(ravi.ask('mom'))).code).toBe('not_available');

    await ravi.access.request('mom');
    expect((await mom.access.overview()).requests).toHaveLength(1);
    await mom.access.approve('ravi');

    const answer = await ravi.ask('mom', { question: 'gift ideas', limit: 5 });
    expect(answer.about.displayName).toBe('mom');
    expect(answer.memories.map((memory) => memory.text)).toEqual([
      'Is getting back into gardening',
    ]);

    const [entry] = await mom.auditLog({ limit: 10 });
    expect(entry?.reader).toBe('ravi@home.example');
    expect(await mom.auditLog({ before: entry?.at ?? new Date() })).toEqual([]);

    await mom.blocks.add('ravi');
    expect(await mom.blocks.list()).toHaveLength(1);
    expect((await apiError(ravi.ask('mom'))).code).toBe('not_available');
    await mom.blocks.remove('ravi');
    expect((await apiError(ravi.ask('mom'))).code).toBe('not_available');
  });

  it('reports invalid input and a bad token with codes', async () => {
    const mom = await memberClient('mom');

    const invalid = await apiError(mom.memories.save([]));
    expect(invalid).toMatchObject({ code: 'invalid', status: 400 });
    expect(invalid.message).toContain('statements');

    const stranger = new AtriumClient({ baseUrl: BASE, token: 'atr_nope', fetch: serverFetch });
    expect(await apiError(stranger.me())).toMatchObject({ code: 'unauthorized', status: 401 });
  });

  it('reports an unreachable server as a network error', async () => {
    const offline = new AtriumClient({
      baseUrl: BASE,
      token: 'atr_x',
      fetch: (async () => {
        throw new TypeError('fetch failed');
      }) as typeof fetch,
    });

    expect(await apiError(offline.me())).toMatchObject({ code: 'network', status: 0 });
  });

  it('lists no connections for a member who connected no assistant', async () => {
    const mom = await memberClient('mom');

    expect(await mom.connections.list()).toEqual([]);
    expect((await apiError(mom.connections.remove('nope'))).code).toBe('not_found');
  });
});

describe('AtriumAdmin', () => {
  it('adds members, lists them and signs them out', async () => {
    const mom = await memberClient('mom');

    expect((await admin.listMembers()).map((member) => member.id)).toEqual(['mom@home.example']);
    expect(await admin.revokeTokens('mom')).toBe(1);
    expect((await apiError(mom.me())).code).toBe('unauthorized');
  });

  it('is refused with a member token', async () => {
    const mom = await memberClient('mom');
    const notAdmin = new AtriumAdmin({ baseUrl: BASE, token: 'atr_x', fetch: serverFetch });

    expect((await apiError(notAdmin.listMembers())).code).toBe('unauthorized');
    expect(await mom.me()).toMatchObject({ id: 'mom@home.example' });
  });

  it('requires a token', () => {
    expect(() => new AtriumAdmin({ baseUrl: BASE, token: '' })).toThrow(TypeError);
  });
});
