import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryStore } from './__tests__/memory-store.js';
import { type ClonaarMemory, createClonaarMemory } from './clonaar-memory.js';
import type { PersonId } from './person-id.js';
import { SESSION_TTL } from './sessions.js';

const MOM = 'mom@home.example' as PersonId;
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

let store: InMemoryStore;
let clonaar: ClonaarMemory;
let clock: number;
let momKey: string;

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
  momKey = await clonaar.issueToken(MOM);
});

async function start() {
  const session = await clonaar.sessions.start(momKey);
  if (!session) {
    throw new Error('The key did not start a session.');
  }
  return session;
}

describe('web sessions', () => {
  it('start with a member key and store only a hash of the session token', async () => {
    const session = await start();

    expect(session.member).toBe(MOM);
    expect(session.token).toMatch(/^cms_/);
    expect(session.expiresAt).toEqual(new Date(clock + SESSION_TTL.idle));
    await expect(clonaar.sessions.authenticate(session.token)).resolves.toBe(MOM);
    const [stored] = store.webSessions.values();
    expect(stored?.hash).not.toContain(session.token);
  });

  it('do not start with a wrong key, a session token or anything else', async () => {
    const session = await start();

    await expect(clonaar.sessions.start('cmk_wrong')).resolves.toBeUndefined();
    await expect(clonaar.sessions.start(session.token)).resolves.toBeUndefined();
    await expect(clonaar.sessions.start('')).resolves.toBeUndefined();
  });

  it('are not accepted where a member key is, nor a key where a session is', async () => {
    const session = await start();

    await expect(clonaar.authenticate(session.token)).resolves.toBeUndefined();
    await expect(clonaar.sessions.authenticate(momKey)).resolves.toBeUndefined();
  });

  it('end after a week without use', async () => {
    const session = await start();

    clock += SESSION_TTL.idle - 1;
    await expect(clonaar.sessions.authenticate(session.token)).resolves.toBe(MOM);
    clock += SESSION_TTL.idle;
    await expect(clonaar.sessions.authenticate(session.token)).resolves.toBeUndefined();
    expect(store.webSessions.size).toBe(0);
  });

  it('stay open while used, but never past thirty days', async () => {
    const session = await start();

    for (let day = 1; day < 30; day += 1) {
      clock += DAY;
      await expect(clonaar.sessions.authenticate(session.token)).resolves.toBe(MOM);
    }
    clock += DAY;
    await expect(clonaar.sessions.authenticate(session.token)).resolves.toBeUndefined();
  });

  it('write the last use at most every five minutes', async () => {
    const session = await start();
    const first = [...store.webSessions.values()][0];

    clock += 60_000;
    await clonaar.sessions.authenticate(session.token);
    expect([...store.webSessions.values()][0]).toEqual(first);

    clock += 5 * 60_000;
    await clonaar.sessions.authenticate(session.token);
    expect([...store.webSessions.values()][0]?.lastUsedAt).toEqual(new Date(clock));
  });

  it('end on sign-out, and ending twice is not an error', async () => {
    const session = await start();

    await clonaar.sessions.end(session.token);
    await clonaar.sessions.end(session.token);
    await expect(clonaar.sessions.authenticate(session.token)).resolves.toBeUndefined();
  });

  it('all end when the administrator signs the member out everywhere', async () => {
    const one = await start();
    const two = await start();

    await expect(clonaar.revokeTokens(MOM)).resolves.toBe(3);
    await expect(clonaar.sessions.authenticate(one.token)).resolves.toBeUndefined();
    await expect(clonaar.sessions.authenticate(two.token)).resolves.toBeUndefined();
  });

  it('give each session its own form token, which only that session accepts', async () => {
    const one = await start();
    const two = await start();
    const form = clonaar.sessions.formToken(one.token);

    expect(form).not.toContain(one.token);
    expect(clonaar.sessions.checkFormToken(one.token, form)).toBe(true);
    expect(clonaar.sessions.checkFormToken(two.token, form)).toBe(false);
    expect(clonaar.sessions.checkFormToken(one.token, '')).toBe(false);
  });

  it('clear expired sessions when a new one starts', async () => {
    await start();
    clock += SESSION_TTL.idle + 1;

    await start();

    expect(store.webSessions.size).toBe(1);
  });
});
