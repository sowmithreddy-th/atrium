import type {
  Access,
  AtriumStore,
  AuditEntry,
  Block,
  Connection,
  Credential,
  Member,
  MemberAccount,
  Memory,
  PersonId,
  PlacedBy,
  RegisteredClient,
  SavedVia,
  SignInLink,
  StoredPlacement,
  WebSession,
} from '@atrium-ai/core';
import Database from 'better-sqlite3';
import { FieldCipher, isLocked } from './cipher.js';
import { MIGRATIONS } from './migrations.js';

type Row = Record<string, unknown>;

/** Locks values on the way into the file and opens them on the way out. */
interface Locker {
  lock(value: string, place: string): string;
  open(value: string, place: string): string;
}

/** The setting that proves a key is the one the database was locked with. */
const KEY_CHECK = 'encryption_check';

/** Without a key, values are written as they are, and a locked one cannot be read. */
const NO_KEY: Locker = {
  lock: (value) => value,
  open(value) {
    if (isLocked(value)) {
      throw new Error('This database is locked with an encryption key, and none was given.');
    }
    return value;
  },
};

/** With a key, every value is locked; a value from before the key was set is read as it is. */
function keyLocker(key: string): Locker {
  const cipher = new FieldCipher(key);
  return {
    lock: (value, place) => cipher.lock(value, place),
    open: (value, place) => (isLocked(value) ? cipher.open(value, place) : value),
  };
}

const memoryText = (id: string) => `memory:${id}:text`;
const memoryReasons = (id: string) => `memory:${id}:reasons`;
const setting = (name: string) => `setting:${name}`;

/**
 * An `AtriumStore` in a SQLite file. Open it with `SqliteStore.open(path)`; pass `':memory:'` for a
 * database that lives only as long as the process.
 *
 * Given `{ key }`, it locks what the file keeps about people (each memory's text and reasons, and
 * every setting, the model's API key among them) so a copy of the file cannot be read without the
 * key. The first time a key is given to an unlocked file, everything already in it is locked and the
 * old readable copies are wiped from the file. A locked file opened without its key, or with
 * another key, refuses to open.
 */
export class SqliteStore implements AtriumStore {
  readonly #db: Database.Database;
  readonly #locker: Locker;

  private constructor(db: Database.Database, locker: Locker) {
    this.#db = db;
    this.#locker = locker;
  }

  static open(path: string, options: { key?: string | undefined } = {}): SqliteStore {
    const db = new Database(path);
    try {
      db.pragma('journal_mode = WAL');
      db.pragma('foreign_keys = ON');
      db.pragma('busy_timeout = 5000');
      // A deleted memory is overwritten in the file, not only unlinked.
      db.pragma('secure_delete = ON');
      migrate(db);
      const locker = options.key === undefined ? NO_KEY : keyLocker(options.key);
      if (lockEverything(db, locker, options.key !== undefined) && path !== ':memory:') {
        // Rewrites the file without the pages that held the readable copies.
        db.exec('VACUUM');
        db.pragma('wal_checkpoint(TRUNCATE)');
      }
      return new SqliteStore(db, locker);
    } catch (error) {
      db.close();
      throw error;
    }
  }

  close(): void {
    this.#db.close();
  }

  #toMemory(row: Row): Memory {
    return toMemory(row, this.#locker);
  }

