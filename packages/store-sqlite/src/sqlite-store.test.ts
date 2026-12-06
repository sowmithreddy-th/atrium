import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type AtriumError, createAtrium, type PersonId, type Placer } from '@atrium-ai/core';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { SqliteStore } from './sqlite-store.js';

const MOM = 'mom@home.example' as PersonId;
const RAVI = 'ravi@home.example' as PersonId;

const shareAll: Placer = {
  async placeMany(statements) {
    return statements.map((text) =>
      text.includes('secret')
        ? { placement: 'private', reasons: [{ kind: 'kept_private', note: 'secret' }] }
        : { placement: 'shared', reasons: [] },
    );
  },
};

const open: SqliteStore[] = [];
const folders: string[] = [];

function memoryStore() {
  const store = SqliteStore.open(':memory:');
  open.push(store);
  return store;
}

afterEach(() => {
  for (const store of open.splice(0)) {
    store.close();
  }
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

async function withFamily() {
  const store = memoryStore();
  const atrium = createAtrium({ store, placer: shareAll, serverName: 'home.example' });
  await atrium.addMember({ handle: 'mom', displayName: 'Mom' });
  await atrium.addMember({ handle: 'ravi', displayName: 'Ravi' });
  return { store, atrium };
}

describe('SqliteStore', () => {
  it('runs the full flow: remember, approve, ask, audit', async () => {
    const { atrium } = await withFamily();
    await atrium.remember(MOM, ['Loves gardening', 'Has a secret plan to retire early']);
    await atrium.requestAccess(RAVI, 'mom');
    await atrium.approve(MOM, 'ravi');

    const answer = await atrium.ask(RAVI, { about: 'mom', question: 'garden gifts' });
    const log = await atrium.auditLog(MOM);

    expect(answer.memories.map((memory) => memory.text)).toEqual(['Loves gardening']);
    expect(log).toHaveLength(1);
    expect(log[0]?.memoryIds).toEqual([answer.memories[0]?.id]);
  });

  it('round-trips memories with their reasons, newest first', async () => {
    const { store, atrium } = await withFamily();
    await atrium.remember(MOM, ['First']);
    await atrium.remember(MOM, ['Has a secret']);

    const memories = await store.listMemories(MOM);

    expect(memories.map((memory) => memory.text)).toEqual(['Has a secret', 'First']);
    expect(memories[0]).toMatchObject({
      placement: 'private',
      placedBy: 'filter',
      reasons: [{ kind: 'kept_private', note: 'secret' }],
    });
    await expect(store.listMemories(MOM, { placement: 'shared' })).resolves.toHaveLength(1);
  });

  it('blocks atomically: access both ways is removed with the block', async () => {
    const { store, atrium } = await withFamily();
    await atrium.approve(MOM, 'ravi');
    await atrium.approve(RAVI, 'mom');

    await atrium.block(RAVI, 'mom');

    await expect(store.listAccess({})).resolves.toEqual([]);
    await expect(store.isBlockedEitherWay(MOM, RAVI)).resolves.toBe(true);
    const error = await atrium.ask(MOM, { about: 'ravi' }).catch((reason: AtriumError) => reason);
    expect(error).toMatchObject({ code: 'not_available' });
  });

  it('keeps an access request when it is approved, updating its state', async () => {
    const { store, atrium } = await withFamily();
    const requested = await atrium.requestAccess(RAVI, 'mom');

    await atrium.approve(MOM, 'ravi');

    const [access] = await store.listAccess({ owner: MOM });
    expect(access).toMatchObject({ state: 'approved', createdAt: requested.createdAt });
  });

  it('pages the audit log', async () => {
    const { store } = await withFamily();
    for (let minute = 1; minute <= 3; minute += 1) {
      await store.addAuditEntry({
        id: `entry-${minute}`,
        subject: MOM,
        reader: RAVI,
        memoryIds: [],
        at: new Date(Date.UTC(2026, 11, 1, 0, minute)),
      });
    }

    const first = await store.listAuditEntries(MOM, { limit: 2 });
    const rest = await store.listAuditEntries(MOM, { limit: 2, before: first[1]?.at as Date });

    expect(first.map((entry) => entry.id)).toEqual(['entry-3', 'entry-2']);
    expect(rest.map((entry) => entry.id)).toEqual(['entry-1']);
  });

  it('keeps data in a file across reopening and applies the schema once', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'atrium-store-'));
    folders.push(folder);
    const path = join(folder, 'atrium.db');

    const first = SqliteStore.open(path);
    await createAtrium({ store: first, placer: shareAll, serverName: 'home.example' }).addMember({
      handle: 'mom',
      displayName: 'Mom',
    });
    first.close();

    const second = SqliteStore.open(path);
    open.push(second);
    await expect(second.listMembers()).resolves.toHaveLength(1);
  });

  it('refuses a database from a newer version', () => {
    const folder = mkdtempSync(join(tmpdir(), 'atrium-store-'));
    folders.push(folder);
    const path = join(folder, 'atrium.db');
    const db = new Database(path);
    db.pragma('user_version = 999');
    db.close();

    expect(() => SqliteStore.open(path)).toThrow(/newer version/);
  });
});
