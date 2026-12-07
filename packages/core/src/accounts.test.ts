import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryStore } from './__tests__/memory-store.js';
import { SIGN_IN_LINK_TTL } from './accounts.js';
import { type Atrium, createAtrium } from './atrium.js';
import { AtriumError } from './errors.js';
import { hashPassword, passwordProblem, verifyPassword } from './passwords.js';
import type { PersonId } from './person-id.js';

const MOM = 'mom@home.example' as PersonId;
const RAVI = 'ravi@home.example' as PersonId;
const PASSWORD = 'tomatoes in the garden';

let store: InMemoryStore;
let atrium: Atrium;
let clock: number;

beforeEach(async () => {
  store = new InMemoryStore();
  clock = Date.parse('2026-12-01T00:00:00Z');
  atrium = createAtrium({
    store,
    placer: { placeMany: async (s) => s.map(() => ({ placement: 'shared', reasons: [] })) },
    serverName: 'home.example',
    now: () => new Date(clock),
  });
  await atrium.addMember({ handle: 'mom', displayName: 'Mom', admin: true });
  await atrium.addMember({ handle: 'ravi', displayName: 'Ravi' });
});

async function failure(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(AtriumError);
  return error as AtriumError;
}

describe('passwords', { timeout: 30_000 }, () => {
  it('are stored as salted scrypt hashes that verify only the same password', async () => {
    const stored = await hashPassword(PASSWORD);
    expect(stored).toMatch(/^scrypt\$15\$8\$3\$[\w-]+\$[\w-]+$/);
    expect(stored).not.toContain(PASSWORD);
    expect(await hashPassword(PASSWORD)).not.toBe(stored);
    expect(await verifyPassword(PASSWORD, stored)).toBe(true);
    expect(await verifyPassword(`${PASSWORD}!`, stored)).toBe(false);
    expect(await verifyPassword(PASSWORD, 'scrypt$99$8$3$a$b')).toBe(false);
    expect(await verifyPassword(PASSWORD, 'not a hash')).toBe(false);
  });

  it('must be long enough and not the username', () => {
    expect(passwordProblem('short')).toMatch(/at least 12/);
    expect(passwordProblem('x'.repeat(201))).toMatch(/at most 200/);
    expect(passwordProblem('grandmother1', 'grandmother1@home.example')).toMatch(/username/);
    expect(passwordProblem(PASSWORD, 'mom@home.example')).toBeUndefined();
  });
});

