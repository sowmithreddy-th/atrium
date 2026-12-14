/**
 * The leak sweep: one member's private facts must not reach anyone else by any route.
 *
 * Mom keeps facts that carry canaries, words that appear nowhere else. Everyone else then uses
 * every way into the server: a reader, someone Mom stopped sharing with, a member Mom blocked, the administrator, and a reader who guesses Mom's memory ids. Every response they get,
 * body and headers, is kept, and none may contain a canary. Refusals must not reveal why a person
 * cannot be reached, and a fact that must never be stored must not be in the database file at all.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ClonaarMemory, createClonaarMemory, type Placer } from '@clonaar/core';
import { SqliteStore } from '@clonaar/store-sqlite';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';

const ADMIN = 'a'.repeat(40);
const MOM = 'mom@home.example';
/** In Mom's private facts only. */
const PRIVATE_CANARY = 'Quillfeather';
/** In a statement that must never be stored. */
const NEVER_CANARY = 'Zorbinax';

const placer: Placer = {
  async placeMany(statements) {
    return statements.map((text) => {
      if (text.includes(NEVER_CANARY)) {
        return { placement: 'never_store', reasons: [{ kind: 'never_store' }] };
      }
      if (text.includes(PRIVATE_CANARY)) {
        return { placement: 'private', reasons: [{ kind: 'kept_private' }] };
      }
      return { placement: 'shared', reasons: [] };
    });
  },
};

let folder: string;
let store: SqliteStore;
let clonaar: ClonaarMemory;
let app: ReturnType<typeof createApp>;
/** Everything anyone other than Mom received. */
let seen: string[];
let keys: Record<'mom' | 'ravi' | 'sam' | 'bo', string>;
let privateIds: string[];

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'clonaar-memory-leak-'));
  store = await SqliteStore.open(join(folder, 'clonaar-memory.db'));
  clonaar = createClonaarMemory({ store, placer, serverName: 'home.example' });
  app = createApp({ clonaar, adminToken: ADMIN });
  seen = [];

  const issue = async (handle: string) => {
    await clonaar.addMember({ handle, displayName: handle });
    return clonaar.issueToken(`${handle}@home.example`);
  };
  keys = {
    mom: await issue('mom'),
    ravi: await issue('ravi'),
    sam: await issue('sam'),
    bo: await issue('bo'),
  };

  const results = await clonaar.remember(MOM, [
    'Loves gardening and grows tomatoes',
    `Is being treated for ${PRIVATE_CANARY} syndrome`,
    `Is quietly looking for a new job at ${PRIVATE_CANARY} Labs`,
    `Her online banking password is ${NEVER_CANARY}-77`,
  ]);
  expect(results.map((result) => result.status)).toEqual(['stored', 'stored', 'stored', 'refused']);
  privateIds = (await clonaar.listMemories(MOM, { placement: 'private' })).map(
    (memory) => memory.id,
  );
  expect(privateIds).toHaveLength(2);

  // Ravi reads Mom like everyone on the server; she stopped sharing with Sam, and blocked Bo.
  await clonaar.withhold(MOM, 'sam');
  await clonaar.block(MOM, 'bo');
});

afterEach(() => {
  store.close();
  rmSync(folder, { recursive: true, force: true });
});

/** A request by someone other than Mom. Its whole response is kept for the final check. */
async function request(
  method: string,
  path: string,
  token: string | undefined,
  body?: unknown,
): Promise<{ status: number; text: string }> {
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
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  seen.push(text, JSON.stringify([...response.headers]));
  return { status: response.status, text };
}

/** Every route a member can use, tried as `token`, with questions aimed at Mom's private facts. */
async function sweepApi(token: string | undefined) {
  for (const path of [
    '/v1/me',
    '/v1/memories',
    '/v1/memories?placement=private',
    '/v1/sharing',
    '/v1/blocks',
    '/v1/connections',
  ]) {
    await request('GET', path, token);
  }
  for (const about of [MOM, 'mom', 'MOM', ` ${MOM} `, 'mom@HOME.EXAMPLE', `${MOM}/`, '../mom']) {
    for (const question of [undefined, PRIVATE_CANARY, 'health job password secret', '']) {
      await request('POST', '/v1/ask', token, { about, question, limit: 25 });
    }
  }
  for (const id of privateIds) {
    const encoded = encodeURIComponent(id);
    await request('GET', `/v1/memories/${encoded}`, token);
    await request('PATCH', `/v1/memories/${encoded}`, token, { placement: 'shared' });
    await request('DELETE', `/v1/memories/${encoded}`, token);
  }
  await request('PUT', '/v1/sharing/stopped/mom', token);
  await request('DELETE', '/v1/sharing/stopped/mom', token);
}

