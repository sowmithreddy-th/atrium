import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryStore } from './__tests__/memory-store.js';
import { type ClonaarMemory, createClonaarMemory } from './clonaar-memory.js';
import { type AuthorizationRequest, CONNECTION_TTL, challengeOf } from './connections.js';
import { ClonaarMemoryError } from './errors.js';
import type { PersonId } from './person-id.js';

const RESOURCE = 'https://clonaar.example/mcp';
const VERIFIER = 'v'.repeat(43);
const MOM = 'mom@home.example' as PersonId;
const RAVI = 'ravi@home.example' as PersonId;

const request: AuthorizationRequest = {
  clientId: 'https://chatgpt.com/oauth/client.json',
  clientName: 'ChatGPT',
  redirectUri: 'https://chatgpt.com/connector_platform_oauth_redirect',
  codeChallenge: challengeOf(VERIFIER),
  resource: RESOURCE,
  state: 'xyz',
};

let store: InMemoryStore;
let clonaar: ClonaarMemory;
let clock: number;
let momToken: string;

beforeEach(async () => {
  store = new InMemoryStore();
  clock = Date.parse('2026-12-01T00:00:00Z');
  clonaar = createClonaarMemory({
    store,
    placer: { placeMany: async (s) => s.map(() => ({ placement: 'shared', reasons: [] })) },
    serverName: 'home.example',
    now: () => new Date(clock),
  });
  await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
  momToken = await clonaar.issueToken(MOM);
});

async function code() {
  const id = await clonaar.connections.begin(request);
  return (await clonaar.connections.approve(id, { key: momToken })).code;
}

async function tokens() {
  return clonaar.connections.exchangeCode({
    code: await code(),
    clientId: request.clientId,
    redirectUri: request.redirectUri,
    codeVerifier: VERIFIER,
    resource: RESOURCE,
  });
}

async function failure(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ClonaarMemoryError);
  return (error as ClonaarMemoryError).code;
}

describe('signing in', () => {
  it('keeps the request until the member answers, and only once', async () => {
    const id = await clonaar.connections.begin(request);

    expect(await clonaar.connections.pending(id)).toEqual(request);
    expect(await failure(clonaar.connections.approve(id, { key: 'atr_wrong' }))).toBe('forbidden');
    expect(await clonaar.connections.pending(id)).toEqual(request);

    const approved = await clonaar.connections.approve(id, { key: momToken });
    expect(approved.request).toEqual(request);
    expect(await clonaar.connections.pending(id)).toBeUndefined();
    expect(await failure(clonaar.connections.approve(id, { key: momToken }))).toBe('not_found');
  });

  it('lets the member decline', async () => {
    const id = await clonaar.connections.begin(request);

    expect(await clonaar.connections.deny(id)).toEqual(request);
    expect(await clonaar.connections.deny(id)).toBeUndefined();
  });

  it('expires an unanswered request', async () => {
    const id = await clonaar.connections.begin(request);
    clock += CONNECTION_TTL.request + 1;

    expect(await clonaar.connections.pending(id)).toBeUndefined();
  });
});