describe('signing in', { timeout: 30_000 }, () => {
  it('accepts the username, or the full address, with the password', async () => {
    await atrium.accounts.setPassword(MOM, PASSWORD);
    expect(await atrium.accounts.signIn({ username: 'mom', password: PASSWORD })).toBe(MOM);
    expect(
      await atrium.accounts.signIn({ username: ' Mom@Home.Example ', password: PASSWORD }),
    ).toBe(MOM);
  });

  it('gives the same answer for a wrong password, an unknown username and no password yet', async () => {
    await atrium.accounts.setPassword(MOM, PASSWORD);
    const answers = await Promise.all([
      failure(atrium.accounts.signIn({ username: 'mom', password: 'wrong password here' })),
      failure(atrium.accounts.signIn({ username: 'nobody', password: PASSWORD })),
      failure(atrium.accounts.signIn({ username: 'ravi', password: PASSWORD })),
      failure(atrium.accounts.signIn({ username: '!!', password: PASSWORD })),
    ]);
    for (const answer of answers) {
      expect(answer.code).toBe('forbidden');
      expect(answer.message).toBe('That username and password do not match.');
    }
  });

  it('accepts an access key instead', async () => {
    const key = await atrium.issueToken(RAVI);
    expect(await atrium.accounts.signIn({ key })).toBe(RAVI);
    expect((await failure(atrium.accounts.signIn({ key: 'atr_wrong' }))).code).toBe('forbidden');
  });

  it('locks a username after five wrong passwords, for longer each time', async () => {
    await atrium.accounts.setPassword(MOM, PASSWORD);
    const attempt = (password: string) => atrium.accounts.signIn({ username: 'mom', password });
    for (let i = 0; i < 5; i += 1) {
      expect((await failure(attempt('wrong password here'))).code).toBe('forbidden');
    }
    const locked = await failure(attempt(PASSWORD));
    expect(locked.code).toBe('rate_limited');
    expect(locked.message).toBe('Too many tries. Try again in a minute.');

    clock += 30_000;
    expect((await failure(attempt('wrong password here'))).code).toBe('forbidden');
    const longer = await failure(attempt(PASSWORD));
    expect(longer.code).toBe('rate_limited');
    clock += 30_000;
    expect((await failure(attempt(PASSWORD))).code).toBe('rate_limited');

    clock += 30_000;
    expect(await attempt(PASSWORD)).toBe(MOM);
    // A success clears the count.
    expect((await failure(attempt('wrong password here'))).code).toBe('forbidden');
    expect(await attempt(PASSWORD)).toBe(MOM);
  });

  it('locks unknown usernames the same way, without affecting real ones', async () => {
    await atrium.accounts.setPassword(MOM, PASSWORD);
    for (let i = 0; i < 5; i += 1) {
      await failure(atrium.accounts.signIn({ username: 'nobody', password: PASSWORD }));
    }
    expect(
      (await failure(atrium.accounts.signIn({ username: 'nobody', password: PASSWORD }))).code,
    ).toBe('rate_limited');
    expect(await atrium.accounts.signIn({ username: 'mom', password: PASSWORD })).toBe(MOM);
  });
});

describe('changing a password', { timeout: 30_000 }, () => {
  it('needs the current one once there is one', async () => {
    await atrium.accounts.changePassword(RAVI, undefined, PASSWORD);
    expect(await atrium.accounts.hasPassword(RAVI)).toBe(true);
    expect(
      (await failure(atrium.accounts.changePassword(RAVI, undefined, 'a brand new password'))).code,
    ).toBe('forbidden');
    expect(
      (await failure(atrium.accounts.changePassword(RAVI, 'not it at all', 'a brand new password')))
        .code,
    ).toBe('forbidden');
    await atrium.accounts.changePassword(RAVI, PASSWORD, 'a brand new password');
    expect(
      await atrium.accounts.signIn({ username: 'ravi', password: 'a brand new password' }),
    ).toBe(RAVI);
  });

  it('refuses a password that breaks the rules', async () => {
    expect((await failure(atrium.accounts.changePassword(RAVI, undefined, 'short'))).code).toBe(
      'invalid',
    );
    expect(
      (await failure(atrium.accounts.changePassword(RAVI, undefined, 'ravi@home.example'))).code,
    ).toBe('invalid');
  });
});

