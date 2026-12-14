import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { newKey, SqliteStore } from '@atrium-memory/store-sqlite';
import type { Config } from './config.js';

/** Where the key that locks the database came from, as the administration page shows it. */
export interface Encryption {
  /** `cloudflare`: kept in a Workers KV namespace of the person's own, apart from the database. */
  readonly source: 'environment' | 'file' | 'cloudflare' | 'hosted';
  /** The key file, when the key is kept in one. */
  readonly path?: string | undefined;
  readonly key: string;
}

/**
 * Opens the database locked with its key: the one in `ATRIUM_ENCRYPTION_KEY`, else the one in the
 * key file. With neither, it makes a key and writes the key file, only once the database has
 * opened with it, so a locked database whose key went missing is never given a new one.
 */
export async function openDatabase(
  config: Pick<Config, 'database' | 'encryptionKey' | 'keyFile'>,
): Promise<{
  store: SqliteStore;
  encryption?: Encryption;
  /** True when this start made the key file. */
  created: boolean;
}> {
  if (config.encryptionKey) {
    const store = await SqliteStore.open(config.database, { key: config.encryptionKey });
    return {
      store,
      encryption: { source: 'environment', key: config.encryptionKey },
      created: false,
    };
  }
  const path = config.keyFile;
  if (!path) {
    return { store: await SqliteStore.open(config.database), created: false };
  }
  if (existsSync(path)) {
    const key = keyIn(readFileSync(path, 'utf8'));
    const store = await SqliteStore.open(config.database, { key });
    return { store, encryption: { source: 'file', path, key }, created: false };
  }
  const key = newKey();
  let store: SqliteStore;
  try {
    store = await SqliteStore.open(config.database, { key });
  } catch (error) {
    if (error instanceof Error && /does not open/.test(error.message)) {
      throw new Error(
        `The database is locked, but its key file ${path} is missing. Put the key back in that file, or give it in ATRIUM_ENCRYPTION_KEY.`,
      );
    }
    throw error;
  }
  // Readable by the server's own user only; never replaces a file that appeared meanwhile.
  writeFileSync(path, `${key}\n`, { mode: 0o600, flag: 'wx' });
  return { store, encryption: { source: 'file', path, key }, created: true };
}

/**
 * The key in a key file: its last line that is not empty or a note. A copy downloaded from the
 * administration page starts with notes (lines starting with #), so it can be put back as it is.
 */
export function keyIn(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
  return lines.at(-1) ?? '';
}
