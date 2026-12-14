import { createClonaarMemory, type Placer } from '@clonaar/core';
import { SqliteStore } from '@clonaar/store-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';

const ADMIN = 'a'.repeat(40);

// biome-ignore lint/suspicious/noExplicitAny: response bodies are read loosely in tests.
type Json = Record<string, any>;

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
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  store = await SqliteStore.open(':memory:');
  const clonaar = createClonaarMemory({ store, placer, serverName: 'home.example' });
  app = createApp({ clonaar, adminToken: ADMIN });
});

afterEach(() => store.close());

async function call(method: string, path: string, token?: string, body?: unknown) {
  const headers: Record<string, string> = {};
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  const response = await app.request(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  const text = await response.text();
  return {
    status: response.status,
    type: response.headers.get('content-type'),
    body: text ? (JSON.parse(text) as Json) : undefined,
  };
}

async function member(handle: string) {
  await call('POST', '/v1/admin/members', ADMIN, { handle, displayName: handle });
  const issued = await call('POST', `/v1/admin/members/${handle}/tokens`, ADMIN);
  return issued.body?.token as string;
}

describe('health and errors', () => {
  it('answers the health check without a token', async () => {
    await expect(call('GET', '/healthz')).resolves.toMatchObject({
      status: 200,
      body: { status: 'ok' },
    });
  });

  it('returns problem details for unknown routes', async () => {
    const response = await call('GET', '/nowhere');

    expect(response.status).toBe(404);
    expect(response.type).toContain('application/problem+json');
    expect(response.body).toMatchObject({ code: 'not_found', status: 404 });
  });
});

describe('admin routes', () => {
  it('refuse a missing or wrong admin token', async () => {
    expect((await call('GET', '/v1/admin/members')).status).toBe(401);
    expect((await call('GET', '/v1/admin/members', 'b'.repeat(40))).status).toBe(401);
    expect((await call('GET', '/v1/admin/members', ADMIN)).status).toBe(200);
  });

  it('add members, refuse duplicates and issue and revoke tokens', async () => {
    const created = await call('POST', '/v1/admin/members', ADMIN, {
      handle: 'mom',
      displayName: 'Mom',
    });
    expect(created).toMatchObject({ status: 201, body: { id: 'mom@home.example' } });

    const duplicate = await call('POST', '/v1/admin/members', ADMIN, {
      handle: 'mom',
      displayName: 'Mom',
    });
    expect(duplicate).toMatchObject({ status: 400, body: { code: 'invalid' } });

    const token = (await call('POST', '/v1/admin/members/mom/tokens', ADMIN)).body?.token;
    expect((await call('GET', '/v1/me', token)).status).toBe(200);

    expect(await call('DELETE', '/v1/admin/members/mom/tokens', ADMIN)).toMatchObject({
      body: { revoked: 1 },
    });
    expect((await call('GET', '/v1/me', token)).status).toBe(401);
  });

  it('do not issue tokens for unknown members', async () => {
    const response = await call('POST', '/v1/admin/members/ghost/tokens', ADMIN);

    expect(response).toMatchObject({ status: 404, body: { code: 'not_found' } });
  });
});

describe('member routes', () => {
  let mom: string;
  let ravi: string;

  beforeEach(async () => {
    mom = await member('mom');
    ravi = await member('ravi');
    // These routes are about approvals: both chose "only people I approve".
    await store.setReaders('mom@home.example', 'approved');
    await store.setReaders('ravi@home.example', 'approved');
  });

  it('refuse a missing or unknown token', async () => {
    expect((await call('GET', '/v1/me')).status).toBe(401);
    expect((await call('GET', '/v1/me', 'atr_nope')).status).toBe(401);
    expect((await call('GET', '/v1/me', ADMIN)).status).toBe(401);
  });

  it('remember statements, report refusals and list what was kept', async () => {
    const saved = await call('POST', '/v1/memories', mom, {
      statements: ['Loves gardening', 'Has a secret savings plan', 'Bank PIN is 4821'],
    });

    expect(saved.status).toBe(200);
    expect(saved.body?.results.map((result: { status: string }) => result.status)).toEqual([
      'stored',
      'stored',
      'refused',
    ]);

    const shared = await call('GET', '/v1/memories?placement=shared', mom);
    expect(shared.body?.memories.map((memory: { text: string }) => memory.text)).toEqual([
      'Loves gardening',
    ]);
  });

  it('let the owner move and delete a memory', async () => {
    const saved = await call('POST', '/v1/memories', mom, { statements: ['Has a secret'] });
    const id = saved.body?.results[0].memory.id as string;

    const moved = await call('PATCH', `/v1/memories/${id}`, mom, { placement: 'shared' });
    expect(moved).toMatchObject({ status: 200, body: { placement: 'shared', placedBy: 'owner' } });
    expect((await call('PATCH', `/v1/memories/${id}`, ravi, { placement: 'private' })).status).toBe(
      404,
    );

    expect((await call('DELETE', `/v1/memories/${id}`, mom)).status).toBe(204);
    expect((await call('DELETE', `/v1/memories/${id}`, mom)).status).toBe(404);
  });

  it('answer an ask only after approval, with shared memories, and log it', async () => {
    await call('POST', '/v1/memories', mom, {
      statements: ['Is getting back into gardening', 'Has a secret plan to retire early'],
    });

    const before = await call('POST', '/v1/ask', ravi, { about: 'mom', question: 'gift ideas' });
    expect(before).toMatchObject({ status: 404, body: { code: 'not_available' } });

    expect((await call('POST', '/v1/access/requests', ravi, { person: 'mom' })).status).toBe(201);
    const overview = await call('GET', '/v1/access', mom);
    expect(overview.body?.requests).toHaveLength(1);
    expect((await call('PUT', '/v1/access/viewers/ravi', mom)).body).toMatchObject({
      state: 'approved',
    });

    const answer = await call('POST', '/v1/ask', ravi, { about: 'mom', question: 'gift ideas' });
    expect(answer.status).toBe(200);
    expect(answer.body?.about).toMatchObject({ id: 'mom@home.example', displayName: 'mom' });
    expect(answer.body?.memories).toEqual([
      expect.objectContaining({ text: 'Is getting back into gardening' }),
    ]);
    expect(answer.body?.memories[0]).not.toHaveProperty('reasons');

    // No one can list who asked about them: the API keeps no such record.
    expect((await call('GET', '/v1/audit', mom)).status).toBe(404);
  });

  it('end access on block, removal or leaving', async () => {
    await call('PUT', '/v1/access/viewers/ravi', mom);
    expect((await call('DELETE', '/v1/access/viewers/ravi', mom)).status).toBe(204);
    expect((await call('POST', '/v1/ask', ravi, { about: 'mom' })).status).toBe(404);

    await call('PUT', '/v1/access/viewers/ravi', mom);
    expect((await call('DELETE', '/v1/access/reading/mom', ravi)).status).toBe(204);
    expect((await call('POST', '/v1/ask', ravi, { about: 'mom' })).status).toBe(404);

    await call('PUT', '/v1/access/viewers/ravi', mom);
    expect((await call('PUT', '/v1/blocks/ravi', mom)).status).toBe(200);
    expect((await call('GET', '/v1/blocks', mom)).body?.blocks).toHaveLength(1);
    expect((await call('POST', '/v1/ask', ravi, { about: 'mom' })).status).toBe(404);
    expect((await call('POST', '/v1/access/requests', ravi, { person: 'mom' })).status).toBe(404);
  });

  it('export the memories file and import one, larger than any other request', async () => {
    await call('POST', '/v1/memories', mom, { statements: ['Loves gardening', 'Has a secret'] });

    const exported = await call('GET', '/v1/memories/export', mom);

    expect(exported.body).toMatchObject({ format: 'clonaar-memories', version: 2 });
    const memories = Array.from({ length: 1_500 }, (_, index) => ({
      text: `Fact number ${index} about the garden, the kitchen, the books and the long walks`,
      placement: 'shared',
      placedBy: 'filter',
      savedVia: null,
      savedAt: '2026-01-01T00:00:00Z',
    }));
    const file = {
      ...(exported.body as object),
      memories: [...((exported.body?.memories as []) ?? []), ...memories],
    };
    expect(JSON.stringify(file).length).toBeGreaterThan(256 * 1024);

    const imported = await call('POST', '/v1/memories/import', mom, file);

    expect(imported).toMatchObject({
      status: 200,
      body: { shared: 1_500, private: 0, refused: 0, alreadyThere: 2 },
    });
    const damaged = await call('POST', '/v1/memories/import', mom, { format: 'something-else' });
    expect(damaged).toMatchObject({ status: 400, body: { code: 'invalid' } });
    const ordinary = await call('POST', '/v1/memories', mom, { statements: ['x'.repeat(300_000)] });
    expect(ordinary.status).toBe(413);
  });

  it('reject invalid input with a readable detail', async () => {
    const empty = await call('POST', '/v1/memories', mom, { statements: [] });
    expect(empty).toMatchObject({ status: 400, body: { code: 'invalid' } });
    expect(empty.body?.detail).toContain('statements');

    expect((await call('POST', '/v1/memories', mom, '{not json')).status).toBe(400);
    expect((await call('POST', '/v1/ask', ravi, { about: 'mom', limit: 99 })).status).toBe(400);
    expect((await call('PUT', '/v1/blocks/Not%20Valid', mom)).status).toBe(400);
  });

  it('refuse a body over the size limit', async () => {
    const response = await call('POST', '/v1/memories', mom, {
      statements: ['x'.repeat(300 * 1024)],
    });

    expect(response).toMatchObject({ status: 413, body: { code: 'too_large' } });
  });
});