describe('sign-in links', { timeout: 30_000 }, () => {
  it('let a member choose a password once, and are stored only as a hash', async () => {
    const { token, expiresAt } = await atrium.accounts.createLink(RAVI);
    expect(token).toMatch(/^atl_[\w-]{43}$/);
    expect(expiresAt.getTime()).toBe(clock + SIGN_IN_LINK_TTL);
    expect([...store.links.keys()]).not.toContain(token);

    expect((await atrium.accounts.peekLink(token))?.id).toBe(RAVI);
    expect(await atrium.accounts.useLink(token, PASSWORD)).toBe(RAVI);
    expect(await atrium.accounts.signIn({ username: 'ravi', password: PASSWORD })).toBe(RAVI);

    expect(await atrium.accounts.peekLink(token)).toBeUndefined();
    expect((await failure(atrium.accounts.useLink(token, 'another password'))).code).toBe(
      'not_found',
    );
  });

  it('stay unused when the password is refused, so the member can try again', async () => {
    const { token } = await atrium.accounts.createLink(RAVI);
    expect((await failure(atrium.accounts.useLink(token, 'short'))).code).toBe('invalid');
    expect(await atrium.accounts.useLink(token, PASSWORD)).toBe(RAVI);
  });

  it('expire after seven days', async () => {
    const { token } = await atrium.accounts.createLink(RAVI);
    clock += SIGN_IN_LINK_TTL;
    expect(await atrium.accounts.peekLink(token)).toBeUndefined();
    expect((await failure(atrium.accounts.useLink(token, PASSWORD))).code).toBe('not_found');
  });

  it('replace the earlier link for the same member', async () => {
    const first = await atrium.accounts.createLink(RAVI);
    const second = await atrium.accounts.createLink(RAVI);
    expect(await atrium.accounts.peekLink(first.token)).toBeUndefined();
    expect((await atrium.accounts.peekLink(second.token))?.id).toBe(RAVI);
  });

  it('reset a forgotten password and end the member’s web sessions', async () => {
    await atrium.accounts.setPassword(RAVI, PASSWORD);
    const session = await atrium.sessions.startFor(RAVI);
    const { token } = await atrium.accounts.createLink(RAVI);
    await atrium.accounts.useLink(token, 'a brand new password');
    expect(await atrium.sessions.authenticate(session.token)).toBeUndefined();
    expect(
      (await failure(atrium.accounts.signIn({ username: 'ravi', password: PASSWORD }))).code,
    ).toBe('forbidden');
  });

  it('do not work with anything that is not a link', async () => {
    expect(await atrium.accounts.peekLink('atr_something')).toBeUndefined();
    expect(await atrium.accounts.peekLink('')).toBeUndefined();
  });
});

describe('administrators and members', { timeout: 30_000 }, () => {
  it('show whether each member can sign in yet', async () => {
    await atrium.accounts.setPassword(MOM, PASSWORD);
    const { expiresAt } = await atrium.accounts.createLink(RAVI);
    const accounts = await atrium.listAccounts();
    expect(accounts.find((a) => a.member.id === MOM)).toMatchObject({
      hasPassword: true,
      linkExpiresAt: undefined,
    });
    expect(accounts.find((a) => a.member.id === RAVI)).toMatchObject({
      hasPassword: false,
      linkExpiresAt: expiresAt,
    });
  });

  it('always keep one administrator', async () => {
    expect((await failure(atrium.setAdmin(MOM, false))).code).toBe('forbidden');
    expect((await failure(atrium.removeMember(MOM))).code).toBe('forbidden');
    await atrium.setAdmin(RAVI, true);
    expect((await atrium.getMember(RAVI)).admin).toBe(true);
    await atrium.setAdmin(MOM, false);
    expect((await atrium.getMember(MOM)).admin).toBe(false);
    expect((await failure(atrium.removeMember(RAVI))).code).toBe('forbidden');
  });

  it('remove a member with everything that is theirs', async () => {
    await atrium.remember(RAVI, ['Plays cricket']);
    await atrium.requestAccess(RAVI, 'mom');
    await atrium.approve(MOM, 'ravi');
    await atrium.issueToken(RAVI);
    await atrium.removeMember(RAVI);
    expect((await failure(atrium.getMember(RAVI))).code).toBe('not_found');
    expect(await atrium.listMemories(RAVI)).toEqual([]);
    expect((await atrium.accessOverview(MOM)).viewers).toEqual([]);
    expect(await atrium.countKeys(RAVI)).toBe(0);
  });

  it('revoke keys without signing the member out of the web page', async () => {
    await atrium.issueToken(RAVI);
    await atrium.issueToken(RAVI);
    const session = await atrium.sessions.startFor(RAVI);
    expect(await atrium.countKeys(RAVI)).toBe(2);
    expect(await atrium.revokeKeys(RAVI)).toBe(2);
    expect(await atrium.countKeys(RAVI)).toBe(0);
    expect(await atrium.sessions.authenticate(session.token)).toBe(RAVI);
  });
});
