import type {
  Access,
  AtriumStore,
  AuditEntry,
  Block,
  Member,
  Memory,
  PersonId,
  PlacedBy,
  StoredPlacement,
} from '@atrium-ai/core';
import Database from 'better-sqlite3';
import { MIGRATIONS } from './migrations.js';

type Row = Record<string, unknown>;

/**
 * An `AtriumStore` in a SQLite file. Open it with `SqliteStore.open(path)`; pass `':memory:'` for a
 * database that lives only as long as the process.
 */
export class SqliteStore implements AtriumStore {
  readonly #db: Database.Database;

  private constructor(db: Database.Database) {
    this.#db = db;
  }

  static open(path: string): SqliteStore {
    const db = new Database(path);
    try {
      db.pragma('journal_mode = WAL');
      db.pragma('foreign_keys = ON');
      db.pragma('busy_timeout = 5000');
      migrate(db);
    } catch (error) {
      db.close();
      throw error;
    }
    return new SqliteStore(db);
  }

  close(): void {
    this.#db.close();
  }

  async addMember(member: Member) {
    const result = this.#db
      .prepare(
        'INSERT INTO members (id, display_name, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
      )
      .run(member.id, member.displayName, member.createdAt.getTime());
    return result.changes === 1;
  }

  async getMember(id: PersonId) {
    const row = this.#db.prepare('SELECT * FROM members WHERE id = ?').get(id) as Row | undefined;
    return row && toMember(row);
  }

  async listMembers() {
    const rows = this.#db.prepare('SELECT * FROM members ORDER BY id').all() as Row[];
    return rows.map(toMember);
  }

  async addToken(token: { hash: string; member: PersonId; createdAt: Date }) {
    this.#db
      .prepare('INSERT INTO tokens (hash, member, created_at) VALUES (?, ?, ?)')
      .run(token.hash, token.member, token.createdAt.getTime());
  }

  async findTokenMember(hash: string) {
    const row = this.#db.prepare('SELECT member FROM tokens WHERE hash = ?').get(hash) as
      | { member: PersonId }
      | undefined;
    return row?.member;
  }

  async revokeTokens(member: PersonId) {
    return this.#db.prepare('DELETE FROM tokens WHERE member = ?').run(member).changes;
  }

