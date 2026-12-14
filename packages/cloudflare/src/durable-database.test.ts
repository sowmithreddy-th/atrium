import { createClonaarMemory, type PersonId, type Placer } from '@clonaar/core';
import { isLockedDatabase, newKey, SqlStore } from '@clonaar/store-sqlite/sql';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { durableDatabase } from './durable-database.js';

/**
 * A stand-in for a Durable Object's storage, over a SQLite file, shaped as Cloudflare's is: `sql.exec`
 * returns a cursor, `transactionSync` runs a body in one transaction, `kv` is synchronous, and
 * `PRAGMA user_version` stays untouched (Cloudflare refuses it). The real one was checked by running
 * the whole server in Wrangler and on a free Cloudflare account; this keeps the adapter honest in CI.
 */
function fakeStorage(db = new Database(':memory:')) {
  db.pragma('foreign_keys = ON');
  const kv = new Map<string, unknown>();
  const cursor = (rows: unknown[]) => ({
    toArray: () => rows,
    one: () => {
      if (rows.length !== 1) throw new Error(`Expected exactly one result, got ${rows.length}.`);
      return rows[0];
    },
  });
  const storage = {
    sql: {
      exec(query: string, ...bindings: unknown[]) {
        if (/^\s*pragma\s+user_version/i.test(query))
          throw new Error('not authorized: SQLITE_AUTH');
        const values = bindings.map((value) =>
          value instanceof ArrayBuffer ? Buffer.from(value) : value,
        );
        if (values.length === 0 && query.trim().replace(/;\s*$/, '').includes(';')) {
          db.exec(query);
          return cursor([]);
        }
        const statement = db.prepare(query);
        if (statement.reader) {
          return cursor(statement.all(...values));
        }
        statement.run(...values);
        return cursor([]);
      },
    },
    transactionSync: <T>(body: () => T) => db.transaction(body)(),
    kv: {
      get: (name: string) => kv.get(name),
      put: (name: string, value: unknown) => kv.set(name, value),
    },
  };
  return { storage: storage as unknown as DurableObjectStorage, db, kv };
}

const MOM = 'mom@home.example' as PersonId;
const RAVI = 'ravi@home.example' as PersonId;
const placer: Placer = {
  async placeMany(statements) {
    return statements.map((text) =>
      text.includes('secret')
        ? { placement: 'private', reasons: [{ kind: 'kept_private', note: 'secret' }] }
        : { placement: 'shared', reasons: [] },
    );
  },
};

describe('durableDatabase', () => {
  it('runs the whole service, keeps the schema version in kv and survives reopening', async () => {
    const { storage, db, kv } = fakeStorage();
    const key = newKey();
    const store = await SqlStore.fromDatabase(durableDatabase(storage), { key });
    const clonaar = createClonaarMemory({ store, placer, serverName: 'home.example' });
    await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
    await clonaar.addMember({ handle: 'ravi', displayName: 'Ravi' });
    await clonaar.remember(MOM, ['Loves gardening', 'Has a secret plan to retire early']);
    await clonaar.requestAccess(RAVI, 'mom');
    await clonaar.approve(MOM, 'ravi');
    const answer = await clonaar.ask(RAVI, { about: 'mom', question: 'garden gifts' });
    expect(answer.memories.map((memory) => memory.text)).toEqual(['Loves gardening']);

    expect(kv.get('clonaar:schema_version')).toBeGreaterThan(0);
    expect(db.pragma('user_version', { simple: true })).toBe(0);
    expect(isLockedDatabase(durableDatabase(storage))).toBe(true);
    const texts = db.prepare('SELECT text FROM memories').all() as { text: string }[];
    expect(texts.every((row) => row.text.startsWith('atr1:'))).toBe(true);

    const again = await SqlStore.fromDatabase(durableDatabase(storage), { key });
    const memories = await again.listMemories(MOM);
    expect(memories.map((memory) => memory.text).sort()).toEqual([
      'Has a secret plan to retire early',
      'Loves gardening',
    ]);
    await expect(
      SqlStore.fromDatabase(durableDatabase(storage), { key: newKey() }),
    ).rejects.toThrow(/does not open/);
  });

  it('counts only the rows a statement named, not the ones a delete cascaded to', async () => {
    const { storage } = fakeStorage();
    const store = await SqlStore.fromDatabase(durableDatabase(storage));
    const clonaar = createClonaarMemory({ store, placer, serverName: 'home.example' });
    await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
    await clonaar.issueToken(MOM);
    await clonaar.issueToken(MOM);
    await expect(store.revokeTokens(MOM)).resolves.toBe(2);
    await expect(store.revokeTokens(MOM)).resolves.toBe(0);
  });

  it('is not locked before anything was written', () => {
    expect(isLockedDatabase(durableDatabase(fakeStorage().storage))).toBe(false);
  });
});
