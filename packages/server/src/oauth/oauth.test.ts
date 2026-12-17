import { createHash } from 'node:crypto';
import { createClonaarMemory, type Placer } from '@clonaar/core';
import { SqliteStore } from '@clonaar/store-sqlite';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';

const BASE = 'https://clonaar.example';
const ADMIN = 'a'.repeat(40);
const CLAUDE = 'https://claude.ai/oauth/mcp-oauth-client-metadata';
const CLAUDE_REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'verifier-'.repeat(6);
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');

const placer: Placer = {
  placeMany: async (statements) => statements.map(() => ({ placement: 'shared', reasons: [] })),
};

/** Client documents served by the fake network; anything else fails like a refused fetch. */
let documents: Record<string, unknown>;
let fetched: string[];
let store: SqliteStore;
let app: ReturnType<typeof createApp>;
let momKey: string;

const fakeFetch = (async (input: string | URL | Request) => {
  const url = String(input);
  fetched.push(url);
  const document = documents[url];
  return document
    ? new Response(JSON.stringify(document), { headers: { 'content-type': 'application/json' } })
    : new Response('blocked', { status: 403 });
}) as typeof fetch;

beforeEach(async () => {
  documents = {
    [CLAUDE]: {
      client_id: CLAUDE,
      client_name: 'Totally Claude',
      redirect_uris: [CLAUDE_REDIRECT],
    },
  };
  fetched = [];
  store = await SqliteStore.open(':memory:');
  const clonaar = createClonaarMemory({ store, placer, serverName: 'home.example' });
  app = createApp({ clonaar, adminToken: ADMIN, publicUrl: BASE, fetch: fakeFetch });
  await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
  momKey = await clonaar.issueToken('mom@home.example' as never);
});

afterEach(() => store.close());

function authorizeUrl(overrides: Record<string, string | undefined> = {}) {
  const params = {
    response_type: 'code',
    client_id: CLAUDE,
    redirect_uri: CLAUDE_REDIRECT,
    code_challenge: CHALLENGE,
    code_challenge_method: 'S256',
    state: 'state-123',
    resource: `${BASE}/mcp`,
    ...overrides,
  };
  const query = new URLSearchParams(
    Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  return `/oauth/authorize?${query}`;
}

async function openPage(url = authorizeUrl()) {
  const response = await app.request(url);
  const html = await response.text();
  const requestId = /name="request" value="([^"]+)"/.exec(html)?.[1] ?? '';
  return { response, html, requestId };
}

function submit(fields: Record<string, string>) {
  return app.request('/oauth/authorize', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });
}

