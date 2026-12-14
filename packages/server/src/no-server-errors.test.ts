import { createHash } from 'node:crypto';
import { createClonaarMemory, derivePasswordKey, type PersonId, type Placer } from '@clonaar/core';
import { SqliteStore } from '@clonaar/store-sqlite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { createServer } from './server.js';

/**
 * No ordinary request makes a server error. Every route the app has (read from the router, so a
 * new route is covered without being listed here) is sent what people and programs really send:
 * nothing, a half-filled form, a typo in a link, a broken file, a password the page did not prepare,
 * someone else's id. It is sent signed out, as a member's browser, with a member's access key and
 * with the administrator token, and an answer of 500 or more fails the test.
 *
 * It runs as Cloudflare Workers do: PBKDF2 above 100,000 rounds is refused there, and a sign-in that
 * needed it answered 500 on a real Clonaar Memory (2026-12-09) while every test here passed.
 */

const BASE = 'https://clonaar.example';
const ADMIN = 'a'.repeat(40);
const PASSWORD = 'tomatoes grow in june';
const MOM = 'mom@home.example' as PersonId;
const RAVI = 'ravi@home.example' as PersonId;
const CLAUDE_REDIRECT = 'https://claude.ai/api/mcp/auth_callback';

const placer: Placer = {
  placeMany: async (statements) =>
    statements.map((_, index) =>
      index % 2 ? { placement: 'shared', reasons: [] } : { placement: 'private', reasons: [] },
    ),
};

/** Values a field, a link or a header really arrives with. */
const ODD = [
  '',
  ' ',
  'x'.repeat(5_000),
  '%',
  '%E0%A4%A',
  '../../etc',
  'nobody',
  'nobody@elsewhere.example',
  'Mom@Home.Example',
  '\u0000',
  '🙂',
  'pk1:abc:nobody@home.example',
  PASSWORD,
  'atr_wrong',
  'ats_wrong',
  'ata_wrong',
  '0000-0000-0000-0000-0000-0000-0000-0000',
  '{"a":',
  '-1',
  '1e309',
];

/** Every field name the pages and the API read, so each handler gets past its first check. */
const FIELDS = [
  'password',
  'confirm',
  'current',
  'next',
  'recovery',
  'username',
  'key',
  'statements',
  'answer',
  'reason',
  'placement',
  'handle',
  'name',
  'displayName',
  'person',
  'publicUrl',
  'label',
  'decision',
  'request',
  'admin',
  'provider',
  'model',
  'apiKey',
  'baseUrl',
  'serverName',
  'code',
  'grant_type',
  'client_id',
  'redirect_uri',
  'code_verifier',
  'refresh_token',
  'token',
  'resource',
  'on',
  'next',
];

const JSON_BODIES = [
  '',
  'not json',
  '[]',
  'null',
  '{}',
  '{"statements": [1, null, {}]}',
  '{"statements": "one"}',
  '{"placement": "sideways"}',
  '{"answer": 5}',
  `{"statements": ["${'x'.repeat(10_000)}"]}`,
  '{"version": 99, "memories": "no"}',
  '{"version": 1, "memories": [{"text": null}]}',
  '{"handle": "!!", "displayName": ""}',
  '{"redirect_uris": "x"}',
];

interface Failure {
  readonly request: string;
  readonly status: number;
  readonly error: string;
}

let refused: ReturnType<typeof vi.spyOn>;
let momKey = '';
const errors: string[] = [];

beforeAll(async () => {
  // Made while the slow step is still allowed: what Mom's browser sends.
  momKey = await derivePasswordKey(PASSWORD, MOM);
  const original = crypto.subtle.deriveBits.bind(crypto.subtle);
  refused = vi
    .spyOn(crypto.subtle, 'deriveBits')
    .mockImplementation(async (algorithm, key, length) => {
      const iterations = (algorithm as { iterations?: number }).iterations ?? 0;
      if ((algorithm as { name?: string }).name === 'PBKDF2' && iterations > 100_000) {
        throw new DOMException(
          `Pbkdf2 failed: iteration counts above 100000 are not supported (requested ${iterations}).`,
          'NotSupportedError',
        );
      }
      return original(algorithm, key, length);
    });
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    errors.push(
      args
        .map((arg) => (arg instanceof Error ? (arg.stack ?? arg.message) : String(arg)))
        .join(' '),
    );
  });
});

