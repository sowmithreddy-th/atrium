/**
 * The store without the SQLite file driver, for a runtime that brings its own database, such as a
 * Cloudflare Durable Object. Importing it never loads better-sqlite3.
 */
export { newKey } from './cipher.js';
export type { SqlDatabase, SqlStatement, SqlValue } from './sql-database.js';
export { isLockedDatabase, SqlStore } from './sql-store.js';
