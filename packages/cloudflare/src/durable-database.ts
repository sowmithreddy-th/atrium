import type { SqlDatabase, SqlValue } from '@clonaar/store-sqlite/sql';

/** Where the schema version is kept: a Durable Object's database does not allow `user_version`. */
// 'atrium' is from Clonaar Memory's old name. A server made then keeps its version under it, so
// changing it would make the server think its database is new and fail to start.
const SCHEMA_VERSION = 'atrium:schema_version';

/**
 * A Durable Object's own SQLite database, as the store needs it. Measured on Cloudflare: foreign
 * keys are on and cascade, `transactionSync` rolls back on a throw, and `changes()` counts only
 * the rows a statement named (`rowsWritten` also counts the cascade). `PRAGMA user_version`,
 * `secure_delete` and `VACUUM` are refused, so the version is kept in the object's key-value store,
 * and there is no compacting: Cloudflare keeps the storage itself.
 */
export function durableDatabase(storage: DurableObjectStorage): SqlDatabase {
  const { sql } = storage;
  const bind = (params: SqlValue[]) =>
    params.map((value) => (value instanceof Uint8Array ? value.slice().buffer : value));
  const changes = () => (sql.exec('SELECT changes() AS changed').one().changed as number) ?? 0;
  return {
    prepare(query) {
      return {
        run(...params) {
          sql.exec(query, ...bind(params)).toArray();
          return { changes: changes() };
        },
        get: (...params) => sql.exec(query, ...bind(params)).toArray()[0],
        all: (...params) => sql.exec(query, ...bind(params)).toArray(),
      };
    },
    exec(query) {
      sql.exec(query);
    },
    transaction: (body) => storage.transactionSync(body),
    schemaVersion: () => Number(storage.kv.get(SCHEMA_VERSION) ?? 0),
    setSchemaVersion(version) {
      storage.kv.put(SCHEMA_VERSION, version);
    },
  };
}
