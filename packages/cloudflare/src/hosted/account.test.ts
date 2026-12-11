import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Account, AccountError, type AccountStorage } from './account.js';

function memory(): AccountStorage & { values: Map<string, unknown> } {
  const values = new Map<string, unknown>();
  return {
    values,
    get: (key) => values.get(key),
    put: (key, value) => void values.set(key, structuredClone(value)),
    delete: (key) => void values.delete(key),
    list: (prefix) => [...values].filter(([key]) => key.startsWith(prefix)),
  };
}

/** What a sign-up page's script sends for a password: a key made for `<username>@<domain>`. */
const keyFor = (username: string) =>
  `pk1:${randomBytes(32).toString('base64url')}:${username}@atrium.example`;

async function made() {
  const storage = memory();
  let now = Date.parse('2026-12-11T10:00:00Z');
  const account = new Account(storage, 'atrium.example', () => now);
  const password = keyFor('priya');
  const token = await account.create({ username: 'priya', name: 'Priya', passwordKey: password });
  return { storage, account, password, token, later: (ms: number) => (now += ms) };
}

describe('a hosted account', () => {
  it('is made once: the username is then taken, even after it is deleted', async () => {
    const { account } = await made();
    await expect(
      account.create({ username: 'priya', name: 'X', passwordKey: keyFor('priya') }),
    ).rejects.toMatchObject({ kind: 'taken' });
    account.delete();
    await expect(
      account.create({ username: 'priya', name: 'X', passwordKey: keyFor('priya') }),
    ).rejects.toMatchObject({ kind: 'taken' });
  });

  it('refuses a password the browser did not prepare, or prepared for someone else', async () => {
    const account = new Account(memory(), 'atrium.example');
    for (const passwordKey of ['apricots ripen in july', keyFor('ravi')]) {
      await expect(
        account.create({ username: 'priya', name: 'Priya', passwordKey }),
      ).rejects.toBeInstanceOf(AccountError);
    }
  });

  it('signs in with the password, and keeps each Atrium’s password locked with it', async () => {
    const { storage, account, password, token } = await made();
    expect((await account.session(token))?.username).toBe('priya');
    const credential = account.newCredential('smith.atrium.example');
    expect(credential).toMatch(/^pk1:[A-Za-z0-9_-]{43}:priya@smith\.atrium\.example$/);
    await account.addGroup(token, 'smith', credential);
    expect(account.groups().map((group) => group.name)).toEqual(['smith']);

    // Nothing stored shows it: not the Atrium's password, not the account's own.
    const stored = JSON.stringify([...storage.values]);
    expect(stored).not.toContain(credential.split(':')[1]);
    expect(stored).not.toContain(password.split(':')[1]);

    const other = await account.signIn(password);
    expect(await account.credential(other, 'smith')).toBe(credential);
    expect(await account.credential(other, 'jones')).toBeUndefined();
    await account.signOut(other);
    await expect(account.credential(other, 'smith')).rejects.toMatchObject({ kind: 'gone' });
  });

  it('locks the username for a while after five wrong passwords', async () => {
    const { account, password, later } = await made();
    for (let i = 0; i < 5; i++) {
      await expect(account.signIn(keyFor('priya'))).rejects.toMatchObject({ kind: 'wrong' });
    }
    await expect(account.signIn(password)).rejects.toMatchObject({ kind: 'locked' });
    later(31_000);
    await expect(account.signIn(password)).resolves.toBeTruthy();
  });

  it('ends a browser’s sign-in after 30 days unused', async () => {
    const { account, token, later } = await made();
    later(31 * 86_400_000);
    expect(await account.session(token)).toBeUndefined();
  });

  it('changes the password: the old one stops, Atriums still open, other browsers signed out', async () => {
    const { account, password, token } = await made();
    const credential = account.newCredential('smith.atrium.example');
    await account.addGroup(token, 'smith', credential);
    const elsewhere = await account.signIn(password);
    await expect(account.changePassword(token, keyFor('priya'), keyFor('priya'))).rejects.toThrow(
      'Your current password is not right.',
    );
    const next = keyFor('priya');
    const fresh = await account.changePassword(token, password, next);
    expect(await account.session(elsewhere)).toBeUndefined();
    await expect(account.signIn(password)).rejects.toMatchObject({ kind: 'wrong' });
    expect(await account.credential(fresh, 'smith')).toBe(credential);
  });

  it('opens with the recovery key for a new password, keeping every Atrium', async () => {
    const { account, token } = await made();
    const credential = account.newCredential('smith.atrium.example');
    await account.addGroup(token, 'smith', credential);
    expect(account.hasRecoveryKey()).toBe(false);
    const recovery = await account.makeRecoveryKey(token);
    expect(account.hasRecoveryKey()).toBe(true);
    await expect(
      account.recover('0000-0000-0000-0000-0000-0000-0000-0000', keyFor('priya')),
    ).rejects.toMatchObject({ kind: 'wrong' });
    const next = keyFor('priya');
    const fresh = await account.recover(recovery.toLowerCase(), next);
    expect(await account.credential(fresh, 'smith')).toBe(credential);
    await expect(account.signIn(next)).resolves.toBeTruthy();
  });
});