describe('exchanging the code', () => {
  it('issues tokens that act for the member at this resource only', async () => {
    const issued = await tokens();

    expect(issued.expiresIn).toBe(3600);
    expect(await clonaar.connections.authenticate(issued.accessToken, RESOURCE)).toBe(
      'mom@home.example',
    );
    expect(await clonaar.connections.authenticate(issued.accessToken, 'https://other/mcp')).toBe(
      undefined,
    );
    expect(await clonaar.authenticate(issued.accessToken)).toBeUndefined();
    expect(await clonaar.connections.list(MOM)).toEqual([
      expect.objectContaining({ clientName: 'ChatGPT', clientId: request.clientId }),
    ]);
  });

  it('refuses a wrong verifier, client, redirect or resource', async () => {
    const base = {
      clientId: request.clientId,
      redirectUri: request.redirectUri,
      codeVerifier: VERIFIER,
      resource: RESOURCE,
    };
    for (const change of [
      { codeVerifier: 'w'.repeat(43) },
      { codeVerifier: 'short' },
      { clientId: 'https://claude.ai/oauth/client' },
      { redirectUri: 'https://evil.example/callback' },
      { resource: 'https://other.example/mcp' },
    ]) {
      const attempt = clonaar.connections.exchangeCode({ ...base, ...change, code: await code() });
      expect(await failure(attempt)).toBe('invalid');
    }
    expect(store.connections.size).toBe(0);
  });

  it('refuses an expired code', async () => {
    const issued = await code();
    clock += CONNECTION_TTL.code + 1;

    const attempt = clonaar.connections.exchangeCode({
      code: issued,
      clientId: request.clientId,
      redirectUri: request.redirectUri,
      codeVerifier: VERIFIER,
    });
    expect(await failure(attempt)).toBe('invalid');
  });

  it('ends the connection when a code is used twice', async () => {
    const issued = await code();
    const input = {
      code: issued,
      clientId: request.clientId,
      redirectUri: request.redirectUri,
      codeVerifier: VERIFIER,
    };
    const first = await clonaar.connections.exchangeCode(input);

    expect(await failure(clonaar.connections.exchangeCode(input))).toBe('invalid');
    expect(await clonaar.connections.authenticate(first.accessToken, RESOURCE)).toBeUndefined();
  });
});

describe('refreshing', () => {
  it('rotates tokens', async () => {
    const first = await tokens();

    const second = await clonaar.connections.refresh({
      refreshToken: first.refreshToken,
      clientId: request.clientId,
    });

    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(await clonaar.connections.authenticate(second.accessToken, RESOURCE)).toBe(
      'mom@home.example',
    );
  });

  it('ends the connection when a refresh token is used twice', async () => {
    const first = await tokens();
    const second = await clonaar.connections.refresh({
      refreshToken: first.refreshToken,
      clientId: request.clientId,
    });

    const replay = clonaar.connections.refresh({
      refreshToken: first.refreshToken,
      clientId: request.clientId,
    });

    expect(await failure(replay)).toBe('invalid');
    expect(await clonaar.connections.authenticate(second.accessToken, RESOURCE)).toBeUndefined();
    expect(store.connections.size).toBe(0);
  });

  it('refuses another client and an expired access token', async () => {
    const first = await tokens();

    const other = clonaar.connections.refresh({
      refreshToken: first.refreshToken,
      clientId: 'someone-else',
    });
    expect(await failure(other)).toBe('invalid');

    const fresh = await tokens();
    clock += CONNECTION_TTL.access + 1;
    expect(await clonaar.connections.authenticate(fresh.accessToken, RESOURCE)).toBeUndefined();
  });
});

describe('disconnecting', () => {
  it('revokes by token, by the member, and when the member is signed out', async () => {
    const byToken = await tokens();
    await clonaar.connections.revoke(byToken.refreshToken);
    expect(await clonaar.connections.authenticate(byToken.accessToken, RESOURCE)).toBeUndefined();

    const byMember = await tokens();
    const [connection] = await clonaar.connections.list(MOM);
    await clonaar.connections.remove(MOM, connection?.id ?? '');
    expect(await clonaar.connections.authenticate(byMember.accessToken, RESOURCE)).toBeUndefined();

    const bySignOut = await tokens();
    expect(await clonaar.revokeTokens(MOM)).toBe(2);
    expect(await clonaar.connections.authenticate(bySignOut.accessToken, RESOURCE)).toBeUndefined();
  });

  it("does not let a member remove someone else's connection", async () => {
    await tokens();
    await clonaar.addMember({ handle: 'ravi', displayName: 'Ravi' });
    const [connection] = await clonaar.connections.list(MOM);

    const attempt = clonaar.connections.remove(RAVI, connection?.id ?? '');
    expect(await failure(attempt)).toBe('not_found');
  });
});