afterAll(() => {
  refused.mockRestore();
  vi.restoreAllMocks();
});

/** A family's Clonaar Memory with something in every table: memories both ways, people, keys, a connection. */
async function family() {
  const store = await SqliteStore.open(':memory:');
  const clonaar = createClonaarMemory({ store, placer, serverName: 'home.example' });
  await clonaar.addMember({ handle: 'mom', displayName: 'Mom', admin: true });
  await clonaar.addMember({ handle: 'ravi', displayName: 'Ravi' });
  await clonaar.addMember({ handle: 'sunny', displayName: 'Sunny' });
  await clonaar.accounts.setPassword(MOM, momKey);
  const { key } = await clonaar.accounts.unlock({ username: 'mom', password: momKey });
  await clonaar.remember(
    MOM,
    ['Sees a heart specialist', 'Loves mango lassi'],
    { kind: 'page' },
    key,
  );
  await clonaar.requestAccess(RAVI, MOM);
  const memberKey = await clonaar.issueToken(MOM, { key });
  const { token: link } = await clonaar.accounts.createLink(RAVI, MOM);
  const app = createApp({
    clonaar,
    adminToken: ADMIN,
    publicUrl: BASE,
    fetch: (async () => new Response('no', { status: 404 })) as unknown as typeof fetch,
  });
  const memory = (await clonaar.listMemories(MOM, {}, key))[0]?.id ?? 'none';
  return { store, clonaar, app, memberKey, link, memory };
}

type Family = Awaited<ReturnType<typeof family>>;

async function signedInCookie(app: Family['app']): Promise<string> {
  const response = await app.request(`${BASE}/account/sign-in`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'sec-fetch-site': 'same-origin',
    },
    body: new URLSearchParams({ username: 'mom', password: momKey, next: '/account' }).toString(),
  });
  return (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

async function formTokenOf(app: Family['app'], cookie: string, path: string): Promise<string> {
  const page = await (await app.request(`${BASE}${path}`, { headers: { cookie } })).text();
  return /name="form" value="([^"]+)"/.exec(page)?.[1] ?? '';
}

/** The route's path with each `:param` filled in. */
function fill(path: string, value: string): string {
  return path.replace(/:[A-Za-z_]+(\{[^}]*\})?/g, value).replace(/\*$/, '');
}

