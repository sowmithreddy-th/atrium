import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createAtrium, type PersonId } from '@atrium-ai/core';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS } from './migrations.js';
import { SqliteStore } from './sqlite-store.js';

const MOM = 'mom@home.example' as PersonId;
const RAVI = 'ravi@home.example' as PersonId;
const placer = {
  placeMany: async (s: readonly string[]) =>
    s.map(() => ({ placement: 'shared' as const, reasons: [] })),
};

let store: SqliteStore;

beforeEach(async () => {
  store = await SqliteStore.open(':memory:');
});

afterEach(() => store.close());

function member(id: PersonId, admin = false) {
  return { id, displayName: id, admin, createdAt: new Date(0) };
}

describe('members and administrators', () => {
  it('keep the administrator flag', async () => {
    await store.addMember(member(MOM, true));
    await store.addMember(member(RAVI));
    expect((await store.getMember(MOM))?.admin).toBe(true);
    await store.setAdmin(MOM, false);
    await store.setAdmin(RAVI, true);
    expect((await store.listMembers()).map((m) => [m.id, m.admin])).toEqual([
      [MOM, false],
      [RAVI, true],
    ]);
  });

  it('remove a member with everything of theirs, keeping what they read in others’ logs', async () => {
    const atrium = createAtrium({ store, placer, serverName: 'home.example' });
    await atrium.addMember({ handle: 'mom', displayName: 'Mom', admin: true });
    await atrium.addMember({ handle: 'ravi', displayName: 'Ravi' });
    await atrium.remember(MOM, ['Grows tomatoes']);
    await atrium.remember(RAVI, ['Plays cricket']);
    await atrium.approve(MOM, 'ravi');
    await atrium.approve(RAVI, 'mom');
    await atrium.ask(RAVI, { about: 'mom' });
    await atrium.ask(MOM, { about: 'ravi' });
    await atrium.issueToken(RAVI);
    await atrium.sessions.startFor(RAVI);
    await atrium.accounts.createLink(RAVI, MOM);
    await atrium.accounts.setPassword(RAVI, 'cricket on sundays');
    expect(await store.listAccountEvents(RAVI, 10)).toEqual([
      expect.objectContaining({ member: RAVI, kind: 'link-made', by: MOM }),
    ]);

    expect(await store.removeMember(RAVI)).toBe(true);
    expect(await store.removeMember(RAVI)).toBe(false);
    expect(await store.listMemories(RAVI)).toEqual([]);
    expect(await store.listAccess({ viewer: RAVI })).toEqual([]);
    expect(await store.listAccess({ owner: RAVI })).toEqual([]);
    expect(await store.countTokens(RAVI)).toBe(0);
    expect(await store.listAuditEntries(RAVI, { limit: 10 })).toEqual([]);
    expect(await store.listAccountEvents(RAVI, 10)).toEqual([]);
    expect((await store.listAuditEntries(MOM, { limit: 10 })).map((e) => e.reader)).toEqual([RAVI]);
    expect((await store.listMemberAccounts(new Date())).map((a) => a.member.id)).toEqual([MOM]);
  });
});

describe('passwords and sign-in links', () => {
  it('store a password hash per member', async () => {
    await store.addMember(member(MOM));
    expect(await store.getPasswordHash(MOM)).toBeUndefined();
    await store.setPasswordHash(MOM, 'scrypt$hash');
    expect(await store.getPasswordHash(MOM)).toBe('scrypt$hash');
    expect(await store.getPasswordHash(RAVI)).toBeUndefined();
  });

  it('keep one link per member and use it once', async () => {
    await store.addMember(member(MOM));
    const at = (ms: number) => new Date(Date.parse('2026-12-01T00:00:00Z') + ms);
    const link = { hash: 'h1', member: MOM, createdAt: at(0), expiresAt: at(1000) };
    await store.replaceSignInLink(link);
    await store.replaceSignInLink({ ...link, hash: 'h2', expiresAt: at(2000) });
    expect(await store.findSignInLink('h1')).toBeUndefined();
    expect(await store.findSignInLink('h2')).toMatchObject({ member: MOM, usedAt: undefined });

    let [account] = await store.listMemberAccounts(at(0));
    expect(account).toMatchObject({ hasPassword: false, linkExpiresAt: at(2000) });
    expect((await store.listMemberAccounts(at(2000)))[0]?.linkExpiresAt).toBeUndefined();

    expect((await store.takeSignInLink('h2', at(10)))?.alreadyUsed).toBe(false);
    expect((await store.takeSignInLink('h2', at(20)))?.alreadyUsed).toBe(true);
    expect((await store.findSignInLink('h2'))?.usedAt).toEqual(at(10));
    expect(await store.takeSignInLink('missing', at(0))).toBeUndefined();
    [account] = await store.listMemberAccounts(at(0));
    expect(account?.linkExpiresAt).toBeUndefined();
  });
});

describe('settings', () => {
  it('are saved, replaced and deleted', async () => {
    expect(await store.getSettings()).toEqual({});
    await store.putSettings({ serverName: 'home.example', model: 'gpt-5.4-mini' });
    await store.putSettings({ model: 'gpt-5.5-mini', baseUrl: null });
    expect(await store.getSettings()).toEqual({
      serverName: 'home.example',
      model: 'gpt-5.5-mini',
    });
    await store.putSettings({ model: null });
    expect(await store.getSettings()).toEqual({ serverName: 'home.example' });
  });
});

describe('upgrading a database', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'atrium-upgrade-'));
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('keeps existing members, who start without a password and not as administrators', async () => {
    const file = path.join(dir, 'atrium.db');
    const old = new Database(file);
    for (const sql of MIGRATIONS.slice(0, 3)) {
      old.exec(sql);
    }
    old.pragma('user_version = 3');
    old
      .prepare('INSERT INTO members (id, display_name, created_at) VALUES (?, ?, ?)')
      .run(MOM, 'Mom', 0);
    old.close();

    const upgraded = await SqliteStore.open(file);
    try {
      expect(await upgraded.getMember(MOM)).toEqual({
        id: MOM,
        displayName: 'Mom',
        admin: false,
        createdAt: new Date(0),
      });
      expect(await upgraded.getPasswordHash(MOM)).toBeUndefined();
    } finally {
      upgraded.close();
    }
  });
});