  async addMember(member: Member) {
    const result = this.#db
      .prepare(
        'INSERT INTO members (id, display_name, admin, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
      )
      .run(member.id, member.displayName, member.admin ? 1 : 0, member.createdAt.getTime());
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

  async setAdmin(id: PersonId, admin: boolean) {
    this.#db.prepare('UPDATE members SET admin = ? WHERE id = ?').run(admin ? 1 : 0, id);
  }

  async hideGuide(id: PersonId, at: Date) {
    this.#db
      .prepare('UPDATE members SET guide_hidden_at = coalesce(guide_hidden_at, ?) WHERE id = ?')
      .run(at.getTime(), id);
  }

  async guideHidden(id: PersonId) {
    const row = this.#db.prepare('SELECT guide_hidden_at FROM members WHERE id = ?').get(id) as
      | { guide_hidden_at: number | null }
      | undefined;
    return row?.guide_hidden_at != null;
  }

  async removeMember(id: PersonId) {
    // Every table that names a member cascades from it, except other people's audit entries,
    // which keep the record of what this member read.
    return this.#db.prepare('DELETE FROM members WHERE id = ?').run(id).changes === 1;
  }

  async listMemberAccounts(now: Date) {
    const rows = this.#db
      .prepare(
        `SELECT members.*, (
           SELECT MAX(expires_at) FROM sign_in_links
           WHERE member = members.id AND used_at IS NULL AND expires_at > ?
         ) AS link_expires_at
         FROM members ORDER BY id`,
      )
      .all(now.getTime()) as Row[];
    return rows.map(
      (row): MemberAccount => ({
        member: toMember(row),
        hasPassword: row.password_hash !== null,
        linkExpiresAt:
          row.link_expires_at === null ? undefined : new Date(row.link_expires_at as number),
      }),
    );
  }

  async getPasswordHash(member: PersonId) {
    const row = this.#db.prepare('SELECT password_hash FROM members WHERE id = ?').get(member) as
      | { password_hash: string | null }
      | undefined;
    return row?.password_hash ?? undefined;
  }

  async setPasswordHash(member: PersonId, hash: string) {
    this.#db.prepare('UPDATE members SET password_hash = ? WHERE id = ?').run(hash, member);
  }

  async replaceSignInLink(link: SignInLink) {
    this.#db.transaction(() => {
      this.#db.prepare('DELETE FROM sign_in_links WHERE member = ?').run(link.member);
      this.#db
        .prepare(
          `INSERT INTO sign_in_links (hash, member, created_at, expires_at, used_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(
          link.hash,
          link.member,
          link.createdAt.getTime(),
          link.expiresAt.getTime(),
          link.usedAt?.getTime() ?? null,
        );
    })();
  }

  async findSignInLink(hash: string) {
    const row = this.#db.prepare('SELECT * FROM sign_in_links WHERE hash = ?').get(hash) as
      | Row
      | undefined;
    return row && toSignInLink(row);
  }

  async takeSignInLink(hash: string, at: Date) {
    return this.#db
      .transaction(() => {
        const row = this.#db.prepare('SELECT * FROM sign_in_links WHERE hash = ?').get(hash) as
          | Row
          | undefined;
        if (!row) {
          return undefined;
        }
        this.#db
          .prepare('UPDATE sign_in_links SET used_at = COALESCE(used_at, ?) WHERE hash = ?')
          .run(at.getTime(), hash);
        return { link: toSignInLink(row), alreadyUsed: row.used_at !== null };
      })
      .immediate();
  }

  async getSettings() {
    const rows = this.#db.prepare('SELECT name, value FROM settings').all() as {
      name: string;
      value: string;
    }[];
    return Object.fromEntries(
      rows
        .filter((row) => row.name !== KEY_CHECK)
        .map((row) => [row.name, this.#locker.open(row.value, setting(row.name))]),
    );
  }

  async putSettings(values: Readonly<Record<string, string | null>>) {
    const put = this.#db.prepare(
      'INSERT INTO settings (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value',
    );
    const remove = this.#db.prepare('DELETE FROM settings WHERE name = ?');
    this.#db.transaction(() => {
      for (const [name, value] of Object.entries(values)) {
        if (value === null) {
          remove.run(name);
        } else {
          put.run(name, this.#locker.lock(value, setting(name)));
        }
      }
    })();
  }

  async addToken(token: {
    hash: string;
    member: PersonId;
    createdAt: Date;
    label?: string | undefined;
  }) {
    this.#db
      .prepare('INSERT INTO tokens (hash, member, created_at, label) VALUES (?, ?, ?, ?)')
      .run(token.hash, token.member, token.createdAt.getTime(), token.label ?? null);
  }

  async countTokens(member: PersonId) {
    const row = this.#db
      .prepare('SELECT COUNT(*) AS count FROM tokens WHERE member = ?')
      .get(member) as { count: number };
    return row.count;
  }

  async findToken(hash: string) {
    const row = this.#db.prepare('SELECT member, label FROM tokens WHERE hash = ?').get(hash) as
      | { member: PersonId; label: string | null }
      | undefined;
    return row && { member: row.member, label: row.label ?? undefined };
  }

  async revokeTokens(member: PersonId) {
    return this.#db.prepare('DELETE FROM tokens WHERE member = ?').run(member).changes;
  }

  async addMemories(memories: readonly Memory[]) {
    const insert = this.#db.prepare(
      `INSERT INTO memories (id, owner, text, placement, placed_by, reasons, saved_via, saved_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    this.#db.transaction(() => {
      for (const memory of memories) {
        const via = memory.savedVia;
        insert.run(
          memory.id,
          memory.owner,
          this.#locker.lock(memory.text, memoryText(memory.id)),
          memory.placement,
          memory.placedBy,
          this.#locker.lock(JSON.stringify(memory.reasons), memoryReasons(memory.id)),
          via?.kind ?? null,
          via?.kind === 'assistant' ? via.name : null,
          memory.createdAt.getTime(),
          memory.updatedAt.getTime(),
        );
      }
    })();
  }

  async getMemory(id: string) {
    const row = this.#db.prepare('SELECT * FROM memories WHERE id = ?').get(id) as Row | undefined;
    return row && this.#toMemory(row);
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
    return rows.map((row) => this.#toMemory(row));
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
  async addClient(client: RegisteredClient) {
    this.#db
      .prepare('INSERT INTO clients (id, name, redirect_uris, created_at) VALUES (?, ?, ?, ?)')
      .run(client.id, client.name, JSON.stringify(client.redirectUris), client.createdAt.getTime());
  }

  async getClient(id: string) {
    const row = this.#db.prepare('SELECT * FROM clients WHERE id = ?').get(id) as Row | undefined;
    return (
      row && {
        id: row.id as string,
        name: row.name as string,
        redirectUris: JSON.parse(row.redirect_uris as string) as string[],
        createdAt: new Date(row.created_at as number),
      }
    );
  }

  async addConnection(connection: Connection) {
    this.#db
      .prepare(
        `INSERT INTO connections (id, member, client_id, client_name, created_at, last_used_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        connection.id,
        connection.member,
        connection.clientId,
        connection.clientName,
        connection.createdAt.getTime(),
        connection.lastUsedAt.getTime(),
      );
  }

  async getConnection(id: string) {
    const row = this.#db.prepare('SELECT * FROM connections WHERE id = ?').get(id) as
      | Row
      | undefined;
    return row && toConnection(row);
  }

  async listConnections(member: PersonId) {
    const rows = this.#db
      .prepare('SELECT * FROM connections WHERE member = ? ORDER BY last_used_at DESC, rowid DESC')
      .all(member) as Row[];
    return rows.map(toConnection);
  }

  async touchConnection(id: string, at: Date) {
    this.#db.prepare('UPDATE connections SET last_used_at = ? WHERE id = ?').run(at.getTime(), id);
  }

  async deleteConnection(id: string) {
    return this.#db.prepare('DELETE FROM connections WHERE id = ?').run(id).changes === 1;
  }

  async deleteConnectionsOf(member: PersonId) {
    return this.#db.prepare('DELETE FROM connections WHERE member = ?').run(member).changes;
  }

  async addCredentials(credentials: readonly Credential[]) {
    const insert = this.#db.prepare(
      `INSERT INTO credentials (hash, kind, connection, data, expires_at, used_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    this.#db.transaction(() => {
      for (const credential of credentials) {
        insert.run(
          credential.hash,
          credential.kind,
          credential.connection ?? null,
          JSON.stringify(credential.data),
          credential.expiresAt.getTime(),
          credential.usedAt?.getTime() ?? null,
        );
      }
    })();
  }

  async findCredential(hash: string, kind: Credential['kind']) {
    const row = this.#db
      .prepare('SELECT * FROM credentials WHERE hash = ? AND kind = ?')
      .get(hash, kind) as Row | undefined;
    return row && toCredential(row);
  }

  async takeCredential(hash: string, kind: Credential['kind'], at: Date) {
    return this.#db
      .transaction(() => {
        const row = this.#db
          .prepare('SELECT * FROM credentials WHERE hash = ? AND kind = ?')
          .get(hash, kind) as Row | undefined;
        if (!row) {
          return undefined;
        }
        this.#db
          .prepare('UPDATE credentials SET used_at = COALESCE(used_at, ?) WHERE hash = ?')
          .run(at.getTime(), hash);
        return { credential: toCredential(row), alreadyUsed: row.used_at !== null };
      })
      .immediate();
  }

  async deleteExpiredCredentials(before: Date) {
    this.#db.prepare('DELETE FROM credentials WHERE expires_at < ?').run(before.getTime());
  }

  async addWebSession(session: WebSession) {
    this.#db
      .prepare(
        `INSERT INTO web_sessions (hash, member, created_at, last_used_at, expires_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        session.hash,
        session.member,
        session.createdAt.getTime(),
        session.lastUsedAt.getTime(),
        session.expiresAt.getTime(),
      );
  }

  async findWebSession(hash: string) {
    const row = this.#db.prepare('SELECT * FROM web_sessions WHERE hash = ?').get(hash) as
      | Row
      | undefined;
    return row && toWebSession(row);
  }

  async touchWebSession(hash: string, lastUsedAt: Date, expiresAt: Date) {
    this.#db
      .prepare('UPDATE web_sessions SET last_used_at = ?, expires_at = ? WHERE hash = ?')
      .run(lastUsedAt.getTime(), expiresAt.getTime(), hash);
  }

  async deleteWebSession(hash: string) {
    return this.#db.prepare('DELETE FROM web_sessions WHERE hash = ?').run(hash).changes === 1;
  }

  async deleteWebSessionsOf(member: PersonId) {
    return this.#db.prepare('DELETE FROM web_sessions WHERE member = ?').run(member).changes;
  }

  async deleteExpiredWebSessions(before: Date) {
    this.#db.prepare('DELETE FROM web_sessions WHERE expires_at <= ?').run(before.getTime());
  }
}

/**
 * Checks the key against the database and locks anything still readable. Returns true when it
 * locked something, so the caller can wipe the old copies from the file.
 */
function lockEverything(db: Database.Database, locker: Locker, keyed: boolean): boolean {
  const check = db.prepare('SELECT value FROM settings WHERE name = ?').get(KEY_CHECK) as
    | { value: string }
    | undefined;
  if (!keyed) {
    if (check) {
      throw new Error('This database is locked with an encryption key, and none was given.');
    }
    return false;
  }
  if (check) {
    try {
      locker.open(check.value, setting(KEY_CHECK));
    } catch {
      throw new Error('This encryption key does not open this database.');
    }
  }
  const memories = (db.prepare('SELECT id, text, reasons FROM memories').all() as Row[]).filter(
    (row) => !isLocked(row.text as string) || !isLocked(row.reasons as string),
  );
  const settings = (db.prepare('SELECT name, value FROM settings').all() as Row[]).filter(
    (row) => !isLocked(row.value as string),
  );
  if (check && memories.length === 0 && settings.length === 0) {
    return false;
  }
  const lock = (value: string, place: string) =>
    isLocked(value) ? value : locker.lock(value, place);
  db.transaction(() => {
    const updateMemory = db.prepare('UPDATE memories SET text = ?, reasons = ? WHERE id = ?');
    for (const row of memories) {
      const id = row.id as string;
      updateMemory.run(
        lock(row.text as string, memoryText(id)),
        lock(row.reasons as string, memoryReasons(id)),
        id,
      );
    }
    const updateSetting = db.prepare('UPDATE settings SET value = ? WHERE name = ?');
    for (const row of settings) {
      const name = row.name as string;
      updateSetting.run(locker.lock(row.value as string, setting(name)), name);
    }
    if (!check) {
      db.prepare('INSERT INTO settings (name, value) VALUES (?, ?)').run(
        KEY_CHECK,
        locker.lock('atrium', setting(KEY_CHECK)),
      );
    }
  })();
  return memories.length > 0 || settings.length > 0;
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
    admin: row.admin === 1,
    createdAt: new Date(row.created_at as number),
  };
}

function toSignInLink(row: Row): SignInLink {
  return {
    hash: row.hash as string,
    member: row.member as PersonId,
    createdAt: new Date(row.created_at as number),
    expiresAt: new Date(row.expires_at as number),
    usedAt: row.used_at === null ? undefined : new Date(row.used_at as number),
  };
}

function toMemory(row: Row, locker: Locker): Memory {
  const id = row.id as string;
  return {
    id,
    owner: row.owner as PersonId,
    text: locker.open(row.text as string, memoryText(id)),
    placement: row.placement as StoredPlacement,
    placedBy: row.placed_by as PlacedBy,
    reasons: JSON.parse(locker.open(row.reasons as string, memoryReasons(id))) as Memory['reasons'],
    ...savedVia(row),
    createdAt: new Date(row.created_at as number),
    updatedAt: new Date(row.updated_at as number),
  };
}

function savedVia(row: Row): { savedVia?: SavedVia } {
  switch (row.saved_via) {
    case 'page':
      return { savedVia: { kind: 'page' } };
    case 'api':
      return { savedVia: { kind: 'api' } };
    case 'assistant':
      return { savedVia: { kind: 'assistant', name: (row.saved_by as string | null) ?? '' } };
    default:
      return {};
  }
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

function toConnection(row: Row): Connection {
  return {
    id: row.id as string,
    member: row.member as PersonId,
    clientId: row.client_id as string,
    clientName: row.client_name as string,
    createdAt: new Date(row.created_at as number),
    lastUsedAt: new Date(row.last_used_at as number),
  };
}

function toCredential(row: Row): Credential {
  return {
    hash: row.hash as string,
    kind: row.kind as Credential['kind'],
    connection: (row.connection as string | null) ?? undefined,
    data: JSON.parse(row.data as string) as Record<string, string>,
    expiresAt: new Date(row.expires_at as number),
    usedAt: row.used_at === null ? undefined : new Date(row.used_at as number),
  };
}

function toWebSession(row: Row): WebSession {
  return {
    hash: row.hash as string,
    member: row.member as PersonId,
    createdAt: new Date(row.created_at as number),
    lastUsedAt: new Date(row.last_used_at as number),
    expiresAt: new Date(row.expires_at as number),
  };
}
