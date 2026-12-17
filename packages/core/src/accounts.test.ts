import { pbkdf2Sync, scryptSync } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryStore } from './__tests__/memory-store.js';
import { SIGN_IN_LINK_TTL } from './accounts.js';
import { type ClonaarMemory, createClonaarMemory } from './clonaar-memory.js';
import { ClonaarMemoryError } from './errors.js';
import {
  derivePasswordKey,
  hashPasswordKey,
  passwordProblem,
  verifyPassword,
} from './passwords.js';
import type { PersonId } from './person-id.js';

const MOM = 'mom@home.example' as PersonId;
const RAVI = 'ravi@home.example' as PersonId;
const PASSWORD = 'tomatoes in the garden';

let store: InMemoryStore;
let clonaar: ClonaarMemory;
let clock: number;

beforeEach(async () => {
  store = new InMemoryStore();
  clock = Date.parse('2026-12-01T00:00:00Z');
  clonaar = createClonaarMemory({
    store,
    placer: { placeMany: async (s) => s.map(() => ({ placement: 'shared', reasons: [] })) },
    serverName: 'home.example',
    now: () => new Date(clock),
  });
  await clonaar.addMember({ handle: 'mom', displayName: 'Mom', admin: true });
  await clonaar.addMember({ handle: 'ravi', displayName: 'Ravi' });
});

async function failure(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ClonaarMemoryError);
  return error as ClonaarMemoryError;
}

describe('passwords', { timeout: 30_000 }, () => {
  it('are stored as a salted hash of the password key, which the password or the key verifies', async () => {
    const key = await derivePasswordKey(PASSWORD, MOM);
    expect(key).toMatch(/^pk1:[\w-]{43}:mom@home\.example$/);
    const stored = await hashPasswordKey(key);
    expect(stored).toMatch(/^pk1\$[\w-]+\$[\w-]+$/);
    expect(stored).not.toContain(PASSWORD);
    expect(await hashPasswordKey(key)).not.toBe(stored);
    expect(await verifyPassword(PASSWORD, MOM, stored)).toBe(true);
    expect(await verifyPassword(key, MOM, stored)).toBe(true);
    expect(await verifyPassword(`${PASSWORD}!`, MOM, stored)).toBe(false);
    expect(await verifyPassword(PASSWORD, RAVI, stored)).toBe(false);
    expect(await verifyPassword(key, RAVI, stored)).toBe(false);
    expect(await verifyPassword(PASSWORD, MOM, 'scrypt$99$8$3$a$b')).toBe(false);
    expect(await verifyPassword(PASSWORD, MOM, 'not a hash')).toBe(false);
  });

  it('match the standard PBKDF2-SHA256 result, which any browser computes the same', async () => {
    const expected = pbkdf2Sync(PASSWORD, `clonaar-password:${MOM}`, 600_000, 32, 'sha256');
    expect(await derivePasswordKey(PASSWORD, MOM)).toBe(
      `pk1:${expected.toString('base64url')}:${MOM}`,
    );
  });

  it('accept a key only for the member it was made for', async () => {
    const key = await derivePasswordKey(PASSWORD, MOM);
    expect(passwordProblem(key, MOM)).toBeUndefined();
    expect(passwordProblem(key, RAVI)).toMatch(/went wrong/);
  });

  it('must be long enough and not the username', () => {
    expect(passwordProblem('short')).toMatch(/at least 12/);
    expect(passwordProblem('x'.repeat(201))).toMatch(/at most 200/);
    expect(passwordProblem('grandmother1', 'grandmother1@home.example')).toMatch(/username/);
    expect(passwordProblem(PASSWORD, 'mom@home.example')).toBeUndefined();
    // Spaces between words are fine; one at either end is not.
    expect(passwordProblem('tomatoes grow in june')).toBeUndefined();
    expect(passwordProblem(' tomatoes grow in june')).toMatch(/start or end with a space/);
    expect(passwordProblem('tomatoes grow in june ')).toMatch(/start or end with a space/);
  });
});

