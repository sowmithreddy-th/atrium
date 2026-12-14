import Database from 'better-sqlite3';
import type { SqlDatabase, SqlValue } from './sql-database.js';
import { type Locker, prepareDatabase, SqlStore } from './sql-store.js';

/** A SQLite file opened with better-sqlite3, as the store needs it. */
function fileDatabase(db: Database.Database, inMemory: boolean): SqlDatabase {
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      return {
        run: (...params: SqlValue[]) => ({ changes: statement.run(...params).changes }),
        get: (...params: SqlValue[]) => statement.get(...params),
        all: (...params: SqlValue[]) => statement.all(...params),
      };
    },
    exec(sql) {
      db.exec(sql);
    },
    transaction(body) {
      // IMMEDIATE takes the write lock first, so a read-then-write cannot race another writer.
      return db.transaction(body).immediate();
    },
    schemaVersion: () => db.pragma('user_version', { simple: true }) as number,
    setSchemaVersion(version) {
      db.pragma(`user_version = ${version}`);
    },
    compact() {
      if (inMemory) {
        return;
      }
      // Rewrites the file without the pages that held the readable copies.
      db.exec('VACUUM');
      db.pragma('wal_checkpoint(TRUNCATE)');
    },
  };
}

/**
 * An `ClonaarMemoryStore` in a SQLite file. Open it with `SqliteStore.open(path)`; pass `':memory:'` for a
 * database that lives only as long as the process. See `SqlStore` for what `{ key }` does.
 */
export class SqliteStore extends SqlStore {
  readonly #file: Database.Database;

  private constructor(file: Database.Database, db: SqlDatabase, locker: Locker) {
    super(db, locker);
    this.#file = file;
  }

  static async open(
    path: string,
    options: { key?: string | undefined } = {},
  ): Promise<SqliteStore> {
    const file = new Database(path);
    try {
      file.pragma('journal_mode = WAL');
      file.pragma('foreign_keys = ON');
      file.pragma('busy_timeout = 5000');
      // A deleted memory is overwritten in the file, not only unlinked.
      file.pragma('secure_delete = ON');
      const db = fileDatabase(file, path === ':memory:');
      return new SqliteStore(file, db, await prepareDatabase(db, options.key));
    } catch (error) {
      file.close();
      throw error;
    }
  }

  close(): void {
    this.#file.close();
  }
}
