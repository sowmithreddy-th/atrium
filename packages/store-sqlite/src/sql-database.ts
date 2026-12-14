/**
 * The few things Clonaar Memory's store needs from a SQLite database. Two databases provide them: a file
 * opened with better-sqlite3 (`SqliteStore`), and the database inside a Cloudflare Durable Object.
 * Both run statements synchronously, so the store's SQL and its transactions are the same on both.
 */

/** A value a statement can be given: SQLite's own types. */
export type SqlValue = string | number | bigint | null | Uint8Array;

export interface SqlStatement {
  /** Runs the statement. `changes` counts the rows it inserted, updated or deleted itself. */
  run(...params: SqlValue[]): { changes: number };
  /** The first row, or undefined. */
  get(...params: SqlValue[]): unknown;
  all(...params: SqlValue[]): unknown[];
}

export interface SqlDatabase {
  /** Statements take positional `?` parameters only. */
  prepare(sql: string): SqlStatement;
  /** Runs one or more statements with no parameters, such as a migration. */
  exec(sql: string): void;
  /** Runs `body` as one transaction: all of it happens, or none of it. */
  transaction<T>(body: () => T): T;
  /** How many migrations the database has had. */
  schemaVersion(): number;
  /** Records the number of migrations; called inside the transaction that applied the last one. */
  setSchemaVersion(version: number): void;
  /**
   * Rewrites the database without the space deleted values left behind, where the database allows
   * it. Called after readable values were replaced by locked ones.
   */
  compact?(): void;
}