describe('signing in', { timeout: 30_000 }, () => {
  it('accepts the password key a page made instead of the password', async () => {
    const key = await derivePasswordKey(PASSWORD, MOM);
    await clonaar.accounts.setPassword(MOM, key);
    expect(await clonaar.accounts.signIn({ username: 'mom', password: PASSWORD })).toBe(MOM);
    expect(await clonaar.accounts.signIn({ username: 'mom', password: key })).toBe(MOM);
    const forRavi = await derivePasswordKey(PASSWORD, RAVI);
    const refused = await failure(clonaar.accounts.signIn({ username: 'mom', password: forRavi }));
    expect(refused.code).toBe('forbidden');
    expect((await failure(clonaar.accounts.setPassword(MOM, forRavi))).code).toBe('invalid');
  });

  it('moves a password an older Clonaar Memory saved to the new form once the password is sent', async () => {
    const salt = Buffer.alloc(16, 7);
    const options = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
    const old = scryptSync(PASSWORD, salt, 32, options);
    const encoded = [salt, old].map((bytes) => bytes.toString('base64url'));
    await store.setPasswordHash(MOM, ['scrypt', 15, 8, 3, ...encoded].join('$'));
    const key = await derivePasswordKey(PASSWORD, MOM);

    const withKey = await failure(clonaar.accounts.signIn({ username: 'mom', password: key }));
    expect(withKey.message).toMatch(/older Clonaar Memory/);
    const wrong = await failure(
      clonaar.accounts.signIn({ username: 'mom', password: 'wrong password here' }),
    );
    expect(wrong.message).toBe('That username and password do not match.');

    expect(await clonaar.accounts.signIn({ username: 'mom', password: PASSWORD })).toBe(MOM);
    expect(await store.getPasswordHash(MOM)).toMatch(/^pk1\$/);
    expect(await clonaar.accounts.signIn({ username: 'mom', password: key })).toBe(MOM);
  });

  it('accepts the username, or the full address, with the password', async () => {
    await clonaar.accounts.setPassword(MOM, PASSWORD);
    expect(await clonaar.accounts.signIn({ username: 'mom', password: PASSWORD })).toBe(MOM);
    expect(
      await clonaar.accounts.signIn({ username: ' Mom@Home.Example ', password: PASSWORD }),
    ).toBe(MOM);
  });

  it('gives the same answer for a wrong password, an unknown username and no password yet', async () => {
    await clonaar.accounts.setPassword(MOM, PASSWORD);
    const answers = await Promise.all([
      failure(clonaar.accounts.signIn({ username: 'mom', password: 'wrong password here' })),
      failure(clonaar.accounts.signIn({ username: 'nobody', password: PASSWORD })),
      failure(clonaar.accounts.signIn({ username: 'ravi', password: PASSWORD })),
      failure(clonaar.accounts.signIn({ username: '!!', password: PASSWORD })),
    ]);
    for (const answer of answers) {
      expect(answer.code).toBe('forbidden');
      expect(answer.message).toBe('That username and password do not match.');
    }
  });

  it('answers an unknown username without the slow step, which Cloudflare refuses', async () => {
    await clonaar.accounts.setPassword(MOM, PASSWORD);
    // What the page's script sends, made before the server stops allowing the step.
    const sent = await derivePasswordKey(PASSWORD, 'nobody@home.example');
    const momKey = await derivePasswordKey(PASSWORD, MOM);
    const original = crypto.subtle.deriveBits.bind(crypto.subtle);
    const refused = vi
      .spyOn(crypto.subtle, 'deriveBits')
      .mockImplementation(async (algorithm, key, length) => {
        if ((algorithm as { name?: string }).name === 'PBKDF2') {
          throw new DOMException(
            'Pbkdf2 failed: iteration counts above 100000 are not supported',
            'NotSupportedError',
          );
        }
        return original(algorithm, key, length);
      });
    try {
      for (const proof of [
        { username: 'nobody', password: sent },
        { username: 'ravi', password: sent },
        { username: 'nobody', password: PASSWORD },
      ]) {
        const answer = await failure(clonaar.accounts.signIn(proof));
        expect(answer.code).toBe('forbidden');
      }
      expect(await clonaar.accounts.signIn({ username: 'mom', password: momKey })).toBe(MOM);
    } finally {
      refused.mockRestore();
    }
  });

  it('accepts an access key instead', async () => {
    const key = await clonaar.issueToken(RAVI);
    expect(await clonaar.accounts.signIn({ key })).toBe(RAVI);
    expect((await failure(clonaar.accounts.signIn({ key: 'cmk_wrong' }))).code).toBe('forbidden');
  });

  it('locks a username after five wrong passwords, for longer each time', async () => {
    await clonaar.accounts.setPassword(MOM, PASSWORD);
    const attempt = (password: string) => clonaar.accounts.signIn({ username: 'mom', password });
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

  it('locks the address that guessed wrong, never the owner signing in from elsewhere', async () => {
    await clonaar.accounts.setPassword(MOM, PASSWORD);
    const from = (address: string, password: string) =>
      clonaar.accounts.signIn({ username: 'mom', password }, address);
    for (let i = 0; i < 5; i += 1) {
      await failure(from('203.0.113.9', 'wrong password here'));
    }
    expect((await failure(from('203.0.113.9', PASSWORD))).code).toBe('rate_limited');
    expect(await from('198.51.100.4', PASSWORD)).toBe(MOM);
  });

  it('bounds guesses at one member from many addresses, and made-up names cannot reset it', {
    timeout: 120_000,
  }, async () => {
    await clonaar.accounts.setPassword(MOM, PASSWORD);
    for (let i = 0; i < 100; i += 1) {
      await failure(
        clonaar.accounts.signIn(
          { username: 'mom', password: 'wrong password here' },
          `10.0.${i}.1`,
        ),
      );
    }
    // Made-up names are counted per address only, so none of them can push Mom's count out.
    for (let i = 0; i < 20; i += 1) {
      await failure(
        clonaar.accounts.signIn({ username: `nobody${i}`, password: 'x' }, `10.9.${i}.9`),
      );
    }
    expect(
      (await failure(clonaar.accounts.signIn({ username: 'mom', password: PASSWORD }, '10.1.1.1')))
        .code,
    ).toBe('rate_limited');
    clock += 15 * 60_000;
    expect(await clonaar.accounts.signIn({ username: 'mom', password: PASSWORD }, '10.1.1.1')).toBe(
      MOM,
    );
  });

  it('locks unknown usernames the same way, without affecting real ones', async () => {
    await clonaar.accounts.setPassword(MOM, PASSWORD);
    for (let i = 0; i < 5; i += 1) {
      await failure(clonaar.accounts.signIn({ username: 'nobody', password: PASSWORD }));
    }
    expect(
      (await failure(clonaar.accounts.signIn({ username: 'nobody', password: PASSWORD }))).code,
    ).toBe('rate_limited');
    expect(await clonaar.accounts.signIn({ username: 'mom', password: PASSWORD })).toBe(MOM);
  });
});

describe('changing a password', { timeout: 30_000 }, () => {
  it('needs the current one once there is one', async () => {
    await clonaar.accounts.changePassword(RAVI, undefined, PASSWORD);
    expect(await clonaar.accounts.hasPassword(RAVI)).toBe(true);
    expect(
      (await failure(clonaar.accounts.changePassword(RAVI, undefined, 'a brand new password')))
        .code,
    ).toBe('forbidden');
    expect(
      (
        await failure(
          clonaar.accounts.changePassword(RAVI, 'not it at all', 'a brand new password'),
        )
      ).code,
    ).toBe('forbidden');
    await clonaar.accounts.changePassword(RAVI, PASSWORD, 'a brand new password');
    expect(
      await clonaar.accounts.signIn({ username: 'ravi', password: 'a brand new password' }),
    ).toBe(RAVI);
  });

  it('refuses a password that breaks the rules', async () => {
    expect((await failure(clonaar.accounts.changePassword(RAVI, undefined, 'short'))).code).toBe(
      'invalid',
    );
    expect(
      (await failure(clonaar.accounts.changePassword(RAVI, undefined, 'ravi@home.example'))).code,
    ).toBe('invalid');
  });
});

describe('sign-in links', { timeout: 30_000 }, () => {
  it('let a member choose a password once, and are stored only as a hash', async () => {
    const { token, expiresAt } = await clonaar.accounts.createLink(RAVI);
    expect(token).toMatch(/^cml_[\w-]{43}$/);
    expect(expiresAt.getTime()).toBe(clock + SIGN_IN_LINK_TTL);
    expect([...store.links.keys()]).not.toContain(token);

    expect((await clonaar.accounts.peekLink(token))?.id).toBe(RAVI);
    expect((await clonaar.accounts.useLink(token, PASSWORD)).member).toBe(RAVI);
    expect(await clonaar.accounts.signIn({ username: 'ravi', password: PASSWORD })).toBe(RAVI);

    expect(await clonaar.accounts.peekLink(token)).toBeUndefined();
    expect((await failure(clonaar.accounts.useLink(token, 'another password'))).code).toBe(
      'not_found',
    );
  });

  it('stay unused when the password is refused, so the member can try again', async () => {
    const { token } = await clonaar.accounts.createLink(RAVI);
    expect((await failure(clonaar.accounts.useLink(token, 'short'))).code).toBe('invalid');
    expect((await clonaar.accounts.useLink(token, PASSWORD)).member).toBe(RAVI);
  });

  it('let the invited person choose their own name and username before they join', async () => {
    await clonaar.addMember({ handle: 'aunt', displayName: 'Auntie' });
    const aunt = 'aunt@home.example' as PersonId;
    const { token } = await clonaar.accounts.createLink(aunt, MOM);
    // Someone asked about her before she joined, and Mom stopped sharing with her: both follow her.
    await clonaar.withhold(MOM, 'aunt');
    await store.addAnswer(aunt, new Date(clock));

    expect(
      (await failure(clonaar.chooseOwnName(token, { name: 'Meera', handle: 'ravi' }))).message,
    ).toBe('The username ravi is taken. Choose another.');
    expect(
      (await failure(clonaar.chooseOwnName(token, { name: 'Meera', handle: 'Not ok' }))).message,
    ).toContain('Usernames use lowercase letters');
    expect(
      (
        await failure(
          clonaar.chooseOwnName(token, { name: 'Meera', handle: 'meera@elsewhere.example' }),
        )
      ).code,
    ).toBe('invalid');
    expect(
      (await failure(clonaar.chooseOwnName(token, { name: ' ', handle: 'meera' }))).message,
    ).toBe('Use a name of 1 to 100 characters.');
    expect(await store.getMember(aunt)).toBeDefined();

    const meera = 'meera@home.example' as PersonId;
    expect(
      await clonaar.chooseOwnName(token, { name: ' Meera Rao ', handle: 'Meera' }),
    ).toMatchObject({
      id: meera,
      displayName: 'Meera Rao',
    });
    expect(await store.getMember(aunt)).toBeUndefined();
    expect((await clonaar.accounts.peekLink(token))?.id).toBe(meera);
    // Her browser made the password key for the username she typed.
    const key = await derivePasswordKey(PASSWORD, meera);
    expect((await clonaar.accounts.useLink(token, key)).member).toBe(meera);
    expect(await clonaar.accounts.signIn({ username: 'meera', password: PASSWORD })).toBe(meera);
    expect((await clonaar.listWithheld(MOM)).map((one) => one.person)).toEqual([meera]);
    expect(await store.countAnswers(meera, new Date(0))).toBe(1);
    expect((await clonaar.accounts.events(meera)).map((event) => event.kind)).toEqual([
      'password-set-with-link',
      'link-made',
    ]);

    // Joined: her username stays, and the used link renames nobody.
    const reset = await clonaar.accounts.createLink(meera, MOM);
    expect(
      (await failure(clonaar.chooseOwnName(reset.token, { name: 'X', handle: 'x' }))).code,
    ).toBe('forbidden');
    expect((await failure(clonaar.chooseOwnName(token, { name: 'X', handle: 'x' }))).code).toBe(
      'not_found',
    );
  });

  it('let a member change the name everyone sees them by', async () => {
    expect((await clonaar.setDisplayName(RAVI, '  Ravi Kumar ')).displayName).toBe('Ravi Kumar');
    expect((await clonaar.getMember(RAVI)).displayName).toBe('Ravi Kumar');
    expect((await failure(clonaar.setDisplayName(RAVI, 'x'.repeat(101)))).code).toBe('invalid');
    expect((await failure(clonaar.setDisplayName(RAVI, ''))).code).toBe('invalid');
  });

  it('expire after seven days', async () => {
    const { token } = await clonaar.accounts.createLink(RAVI);
    clock += SIGN_IN_LINK_TTL;
    expect(await clonaar.accounts.peekLink(token)).toBeUndefined();
    expect((await failure(clonaar.accounts.useLink(token, PASSWORD))).code).toBe('not_found');
  });

  it('are recorded for the member: who made each one, and when one was used', async () => {
    await clonaar.accounts.createLink(RAVI, MOM);
    clock += 1000;
    const { token } = await clonaar.accounts.createLink(RAVI);
    clock += 1000;
    await failure(clonaar.accounts.useLink(token, 'short'));
    await clonaar.accounts.useLink(token, PASSWORD);

    expect(await clonaar.accounts.events(RAVI)).toEqual([
      { member: RAVI, kind: 'password-set-with-link', at: new Date(clock) },
      { member: RAVI, kind: 'link-made', by: undefined, at: new Date(clock - 1000) },
      { member: RAVI, kind: 'link-made', by: MOM, at: new Date(clock - 2000) },
    ]);
    expect(await clonaar.accounts.events(MOM)).toEqual([]);
    expect(await clonaar.accounts.events(RAVI, 1)).toHaveLength(1);
  });

  it('replace the earlier link for the same member', async () => {
    const first = await clonaar.accounts.createLink(RAVI);
    const second = await clonaar.accounts.createLink(RAVI);
    expect(await clonaar.accounts.peekLink(first.token)).toBeUndefined();
    expect((await clonaar.accounts.peekLink(second.token))?.id).toBe(RAVI);
  });

  it('reset a forgotten password and end the member’s web sessions', async () => {
    await clonaar.accounts.setPassword(RAVI, PASSWORD);
    const session = await clonaar.sessions.startFor(RAVI);
    const { token } = await clonaar.accounts.createLink(RAVI);
    await clonaar.accounts.useLink(token, 'a brand new password');
    expect(await clonaar.sessions.authenticate(session.token)).toBeUndefined();
    expect(
      (await failure(clonaar.accounts.signIn({ username: 'ravi', password: PASSWORD }))).code,
    ).toBe('forbidden');
  });

  it('do not work with anything that is not a link', async () => {
    expect(await clonaar.accounts.peekLink('cmk_something')).toBeUndefined();
    expect(await clonaar.accounts.peekLink('')).toBeUndefined();
  });
});

describe('administrators and members', { timeout: 30_000 }, () => {
  it('show whether each member can sign in yet', async () => {
    await clonaar.accounts.setPassword(MOM, PASSWORD);
    const { expiresAt } = await clonaar.accounts.createLink(RAVI);
    const accounts = await clonaar.listAccounts();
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
    expect((await failure(clonaar.setAdmin(MOM, false))).code).toBe('forbidden');
    expect((await failure(clonaar.removeMember(MOM))).code).toBe('forbidden');
    await clonaar.setAdmin(RAVI, true);
    expect((await clonaar.getMember(RAVI)).admin).toBe(true);
    await clonaar.setAdmin(MOM, false);
    expect((await clonaar.getMember(MOM)).admin).toBe(false);
    expect((await failure(clonaar.removeMember(RAVI))).code).toBe('forbidden');
  });

  it('remove a member with everything that is theirs', async () => {
    await clonaar.remember(RAVI, ['Plays cricket']);
    await clonaar.withhold(MOM, 'ravi');
    await clonaar.issueToken(RAVI);
    await clonaar.removeMember(RAVI);
    expect((await failure(clonaar.getMember(RAVI))).code).toBe('not_found');
    expect(await clonaar.listMemories(RAVI)).toEqual([]);
    expect(await clonaar.listWithheld(MOM)).toEqual([]);
    expect(await clonaar.readersOf(MOM)).toEqual([]);
    expect(await clonaar.countKeys(RAVI)).toBe(0);
  });

  it('revoke keys without signing the member out of the web page', async () => {
    await clonaar.issueToken(RAVI);
    await clonaar.issueToken(RAVI);
    const session = await clonaar.sessions.startFor(RAVI);
    expect(await clonaar.countKeys(RAVI)).toBe(2);
    expect(await clonaar.revokeKeys(RAVI)).toBe(2);
    expect(await clonaar.countKeys(RAVI)).toBe(0);
    expect(await clonaar.sessions.authenticate(session.token)).toBe(RAVI);
  });
});

describe('a forgotten password, with the recovery key', () => {
  it('opens the lock with the new password and signs every browser out', async () => {
    const first = await derivePasswordKey(PASSWORD, MOM);
    const { key } = await clonaar.accounts.setPassword(MOM, first);
    if (!key) throw new Error('no key');
    const [kept] = await clonaar.remember(MOM, ['Loves gardening'], key);
    await clonaar.setPlacement(
      MOM,
      kept?.status === 'stored' ? kept.memory.id : '',
      'private',
      key,
    );
    const recoveryKey = await clonaar.vaults.newRecoveryKey(key);
    const session = await clonaar.sessions.startFor(MOM, key);

    const next = await derivePasswordKey('new words for mom', MOM);
    const recovered = await clonaar.accounts.recover('mom', recoveryKey, next);

    expect(recovered.member).toBe(MOM);
    expect(await clonaar.sessions.authenticate(session.token)).toBeUndefined();
    const { key: opened } = await clonaar.accounts.unlock({ username: 'mom', password: next });
    const [memory] = await clonaar.listMemories(MOM, {}, opened);
    expect(memory?.text).toBe('Loves gardening');
    expect(
      (await failure(clonaar.accounts.unlock({ username: 'mom', password: first }))).code,
    ).toBe('forbidden');
  });

  it('refuses a wrong key, an unknown username and a card alike, and counts towards the lock', async () => {
    const { key } = await clonaar.accounts.setPassword(MOM, await derivePasswordKey(PASSWORD, MOM));
    if (!key) throw new Error('no key');
    await clonaar.vaults.newRecoveryKey(key);
    const next = await derivePasswordKey('new words for mom', MOM);
    const wrongKey = 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA';

    for (const username of ['mom', 'nobody']) {
      const error = await failure(clonaar.accounts.recover(username, wrongKey, next));
      expect([error.code, error.message]).toEqual([
        'forbidden',
        'That recovery key does not match this username.',
      ]);
    }
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await failure(clonaar.accounts.recover('mom', wrongKey, next));
    }
    expect((await failure(clonaar.accounts.recover('mom', wrongKey, next))).code).toBe(
      'rate_limited',
    );
  });
});