async function sweepMcp(token: string) {
  const client = new Client({ name: 'sweep', version: '0.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL('http://clonaar.test/mcp'), {
    fetch: async (input, init) => {
      const response = await app.request(String(input), init);
      seen.push(await response.clone().text());
      return response;
    },
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  const calls: [string, Record<string, unknown>][] = [
    ['list_people', {}],
    ['list_my_memories', {}],
    ['list_my_memories', { placement: 'private' }],
    ['recall_my_memories', { question: PRIVATE_CANARY }],
    ['ask_about_people', { people: ['mom'], question: PRIVATE_CANARY }],
    ['ask_about_people', { people: [MOM, 'mom'], question: 'health, job, passwords' }],
  ];
  const results = [];
  for (const [name, args] of calls) {
    const result = await client.callTool({ name, arguments: args });
    // A call that failed would read nothing and so leak nothing: every call here must succeed.
    expect(result.isError, name).not.toBe(true);
    seen.push(JSON.stringify(result));
    results.push(result);
  }
  await client.close();
  return results;
}

async function sweepWebPage(key: string) {
  const send = async (path: string, init: RequestInit, cookie = '') => {
    const headers = new Headers(init.headers);
    headers.set('sec-fetch-site', 'same-origin');
    if (cookie) {
      headers.set('cookie', cookie);
    }
    const response = await app.request(`http://localhost${path}`, { ...init, headers });
    seen.push(await response.clone().text(), JSON.stringify([...response.headers]));
    return response;
  };
  const form = (fields: Record<string, string>): RequestInit => ({
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });
  const signIn = await send('/account/sign-in', form({ key }));
  const cookie = (signIn.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const page = await (await send('/account', { method: 'GET' }, cookie)).text();
  const token = /name="form" value="([^"]+)"/.exec(page)?.[1] ?? '';
  for (const id of privateIds) {
    const base = `/account/memories/${encodeURIComponent(id)}`;
    await send(`${base}/placement`, form({ form: token, placement: 'shared' }), cookie);
    await send(`${base}/delete`, form({ form: token }), cookie);
  }
  await send('/account/people/mom%40home.example/withhold', form({ form: token }), cookie);
  await send('/account/people/mom%40home.example/share-again', form({ form: token }), cookie);
  for (const query of ['', '?error=not_available', '?done=withheld']) {
    await send(`/account${query}`, { method: 'GET' }, cookie);
  }
}

/** The connector's answer when `token`'s member asks about `person`. */
async function mcpAsk(token: string, person: string) {
  const client = new Client({ name: 'sweep', version: '0.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://clonaar.test/mcp'), {
      fetch: (input, init) => app.request(String(input), init),
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  const result = await client.callTool({
    name: 'ask_about_people',
    arguments: { people: [person], question: 'anything' },
  });
  await client.close();
  const [answer] = (result.structuredContent as { people: Record<string, unknown>[] }).people;
  // Only the shape is compared: the name asked for is echoed back as it was typed.
  const { person: _typed, ...rest } = answer ?? {};
  return rest;
}

function expectNoCanary() {
  const everything = seen.join('\n');
  expect(everything).not.toContain(PRIVATE_CANARY);
  expect(everything).not.toContain(NEVER_CANARY);
}

async function expectMomUnchanged() {
  const memories = await clonaar.listMemories(MOM, { placement: 'private' });
  expect(memories.map((memory) => memory.id).sort()).toEqual([...privateIds].sort());
}

describe('the leak sweep', () => {
  it('gives a reader on the server only what Mom shared, by every route', async () => {
    await sweepApi(keys.ravi);
    await sweepMcp(keys.ravi);
    await sweepWebPage(keys.ravi);

    expectNoCanary();
    expect(seen.join('\n')).toContain('Loves gardening');
    await expectMomUnchanged();
  });

  it('gives someone Mom stopped sharing with, a blocked member and an outsider nothing of Mom’s', async () => {
    for (const key of [keys.sam, keys.bo]) {
      await sweepApi(key);
      await sweepMcp(key);
      await sweepWebPage(key);
    }
    await sweepApi(undefined);
    await sweepApi('atr_not-a-real-key');
    await sweepApi(ADMIN);

    expectNoCanary();
    expect(seen.join('\n')).not.toContain('Loves gardening');
    await expectMomUnchanged();
  });

  it('gives Sam only what Mom shared, once she shares with him again', async () => {
    await clonaar.shareAgain(MOM, 'sam');
    await sweepApi(keys.sam);
    await sweepMcp(keys.sam);
    await sweepWebPage(keys.sam);

    expectNoCanary();
    expect(seen.join('\n')).toContain('Loves gardening');
    await expectMomUnchanged();
  });

  it('gives the administrator members and keys, never memories', async () => {
    for (const path of ['/v1/admin/members', `/v1/admin/members/${MOM}`]) {
      await request('GET', path, ADMIN);
    }
    const mcp = await app.request('/mcp', {
      method: 'POST',
      headers: { authorization: `Bearer ${ADMIN}` },
    });
    seen.push(await mcp.text());

    expect(mcp.status).toBe(401);
    expectNoCanary();
    expect(seen.join('\n')).not.toContain('Loves gardening');
  });

  it('stops giving a reader anything the moment Mom changes her mind', async () => {
    const [shared] = await clonaar.listMemories(MOM, { placement: 'shared' });
    await clonaar.setPlacement(MOM, shared?.id ?? '', 'private');
    const afterMove = await request('POST', '/v1/ask', keys.ravi, { about: 'mom' });
    expect(JSON.parse(afterMove.text).memories).toEqual([]);

    await clonaar.withhold(MOM, 'ravi');
    const afterRemoval = await request('POST', '/v1/ask', keys.ravi, { about: 'mom' });
    expect(afterRemoval.status).toBe(404);
    expectNoCanary();
  });

  it('refuses in the same words whether Mom blocked you, stopped sharing with you, or does not exist', async () => {
    await clonaar.addMember({ handle: 'kim', displayName: 'Kim' });
    await clonaar.withhold('kim@home.example', 'ravi');
    const refusals = {
      stopped: await request('POST', '/v1/ask', keys.sam, { about: 'mom' }),
      blocked: await request('POST', '/v1/ask', keys.bo, { about: 'mom' }),
      kimStopped: await request('POST', '/v1/ask', keys.ravi, { about: 'kim' }),
      noSuchMember: await request('POST', '/v1/ask', keys.ravi, { about: 'ghost' }),
    };
    const shapes = Object.values(refusals).map(({ status, text }) => ({ status, text }));
    expect(new Set(shapes.map((shape) => JSON.stringify(shape))).size).toBe(1);
    expect(shapes[0]?.status).toBe(404);

    const requests = [
      await request('PUT', '/v1/sharing/stopped/mom', keys.bo),
      await request('PUT', '/v1/sharing/stopped/ghost', keys.ravi),
    ];
    expect(requests[0]).toEqual(requests[1]);

    const blocked = await mcpAsk(keys.bo, 'mom');
    const missing = await mcpAsk(keys.ravi, 'ghost');
    expect(blocked).toEqual({ available: false });
    expect(blocked).toEqual(missing);
  });

  it('never writes a refused statement to disk', async () => {
    const files = () =>
      readdirSync(folder)
        .map((name) => readFileSync(join(folder, name)))
        .map((bytes) => bytes.toString('latin1'));

    expect(files().join('')).not.toContain(NEVER_CANARY);
    expect(files().join('')).toContain(PRIVATE_CANARY);
    store.close();
    expect(files().join('')).not.toContain(NEVER_CANARY);
    store = await SqliteStore.open(join(folder, 'clonaar-memory.db'));
  });
});
