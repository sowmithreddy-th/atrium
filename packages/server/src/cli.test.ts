import { createClonaarMemory, type Placer } from '@clonaar/core';
import { SqliteStore } from '@clonaar/store-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetPassword } from './cli.js';
import { saveSettings } from './settings.js';

const placer: Placer = { placeMany: async () => [] };
const config = { environment: {}, port: 8080 };

let store: SqliteStore;

beforeEach(async () => {
  store = await SqliteStore.open(':memory:');
});

afterEach(() => store.close());

describe('clonaar reset-password', { timeout: 30_000 }, () => {
  it('gives a locked-out administrator a link to choose a new password', async () => {
    await saveSettings(store, { serverName: 'smith-family' });
    const clonaar = createClonaarMemory({ store, placer, serverName: 'smith-family' });
    const priya = await clonaar.addMember({ handle: 'priya', displayName: 'Priya', admin: true });
    await clonaar.accounts.setPassword(priya.id, 'tomatoes grow in june');

    const output = await resetPassword(store, config, 'Priya');
    const token = /\/join\/(cml_\S+)/.exec(output)?.[1] ?? '';

    expect(output).toContain('Send this link to Priya (priya@smith-family)');
    expect(output).toContain('http://localhost:8080/join/cml_');
    await clonaar.accounts.useLink(token, 'a brand new password');
    expect(
      await clonaar.accounts.signIn({ username: 'priya', password: 'a brand new password' }),
    ).toBe(priya.id);
  });

  it('uses the public address, and the environment wins', async () => {
    await saveSettings(store, { serverName: 'smith-family', publicUrl: 'https://saved.example' });
    const clonaar = createClonaarMemory({ store, placer, serverName: 'smith-family' });
    await clonaar.addMember({ handle: 'priya', displayName: 'Priya' });

    expect(await resetPassword(store, config, 'priya')).toContain('https://saved.example/join/');
    const fixed = { environment: { publicUrl: 'https://env.example' }, port: 8080 };
    expect(await resetPassword(store, fixed, 'priya')).toContain('https://env.example/join/');
  });

  it('says what is wrong instead of making a link', async () => {
    await expect(resetPassword(store, config, 'priya')).rejects.toThrow(/not set up yet/);
    await saveSettings(store, { serverName: 'smith-family' });
    await expect(resetPassword(store, config, undefined)).rejects.toThrow(/Name the member/);
    await expect(resetPassword(store, config, 'nobody')).rejects.toThrow();
  });
});