function token(fields: Record<string, string>) {
  return app.request('/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });
}

/** Signs Mom in as Claude and returns the tokens. */
async function signIn() {
  const { requestId } = await openPage();
  const allowed = await submit({ request: requestId, decision: 'allow', key: momKey });
  const code = new URL(allowed.headers.get('location') ?? '').searchParams.get('code') ?? '';
  const response = await token({
    grant_type: 'authorization_code',
    code,
    client_id: CLAUDE,
    redirect_uri: CLAUDE_REDIRECT,
    code_verifier: VERIFIER,
    resource: `${BASE}/mcp`,
  });
  return (await response.json()) as Record<string, string>;
}

function redirectParams(response: Response) {
  expect(response.status).toBe(302);
  const location = new URL(response.headers.get('location') ?? '');
  return { origin: `${location.origin}${location.pathname}`, params: location.searchParams };
}

describe('discovery', () => {
  it('points an unauthenticated MCP client to the sign-in metadata', async () => {
    const response = await app.request('/mcp', { method: 'POST' });

    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toBe(
      `Bearer realm="clonaar-memory", resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp"`,
    );
  });

  it('publishes the resource and authorization server metadata', async () => {
    const resource = await (await app.request('/.well-known/oauth-protected-resource/mcp')).json();
    expect(resource).toMatchObject({ resource: `${BASE}/mcp`, authorization_servers: [BASE] });

    const server = await (await app.request('/.well-known/oauth-authorization-server')).json();
    expect(server).toMatchObject({
      issuer: BASE,
      authorization_endpoint: `${BASE}/oauth/authorize`,
      token_endpoint: `${BASE}/oauth/token`,
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      client_id_metadata_document_supported: true,
    });
  });

  it('offers no sign-in when no public URL is configured', async () => {
    const clonaar = createClonaarMemory({ store, placer, serverName: 'home.example' });
    const closed = createApp({ clonaar, adminToken: ADMIN });

    expect((await closed.request('/.well-known/oauth-authorization-server')).status).toBe(404);
    const response = await closed.request('/mcp', { method: 'POST' });
    expect(response.headers.get('www-authenticate')).toBe('Bearer realm="clonaar-memory"');
  });
});

describe('the sign-in page', () => {
  it('names the assistant from the server list, not its own claim, and cannot be framed', async () => {
    const { response, html } = await openPage();

    expect(response.status).toBe(200);
    expect(html).toContain('Connect Claude to your server');
    expect(html).not.toContain('Totally Claude');
    expect(html).toContain('<strong>claude.ai</strong>');
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('signs in with the member key and returns a code with state and issuer', async () => {
    const { requestId } = await openPage();

    const wrong = await submit({ request: requestId, decision: 'allow', key: 'cmk_wrong' });
    expect(wrong.status).toBe(401);
    expect(await wrong.text()).toContain('That access key is not valid.');

    const { origin, params } = redirectParams(
      await submit({ request: requestId, decision: 'allow', key: momKey }),
    );
    expect(origin).toBe(CLAUDE_REDIRECT);
    expect(params.get('code')).toBeTruthy();
    expect(params.get('state')).toBe('state-123');
    expect(params.get('iss')).toBe(BASE);

    const again = await submit({ request: requestId, decision: 'allow', key: momKey });
    expect(again.status).toBe(400);
  });

  it('signs in with a username and password', { timeout: 30_000 }, async () => {
    const clonaar = createClonaarMemory({ store, placer, serverName: 'home.example' });
    await clonaar.accounts.setPassword('mom@home.example' as never, 'tomatoes grow in june');
    const { requestId, html } = await openPage();
    expect(html).toContain('name="username"');

    const wrong = await submit({
      request: requestId,
      decision: 'allow',
      username: 'mom',
      password: 'not the password',
    });
    expect(wrong.status).toBe(401);
    const page = await wrong.text();
    expect(page).toContain('That username and password do not match.');
    // The username stays filled in; the password does not.
    expect(page).toContain('value="mom"');

    const { params } = redirectParams(
      await submit({
        request: requestId,
        decision: 'allow',
        username: 'mom',
        password: 'tomatoes grow in june',
      }),
    );
    expect(params.get('code')).toBeTruthy();
  });

  it('sends the member back with access_denied when they cancel', async () => {
    const { requestId } = await openPage();

    const { params } = redirectParams(await submit({ request: requestId, decision: 'deny' }));

    expect(params.get('error')).toBe('access_denied');
    expect(params.get('code')).toBeNull();
  });

  it('shows an error and never redirects for an unknown client or redirect URI', async () => {
    for (const url of [
      authorizeUrl({ client_id: 'https://evil.example/client.json' }),
      authorizeUrl({ redirect_uri: 'https://evil.example/callback' }),
      authorizeUrl({ client_id: 'not-registered' }),
    ]) {
      const response = await app.request(url);
      expect(response.status).toBe(400);
      expect(response.headers.get('location')).toBeNull();
    }
    expect(fetched).not.toContain('https://evil.example/client.json');
  });

  it('takes Muse by the client id a person types, and only with Meta’s own address', async () => {
    const muse = 'https://agent.meta.ai/api/hatch/oauth/callback';
    const { response, html, requestId } = await openPage(
      authorizeUrl({ client_id: 'muse', redirect_uri: muse }),
    );
    expect(response.status).toBe(200);
    expect(html).toContain('Connect Muse to your server');
    const { origin, params } = redirectParams(
      await submit({ request: requestId, decision: 'allow', key: momKey }),
    );
    expect(origin).toBe(muse);
    const tokens = await token({
      grant_type: 'authorization_code',
      code: params.get('code') ?? '',
      client_id: 'muse',
      redirect_uri: muse,
      code_verifier: VERIFIER,
      resource: `${BASE}/mcp`,
    });
    expect(tokens.status).toBe(200);
    // The code can never go anywhere else.
    const elsewhere = await app.request(
      authorizeUrl({ client_id: 'muse', redirect_uri: 'https://evil.example/callback' }),
    );
    expect(elsewhere.status).toBe(400);
    expect(elsewhere.headers.get('location')).toBeNull();
  });

  it('refuses a client document that names another client', async () => {
    documents[CLAUDE] = { client_id: 'https://claude.ai/other', redirect_uris: [CLAUDE_REDIRECT] };

    expect((await app.request(authorizeUrl())).status).toBe(400);
  });

  it('falls back to the known document when the live one cannot be read', async () => {
    documents = {};

    const { response } = await openPage();

    expect(response.status).toBe(200);
    expect(fetched).toEqual([CLAUDE]);
  });

  it('redirects with an error for a request without PKCE S256 or for another resource', async () => {
    const cases: Array<[Record<string, string | undefined>, string]> = [
      [{ code_challenge: undefined }, 'invalid_request'],
      [{ code_challenge_method: 'plain' }, 'invalid_request'],
      [{ response_type: 'token' }, 'unsupported_response_type'],
      [{ resource: 'https://other.example/mcp' }, 'invalid_target'],
    ];
    for (const [overrides, error] of cases) {
      const { params } = redirectParams(await app.request(authorizeUrl(overrides)));
      expect(params.get('error')).toBe(error);
      expect(params.get('state')).toBe('state-123');
    }
  });

  it('warns when the code goes to a program on this computer', async () => {
    const local = 'https://claude.ai/oauth/claude-code-client-metadata';
    documents[local] = { client_id: local, redirect_uris: ['http://localhost/callback'] };

    const { html } = await openPage(
      authorizeUrl({ client_id: local, redirect_uri: 'http://localhost:53682/callback' }),
    );

    expect(html).toContain('a program on this computer');
  });
});

describe('tokens', () => {
  it('connects an assistant end to end and lets the member disconnect it', async () => {
    const tokens = await signIn();
    expect(tokens).toMatchObject({ token_type: 'Bearer', expires_in: 3600 });

    const client = new Client({ name: 'claude', version: '0.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
        fetch: (input, init) => app.request(String(input), init),
        requestInit: { headers: { authorization: `Bearer ${tokens.access_token}` } },
      }),
    );
    expect((await client.listTools()).tools.length).toBeGreaterThan(0);
    await client.callTool({ name: 'save_memories', arguments: { statements: ['Loves jazz'] } });
    const [saved] = await store.listMemories('mom@home.example' as never);
    expect(saved?.savedVia).toEqual({ kind: 'assistant', name: 'Claude' });

    const api = await app.request('/v1/me', {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    expect(api.status).toBe(401);

    const listed = await app.request('/v1/connections', {
      headers: { authorization: `Bearer ${momKey}` },
    });
    const { connections } = (await listed.json()) as { connections: Array<{ id: string }> };
    expect(connections).toEqual([expect.objectContaining({ client: 'Claude', clientId: CLAUDE })]);

    await app.request(`/v1/connections/${connections[0]?.id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${momKey}` },
    });
    const after = await app.request('/mcp', {
      method: 'POST',
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    expect(after.status).toBe(401);
  });

  it('refreshes, and revokes through the revocation endpoint', async () => {
    const first = await signIn();

    const refreshed = await token({
      grant_type: 'refresh_token',
      refresh_token: first.refresh_token ?? '',
      client_id: CLAUDE,
    });
    expect(refreshed.status).toBe(200);
    const second = (await refreshed.json()) as Record<string, string>;
    expect(refreshed.headers.get('cache-control')).toBe('no-store');

    const revoked = await app.request('/oauth/revoke', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: second.access_token ?? '' }).toString(),
    });
    expect(revoked.status).toBe(200);
    const after = await app.request('/mcp', {
      method: 'POST',
      headers: { authorization: `Bearer ${second.access_token}` },
    });
    expect(after.status).toBe(401);
  });

  it('answers bad grants with OAuth errors', async () => {
    const bad = await token({
      grant_type: 'authorization_code',
      code: 'nope',
      client_id: CLAUDE,
      redirect_uri: CLAUDE_REDIRECT,
      code_verifier: VERIFIER,
    });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: 'invalid_grant' });

    expect(await (await token({ grant_type: 'password' })).json()).toMatchObject({
      error: 'unsupported_grant_type',
    });
    expect(await (await token({ grant_type: 'authorization_code' })).json()).toMatchObject({
      error: 'invalid_request',
    });
  });
});

describe('client registration', () => {
  function register(body: unknown) {
    return app.request('/oauth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  it('registers a client whose redirect URIs belong to an accepted assistant', async () => {
    const gemini = 'https://oauth-redirect.googleusercontent.com/r/project_custom-mcp-1';
    const response = await register({ client_name: 'Anything', redirect_uris: [gemini] });

    expect(response.status).toBe(201);
    const client = (await response.json()) as { client_id: string; client_name: string };
    expect(client.client_name).toBe('Gemini');

    const { html } = await openPage(
      authorizeUrl({ client_id: client.client_id, redirect_uri: gemini }),
    );
    expect(html).toContain('Connect Gemini to your server');
  });

  it('refuses redirect URIs anywhere else', async () => {
    for (const uris of [
      ['https://evil.example/callback'],
      ['http://chatgpt.com/callback'],
      ['https://storage.googleusercontent.com/someone/file'],
      ['https://chatgpt.com/a', 'https://evil.example/b'],
    ]) {
      expect((await register({ redirect_uris: uris })).status).toBe(400);
    }
    expect((await register({ redirect_uris: [] })).status).toBe(400);
  });
});