function routesOf(app: { routes: readonly { method: string; path: string }[] }) {
  const seen = new Set<string>();
  return app.routes
    .filter((route) => !route.path.endsWith('*') || route.method !== 'ALL')
    .map((route) => ({ method: route.method === 'ALL' ? 'POST' : route.method, path: route.path }))
    .filter((route) => {
      const key = `${route.method} ${route.path}`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

async function send(
  app: { request: (input: string, init?: RequestInit) => Response | Promise<Response> },
  method: string,
  path: string,
  init: { headers?: Record<string, string>; body?: string },
  failures: Failure[],
) {
  const before = errors.length;
  let status: number;
  try {
    const response = await app.request(`${BASE}${path}`, {
      method,
      headers: init.headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : init.body,
    });
    status = response.status;
    await response.arrayBuffer();
  } catch (error) {
    status = 599;
    errors.push(error instanceof Error ? (error.stack ?? error.message) : String(error));
  }
  // An unexpected error is logged wherever it is caught: as a 500, or as a page that says
  // "Something went wrong on the server". Either one fails.
  if (status >= 500 || errors.length > before) {
    failures.push({
      request: `${method} ${path.slice(0, 120)} ${JSON.stringify(init.headers ?? {}).slice(0, 80)} ${String(init.body ?? '').slice(0, 120)}`,
      status,
      error: (errors.slice(before).join('\n') || '(nothing logged)')
        .split('\n')
        .slice(0, 4)
        .join('\n'),
    });
  }
}

function report(failures: readonly Failure[]): string {
  const byError = new Map<string, Failure[]>();
  for (const failure of failures) {
    const key = failure.error.split('\n')[0] ?? '';
    byError.set(key, [...(byError.get(key) ?? []), failure]);
  }
  return [...byError.entries()]
    .map(([error, list]) => {
      const where = [
        ...new Set(list.map((failure) => failure.request.split(' ').slice(0, 2).join(' '))),
      ];
      return `${list.length}× ${error}\n   at: ${where.join(', ')}\n${list[0]?.error}`;
    })
    .join('\n\n');
}

describe('no ordinary request makes a server error', { timeout: 600_000 }, () => {
  it('on every route of a running Clonaar Memory, as anyone', async () => {
    const failures: Failure[] = [];
    const probe = await family();
    const routes = routesOf(probe.app as never);
    probe.store.close();
    expect(routes.length).toBeGreaterThan(40);

    for (const route of routes) {
      const callers = ['nobody', 'browser', 'member-key', 'admin-token'] as const;
      for (const caller of callers) {
        // A fresh family for each, so a sign-out or a deletion does not hide what comes after it.
        const f = await family();
        const cookie = caller === 'browser' ? await signedInCookie(f.app) : '';
        const form =
          caller === 'browser'
            ? await formTokenOf(
                f.app,
                cookie,
                route.path.startsWith('/admin') ? '/admin' : '/account',
              )
            : '';
        const headers: Record<string, string> = { 'sec-fetch-site': 'same-origin', origin: BASE };
        if (cookie) headers.cookie = cookie;
        if (caller === 'member-key') headers.authorization = `Bearer ${f.memberKey}`;
        if (caller === 'admin-token') headers.authorization = `Bearer ${ADMIN}`;
        const params = [
          f.memory,
          'ravi',
          'sunny',
          f.link,
          ...ODD.map((value) => encodeURIComponent(value).slice(0, 300)),
          '%E0%A4%A',
          '%',
        ];
        for (const param of route.path.includes(':') ? params : ['']) {
          const path = fill(route.path, param);
          await send(f.app, route.method, path, { headers }, failures);
          if (route.method === 'GET') {
            for (const value of ODD.slice(0, 8)) {
              const query = new URLSearchParams(
                Object.fromEntries(
                  [
                    'next',
                    'q',
                    'placement',
                    'done',
                    'error',
                    'code',
                    'client_id',
                    'redirect_uri',
                    'state',
                    'response_type',
                    'code_challenge',
                    'resource',
                  ].map((name) => [name, value]),
                ),
              );
              await send(f.app, 'GET', `${path}?${query}`, { headers }, failures);
            }
            continue;
          }
          for (const value of ODD) {
            const fields = Object.fromEntries(FIELDS.map((name) => [name, value]));
            if (form) fields.form = form;
            await send(
              f.app,
              route.method,
              path,
              {
                headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams(fields).toString(),
              },
              failures,
            );
          }
          for (const body of JSON_BODIES) {
            await send(
              f.app,
              route.method,
              path,
              { headers: { ...headers, 'content-type': 'application/json' }, body },
              failures,
            );
          }
          await send(
            f.app,
            route.method,
            path,
            {
              headers: { ...headers, 'content-type': 'multipart/form-data; boundary=x' },
              body: '--x\r\nContent-Disposition: form-data; name="file"; filename="m.json"\r\n\r\n{"version":1,"memories":[{"text":5}]}\r\n--x--\r\n',
            },
            failures,
          );
        }
        f.store.close();
      }
    }
    expect(failures, report(failures)).toEqual([]);
  });

  it('on the setup pages, before and after setup', async () => {
    const failures: Failure[] = [];
    const store = await SqliteStore.open(':memory:');
    const lines: string[] = [];
    const server = await createServer({
      store,
      config: { environment: {}, clientPolicy: { hosts: [], redirectDomains: [] } as never },
      version: '0.0.0-test',
      createPlacer: () => placer,
      checkModel: async (model) => ({ model }),
      log: (line) => lines.push(line),
    });
    await server.announce(BASE);
    const code = (lines.find((line) => line.startsWith('Setup code: ')) ?? '').slice(12);
    const target = {
      request: (input: string, init?: RequestInit) => server.fetch(new Request(input, init)),
    };
    const headers = {
      'sec-fetch-site': 'same-origin',
      origin: BASE,
      'content-type': 'application/x-www-form-urlencoded',
    };
    for (const value of ODD) {
      for (const withCode of [code, value]) {
        const fields = Object.fromEntries(FIELDS.map((name) => [name, value]));
        fields.code = withCode;
        await send(
          target,
          'POST',
          '/setup',
          { headers, body: new URLSearchParams(fields).toString() },
          failures,
        );
        await send(
          target,
          'GET',
          `/setup?code=${encodeURIComponent(withCode)}`,
          { headers },
          failures,
        );
      }
    }
    // A real setup, as a browser sends it, then every odd value again.
    const key = await derivePasswordKey
      .call(undefined, PASSWORD, 'priya@smith-family')
      .catch(() => '');
    const real = new URLSearchParams({
      code,
      serverName: 'smith-family',
      publicUrl: '',
      provider: 'openai',
      model: '',
      apiKey: 'sk-test',
      baseUrl: '',
      displayName: 'Priya',
      handle: 'priya',
      password: key || PASSWORD,
      confirm: key || PASSWORD,
    });
    await send(target, 'POST', '/setup', { headers, body: real.toString() }, failures);
    for (const value of ODD) {
      const fields = Object.fromEntries(FIELDS.map((name) => [name, value]));
      await send(
        target,
        'POST',
        '/setup',
        { headers, body: new URLSearchParams(fields).toString() },
        failures,
      );
    }
    store.close();
    expect(failures, report(failures)).toEqual([]);
  });

  it('on a full assistant connection whose every step is sent odd values', async () => {
    const failures: Failure[] = [];
    const f = await family();
    const verifier = 'verifier-'.repeat(6);
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const registered = await f.app.request(`${BASE}/oauth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Claude',
        redirect_uris: [CLAUDE_REDIRECT],
        token_endpoint_auth_method: 'none',
      }),
    });
    const clientId = ((await registered.json()) as { client_id?: string }).client_id ?? '';
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: CLAUDE_REDIRECT,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 's',
      resource: `${BASE}/mcp`,
    });
    const headers = {
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/x-www-form-urlencoded',
    };
    for (const username of [
      'mom',
      'Mom',
      'mom@home.example',
      'ravi',
      'sunny',
      'nobody',
      '',
      'Priya Sharma',
      'mom@gmail.com',
    ]) {
      for (const password of [
        momKey,
        PASSWORD,
        '',
        'pk1:abc:mom@home.example',
        await derivePasswordKey
          .call(undefined, PASSWORD, `${username}@home.example`)
          .catch(() => 'x'),
      ]) {
        const page = await (await f.app.request(`${BASE}/oauth/authorize?${query}`)).text();
        const request = /name="request" value="([^"]+)"/.exec(page)?.[1] ?? '';
        await send(
          f.app,
          'POST',
          '/oauth/authorize',
          {
            headers,
            body: new URLSearchParams({
              request,
              decision: 'allow',
              username,
              password,
            }).toString(),
          },
          failures,
        );
      }
    }
    f.store.close();
    expect(failures, report(failures)).toEqual([]);
  });
});

describe('no assistant tool call makes a server error', { timeout: 600_000 }, () => {
  it('for every tool, with odd arguments, from a key with and without the member’s own key', async () => {
    const failures: Failure[] = [];
    const f = await family();
    const plainKey = await f.clonaar.issueToken(MOM);
    const headers = (token: string) => ({
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    });
    const rpc = (method: string, params: unknown) =>
      JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
    const listed = await f.app.request(`${BASE}/mcp`, {
      method: 'POST',
      headers: headers(f.memberKey),
      body: rpc('tools/list', {}),
    });
    const text = await listed.text();
    const names = [
      ...new Set([...text.matchAll(/"name":"([a-z_]+)"/g)].map((match) => match[1] ?? '')),
    ];
    expect(names.length).toBeGreaterThan(3);
    const values: unknown[] = [...ODD, null, 5, [], {}, ['a', 7, null], ODD];
    for (const token of [f.memberKey, plainKey]) {
      for (const name of names) {
        for (const value of values) {
          const args = Object.fromEntries(
            ['statements', 'question', 'person', 'placement', 'about', 'limit', 'name'].map(
              (key) => [key, value],
            ),
          );
          await send(
            f.app,
            'POST',
            '/mcp',
            { headers: headers(token), body: rpc('tools/call', { name, arguments: args }) },
            failures,
          );
        }
      }
    }
    f.store.close();
    expect(failures, report(failures)).toEqual([]);
  });
});
