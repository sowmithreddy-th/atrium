import type { Encryption } from '@atrium-memory/server';
import { isLockedDatabase, newKey, SqlStore } from '@atrium-memory/store-sqlite/sql';
import { durableDatabase } from './durable-database.js';

/**
 * Opens the database, locked with the key in KV. A database that was never locked gets a new key,
 * saved to KV before the database is locked with it; a locked one whose key cannot be read is
 * never given a new one, since that would lose every memory in it.
 */
export async function openStore(
  storage: DurableObjectStorage,
  keys: KVNamespace,
  keyName: string,
  source: 'cloudflare' | 'hosted',
): Promise<{ store: SqlStore; encryption: Encryption }> {
  const db = durableDatabase(storage);
  let key = await keys.get(keyName);
  if (key === null) {
    if (isLockedDatabase(db)) {
      throw new Error(
        'Its memories are locked with a key that its key store (Workers KV, binding KEYS) does not hold any more. Nothing was changed.',
      );
    }
    key = newKey();
    await keys.put(keyName, key);
    if ((await keys.get(keyName)) !== key) {
      throw new Error('Its key store (Workers KV, binding KEYS) did not keep a new key.');
    }
  }
  const store = await SqlStore.fromDatabase(db, { key });
  return { store, encryption: { source, key } };
}