  async addMemories(memories: readonly Memory[]) {
    const insert = this.#db.prepare(
      `INSERT INTO memories (id, owner, text, placement, placed_by, reasons, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    this.#db.transaction(() => {
      for (const memory of memories) {
        insert.run(
          memory.id,
          memory.owner,
          memory.text,
          memory.placement,
          memory.placedBy,
          JSON.stringify(memory.reasons),
          memory.createdAt.getTime(),
          memory.updatedAt.getTime(),
        );
      }
    })();
  }

  async getMemory(id: string) {
    const row = this.#db.prepare('SELECT * FROM memories WHERE id = ?').get(id) as Row | undefined;
    return row && toMemory(row);
  }

  async listMemories(owner: PersonId, filter: { placement?: StoredPlacement | undefined } = {}) {
    const rows = (
      filter.placement
        ? this.#db
            .prepare(
              'SELECT * FROM memories WHERE owner = ? AND placement = ? ORDER BY created_at DESC, rowid DESC',
            )
            .all(owner, filter.placement)
        : this.#db
            .prepare('SELECT * FROM memories WHERE owner = ? ORDER BY created_at DESC, rowid DESC')
            .all(owner)
    ) as Row[];
    return rows.map(toMemory);
  }

  async setPlacement(
    id: string,
    change: { placement: StoredPlacement; placedBy: PlacedBy; updatedAt: Date },
  ) {
    this.#db
      .prepare('UPDATE memories SET placement = ?, placed_by = ?, updated_at = ? WHERE id = ?')
      .run(change.placement, change.placedBy, change.updatedAt.getTime(), id);
  }

  async deleteMemory(id: string) {
    return this.#db.prepare('DELETE FROM memories WHERE id = ?').run(id).changes === 1;
  }

  async getAccess(owner: PersonId, viewer: PersonId) {
    const row = this.#db
      .prepare('SELECT * FROM access WHERE owner = ? AND viewer = ?')
      .get(owner, viewer) as Row | undefined;
    return row && toAccess(row);
  }

  async putAccess(access: Access) {
    this.#db
      .prepare(
        `INSERT INTO access (owner, viewer, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (owner, viewer) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`,
      )
      .run(
        access.owner,
        access.viewer,
        access.state,
        access.createdAt.getTime(),
        access.updatedAt.getTime(),
      );
  }

  async deleteAccess(owner: PersonId, viewer: PersonId) {
    return (
      this.#db.prepare('DELETE FROM access WHERE owner = ? AND viewer = ?').run(owner, viewer)
        .changes === 1
    );
  }

  async listAccess(query: { owner?: PersonId; viewer?: PersonId }) {
    const rows = this.#db
      .prepare(
        `SELECT * FROM access
         WHERE (@owner IS NULL OR owner = @owner) AND (@viewer IS NULL OR viewer = @viewer)
         ORDER BY created_at, owner, viewer`,
      )
      .all({ owner: query.owner ?? null, viewer: query.viewer ?? null }) as Row[];
    return rows.map(toAccess);
  }

  async block(block: Block) {
    this.#db.transaction(() => {
      this.#db
        .prepare(
          'INSERT INTO blocks (blocker, blocked, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
        )
        .run(block.blocker, block.blocked, block.createdAt.getTime());
      this.#db
        .prepare(
          'DELETE FROM access WHERE (owner = @a AND viewer = @b) OR (owner = @b AND viewer = @a)',
        )
        .run({ a: block.blocker, b: block.blocked });
    })();
  }

  async unblock(blocker: PersonId, blocked: PersonId) {
    return (
      this.#db.prepare('DELETE FROM blocks WHERE blocker = ? AND blocked = ?').run(blocker, blocked)
        .changes === 1
    );
  }

  async isBlockedEitherWay(a: PersonId, b: PersonId) {
    return (
      this.#db
        .prepare(
          `SELECT 1 FROM blocks
           WHERE (blocker = @a AND blocked = @b) OR (blocker = @b AND blocked = @a) LIMIT 1`,
        )
        .get({ a, b }) !== undefined
    );
  }

  async listBlocks(blocker: PersonId) {
    const rows = this.#db
      .prepare('SELECT * FROM blocks WHERE blocker = ? ORDER BY created_at DESC')
      .all(blocker) as Row[];
    return rows.map(
      (row): Block => ({
        blocker: row.blocker as PersonId,
        blocked: row.blocked as PersonId,
        createdAt: new Date(row.created_at as number),
      }),
    );
  }

  async addAuditEntry(entry: AuditEntry) {
    this.#db
      .prepare(
        'INSERT INTO audit_entries (id, subject, reader, memory_ids, at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(
        entry.id,
        entry.subject,
        entry.reader,
        JSON.stringify(entry.memoryIds),
        entry.at.getTime(),
      );
  }

  async listAuditEntries(subject: PersonId, page: { limit: number; before?: Date }) {
    const rows = this.#db
      .prepare(
        `SELECT * FROM audit_entries WHERE subject = ? AND at < ?
         ORDER BY at DESC, rowid DESC LIMIT ?`,
      )
      .all(subject, page.before?.getTime() ?? Number.MAX_SAFE_INTEGER, page.limit) as Row[];
    return rows.map(
      (row): AuditEntry => ({
        id: row.id as string,
        subject: row.subject as PersonId,
        reader: row.reader as PersonId,
        memoryIds: JSON.parse(row.memory_ids as string) as string[],
        at: new Date(row.at as number),
      }),
    );
  }
}

function migrate(db: Database.Database) {
  const applied = db.pragma('user_version', { simple: true }) as number;
  if (applied > MIGRATIONS.length) {
    throw new Error(
      `The database was created by a newer version of Atrium (schema ${applied}, this version knows ${MIGRATIONS.length}).`,
    );
  }
  for (const [index, sql] of MIGRATIONS.entries()) {
    if (index < applied) {
      continue;
    }
    db.transaction(() => {
      db.exec(sql);
      db.pragma(`user_version = ${index + 1}`);
    })();
  }
}

function toMember(row: Row): Member {
  return {
    id: row.id as PersonId,
    displayName: row.display_name as string,
    createdAt: new Date(row.created_at as number),
  };
}

function toMemory(row: Row): Memory {
  return {
    id: row.id as string,
    owner: row.owner as PersonId,
    text: row.text as string,
    placement: row.placement as StoredPlacement,
    placedBy: row.placed_by as PlacedBy,
    reasons: JSON.parse(row.reasons as string) as Memory['reasons'],
    createdAt: new Date(row.created_at as number),
    updatedAt: new Date(row.updated_at as number),
  };
}

function toAccess(row: Row): Access {
  return {
    owner: row.owner as PersonId,
    viewer: row.viewer as PersonId,
    state: row.state as Access['state'],
    createdAt: new Date(row.created_at as number),
    updatedAt: new Date(row.updated_at as number),
  };
}
