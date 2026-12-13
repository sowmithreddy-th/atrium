import type {
  Access,
  AccountEvent,
  AtriumStore,
  Block,
  Connection,
  Credential,
  Member,
  MemberAccount,
  Memory,
  PersonId,
  Photo,
  PlacedBy,
  Readers,
  RegisteredClient,
  SavedVia,
  SignInLink,
  StoredPlacement,
  VaultRecord,
  WebSession,
  Withheld,
} from '@atrium-ai/core';
import { FieldCipher, isLocked } from './cipher.js';
import { MIGRATIONS } from './migrations.js';
import type { SqlDatabase } from './sql-database.js';

type Row = Record<string, unknown>;

/** Locks values on the way into the file and opens them on the way out. */
export interface Locker {
  lock(value: string, place: string): Promise<string>;
  open(value: string, place: string): Promise<string>;
}

/** The setting that proves a key is the one the database was locked with. */
const KEY_CHECK = 'encryption_check';

/** Without a key, values are written as they are, and a locked one cannot be read. */
const NO_KEY: Locker = {
  lock: async (value) => value,
  async open(value) {
    if (isLocked(value)) {
      throw new Error('This database is locked with an encryption key, and none was given.');
    }
    return value;
  },
};

/** With a key, every value is locked; a value from before the key was set is read as it is. */
async function keyLocker(key: string): Promise<Locker> {
  const cipher = await FieldCipher.create(key);
  return {
    lock: (value, place) => cipher.lock(value, place),
    open: async (value, place) => (isLocked(value) ? cipher.open(value, place) : value),
  };
}

/** Every column of `members` but its id; a test checks this against the table. */
export const MEMBER_COLUMNS = [
  'display_name',
  'created_at',
  'admin',
  'password_hash',
  'guide_hidden_at',
  'readers',
  'announcement_closed',
  'elsewhere',
] as const;

/** Every column that names a member, as [table, column]; a test checks this against the tables. */
export const MEMBER_REFERENCES = [
  ['tokens', 'member'],
  ['memories', 'owner'],
  ['access', 'owner'],
  ['access', 'viewer'],
  ['blocks', 'blocker'],
  ['blocks', 'blocked'],
  ['withheld', 'owner'],
  ['withheld', 'person'],
  ['connections', 'member'],
  ['web_sessions', 'member'],
  ['sign_in_links', 'member'],
  ['account_events', 'member'],
  ['vaults', 'member'],
  ['answers', 'subject'],
  ['photos', 'member'],
] as const;

const memoryText = (id: string) => `memory:${id}:text`;
const memoryReasons = (id: string) => `memory:${id}:reasons`;
const setting = (name: string) => `setting:${name}`;
/** By version, not member: an id can change before its member joins. */
const photoData = (version: string) => `photo:${version}`;

/**
 * An `AtriumStore` in any SQLite database that provides `SqlDatabase`: a file (see `SqliteStore`)
 * or a Cloudflare Durable Object's own database.
 *
 * Given `{ key }`, it locks what the database keeps about people (each memory's text and reasons,
 * and every setting, the model's API key among them) so a copy of it cannot be read without the
 * key. The first time a key is given to an unlocked database, everything already in it is locked
 * and the old readable copies are wiped where the database allows. A locked database opened without
 * its key, or with another key, refuses to open.
 */
export class SqlStore implements AtriumStore {
  readonly #db: SqlDatabase;
  readonly #locker: Locker;

  protected constructor(db: SqlDatabase, locker: Locker) {
    this.#db = db;
    this.#locker = locker;
  }

  /** Brings the database's tables up to date and checks the key, then returns the store. */
  static async fromDatabase(
    db: SqlDatabase,
    options: { key?: string | undefined } = {},
  ): Promise<SqlStore> {
    return new SqlStore(db, await prepareDatabase(db, options.key));
  }

  #toMemory(row: Row): Promise<Memory> {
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

  async putCard(card: { id: PersonId; displayName: string; createdAt: Date }) {
    this.#db
      .prepare(
        `INSERT INTO members (id, display_name, admin, created_at, elsewhere) VALUES (?, ?, 0, ?, 1)
         ON CONFLICT (id) DO UPDATE SET display_name = excluded.display_name WHERE members.elsewhere = 1`,
      )
      .run(card.id, card.displayName, card.createdAt.getTime());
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

  async setDisplayName(id: PersonId, displayName: string) {
    this.#db.prepare('UPDATE members SET display_name = ? WHERE id = ?').run(displayName, id);
  }

  async changeIdBeforeJoining(from: PersonId, to: PersonId) {
    return this.#db.transaction(() => {
      const row = this.#db.prepare('SELECT password_hash FROM members WHERE id = ?').get(from) as
        | { password_hash: string | null }
        | undefined;
      if (!row) return 'missing' as const;
      if (row.password_hash !== null) return 'joined' as const;
      if (from === to) return 'changed' as const;
      if (this.#db.prepare('SELECT 1 FROM members WHERE id = ?').get(to)) return 'taken' as const;
      // The new row first, then everything that names the old one, then the old row: deleting it
      // earlier would take every row that names it along (they cascade).
      const columns = MEMBER_COLUMNS.join(', ');
      this.#db
        .prepare(
          `INSERT INTO members (id, ${columns}) SELECT ?, ${columns} FROM members WHERE id = ?`,
        )
        .run(to, from);
      for (const [table, column] of MEMBER_REFERENCES) {
        this.#db.prepare(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ?`).run(to, from);
      }
      this.#db.prepare('DELETE FROM members WHERE id = ?').run(from);
      return 'changed' as const;
    });
  }

  async hideGuide(id: PersonId, at: Date) {
    this.#db
      .prepare('UPDATE members SET guide_hidden_at = coalesce(guide_hidden_at, ?) WHERE id = ?')
      .run(at.getTime(), id);
  }

  async closeAnnouncement(id: PersonId, announcement: string) {
    this.#db
      .prepare('UPDATE members SET announcement_closed = ? WHERE id = ?')
      .run(announcement, id);
  }

  async closedAnnouncement(id: PersonId) {
    const row = this.#db.prepare('SELECT announcement_closed FROM members WHERE id = ?').get(id) as
      | { announcement_closed: string | null }
      | undefined;
    return row?.announcement_closed ?? undefined;
  }

  async putPhoto(id: PersonId, photo: Photo | undefined) {
    if (!photo) {
      this.#db.prepare('DELETE FROM photos WHERE member = ?').run(id);
      return;
    }
    const data = await this.#locker.lock(
      Buffer.from(photo.data).toString('base64'),
      photoData(photo.version),
    );
    this.#db
      .prepare(
        `INSERT INTO photos (member, version, data) SELECT id, ?, ? FROM members WHERE id = ?
         ON CONFLICT (member) DO UPDATE SET version = excluded.version, data = excluded.data`,
      )
      .run(photo.version, data, id);
  }

  async getPhoto(id: PersonId): Promise<Photo | undefined> {
    const row = this.#db.prepare('SELECT version, data FROM photos WHERE member = ?').get(id) as
      | { version: string; data: string }
      | undefined;
    if (!row) {
      return undefined;
    }
    const data = await this.#locker.open(row.data, photoData(row.version));
    return { version: row.version, data: new Uint8Array(Buffer.from(data, 'base64')) };
  }

  async photoVersions(): Promise<ReadonlyMap<PersonId, string>> {
    const rows = this.#db.prepare('SELECT member, version FROM photos').all() as Row[];
    return new Map(rows.map((row) => [row.member as PersonId, row.version as string]));
  }

  async getReaders(id: PersonId): Promise<Readers> {
    const row = this.#db.prepare('SELECT readers FROM members WHERE id = ?').get(id) as
      | { readers: string }
      | undefined;
    return row?.readers === 'approved' ? 'approved' : 'everyone';
  }

  async setReaders(id: PersonId, readers: Readers) {
    this.#db.prepare('UPDATE members SET readers = ? WHERE id = ?').run(readers, id);
  }

  async guideHidden(id: PersonId) {
    const row = this.#db.prepare('SELECT guide_hidden_at FROM members WHERE id = ?').get(id) as
      | { guide_hidden_at: number | null }
      | undefined;
    return row?.guide_hidden_at != null;
  }

  async removeMember(id: PersonId) {
    // Every table that names a member cascades from it.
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

  async setPasswordHash(member: PersonId, hash: string, vault?: VaultRecord) {
    this.#db.transaction(() => {
      this.#db.prepare('UPDATE members SET password_hash = ? WHERE id = ?').run(hash, member);
      if (vault) {
        this.#writeVault(vault);
      }
    });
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
    });
  }

  async findSignInLink(hash: string) {
    const row = this.#db.prepare('SELECT * FROM sign_in_links WHERE hash = ?').get(hash) as
      | Row
      | undefined;
    return row && toSignInLink(row);
  }

  async takeSignInLink(hash: string, at: Date) {
    return this.#db.transaction(() => {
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
    });
  }

  async getSettings() {
    const rows = this.#db.prepare('SELECT name, value FROM settings').all() as {
      name: string;
      value: string;
    }[];
    return Object.fromEntries(
      await Promise.all(
        rows
          .filter((row) => row.name !== KEY_CHECK)
          .map(async (row) => [row.name, await this.#locker.open(row.value, setting(row.name))]),
      ),
    );
  }

  async putSettings(values: Readonly<Record<string, string | null>>) {
    const put = this.#db.prepare(
      'INSERT INTO settings (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value',
    );
    const remove = this.#db.prepare('DELETE FROM settings WHERE name = ?');
    // Locked first: a transaction cannot wait.
    const locked = await Promise.all(
      Object.entries(values).map(async ([name, value]) => [
        name,
        value === null ? null : await this.#locker.lock(value, setting(name)),
      ]),
    );
    this.#db.transaction(() => {
      for (const [name, value] of locked) {
        if (value === null) {
          remove.run(name as string);
        } else {
          put.run(name as string, value as string);
        }
      }
    });
  }

  async addToken(token: {
    hash: string;
    member: PersonId;
    createdAt: Date;
    label?: string | undefined;
    vault?: string | undefined;
  }) {
    this.#db
      .prepare('INSERT INTO tokens (hash, member, created_at, label, vault) VALUES (?, ?, ?, ?, ?)')
      .run(
        token.hash,
        token.member,
        token.createdAt.getTime(),
        token.label ?? null,
        token.vault ?? null,
      );
  }

  async countTokens(member: PersonId) {
    const row = this.#db
      .prepare('SELECT COUNT(*) AS count FROM tokens WHERE member = ?')
      .get(member) as { count: number };
    return row.count;
  }

  async findToken(hash: string) {
    const row = this.#db
      .prepare('SELECT member, label, vault FROM tokens WHERE hash = ?')
      .get(hash) as { member: PersonId; label: string | null; vault: string | null } | undefined;
    return (
      row && { member: row.member, label: row.label ?? undefined, vault: row.vault ?? undefined }
    );
  }

  async getVault(member: PersonId) {
    const row = this.#db.prepare('SELECT * FROM vaults WHERE member = ?').get(member) as
      | Row
      | undefined;
    return (
      row && {
        member: row.member as PersonId,
        keyId: row.key_id as string,
        publicKey: row.public_key as string,
        passwordCopy: (row.password_copy as string | null) ?? undefined,
        recoveryCopy: (row.recovery_copy as string | null) ?? undefined,
        createdAt: new Date(row.created_at as number),
      }
    );
  }

  async putVault(record: VaultRecord) {
    this.#writeVault(record);
  }

  #writeVault(record: VaultRecord) {
    this.#db
      .prepare(
        `INSERT OR REPLACE INTO vaults (member, key_id, public_key, password_copy, recovery_copy, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        record.member,
        record.keyId,
        record.publicKey,
        record.passwordCopy ?? null,
        record.recoveryCopy ?? null,
        record.createdAt.getTime(),
      );
  }

  async forgetVaultCopies(member: PersonId) {
    this.#db.transaction(() => {
      this.#db.prepare('UPDATE tokens SET vault = NULL WHERE member = ?').run(member);
      this.#db.prepare('UPDATE web_sessions SET vault = NULL WHERE member = ?').run(member);
    });
  }

  async revokeTokens(member: PersonId) {
    return this.#db.prepare('DELETE FROM tokens WHERE member = ?').run(member).changes;
  }

  async addMemories(memories: readonly Memory[]) {
    const insert = this.#db.prepare(
      `INSERT INTO memories (id, owner, text, placement, placed_by, reasons, saved_via, saved_by, audience, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    // Locked first: a transaction cannot wait.
    const locked = await Promise.all(
      memories.map(async (memory) => ({
        memory,
        text: await this.#locker.lock(memory.text, memoryText(memory.id)),
        reasons: await this.#locker.lock(JSON.stringify(memory.reasons), memoryReasons(memory.id)),
      })),
    );
    this.#db.transaction(() => {
      for (const { memory, text, reasons } of locked) {
        const via = memory.savedVia;
        insert.run(
          memory.id,
          memory.owner,
          text,
          memory.placement,
          memory.placedBy,
          reasons,
          via?.kind ?? null,
          via?.kind === 'assistant' ? via.name : null,
          memory.audience ? JSON.stringify(memory.audience) : null,
          memory.createdAt.getTime(),
          memory.updatedAt.getTime(),
        );
      }
    });
  }

  async getMemory(id: string) {
    const row = this.#db.prepare('SELECT * FROM memories WHERE id = ?').get(id) as Row | undefined;
    return row && (await this.#toMemory(row));
  }

  async listMemories(
    owner: PersonId,
    filter: {
      placement?: StoredPlacement | undefined;
      replaced?: 'include' | 'only' | undefined;
    } = {},
  ) {
    const replaced =
      filter.replaced === 'include'
        ? ''
        : filter.replaced === 'only'
          ? ' AND replaced_by IS NOT NULL'
          : ' AND replaced_by IS NULL';
    const rows = (
      filter.placement
        ? this.#db
            .prepare(
              `SELECT * FROM memories WHERE owner = ? AND placement = ?${replaced} ORDER BY created_at DESC, rowid DESC`,
            )
            .all(owner, filter.placement)
        : this.#db
            .prepare(
              `SELECT * FROM memories WHERE owner = ?${replaced} ORDER BY created_at DESC, rowid DESC`,
            )
            .all(owner)
    ) as Row[];
    return Promise.all(rows.map((row) => this.#toMemory(row)));
  }

  async setAudience(id: string, audience: readonly string[] | undefined) {
    this.#db
      .prepare('UPDATE memories SET audience = ? WHERE id = ?')
      .run(audience ? JSON.stringify(audience) : null, id);
  }

  async setReplaced(id: string, replaced: { by: string; at: Date } | undefined) {
    this.#db
      .prepare('UPDATE memories SET replaced_by = ?, replaced_at = ? WHERE id = ?')
      .run(replaced?.by ?? null, replaced?.at.getTime() ?? null, id);
  }

  async setPlacement(
    id: string,
    change: {
      placement: StoredPlacement;
      placedBy: PlacedBy;
      updatedAt: Date;
      text?: string | undefined;
      reasons?: Memory['reasons'] | undefined;
    },
  ) {
    const text =
      change.text === undefined ? undefined : await this.#locker.lock(change.text, memoryText(id));
    const reasons =
      change.reasons === undefined
        ? undefined
        : await this.#locker.lock(JSON.stringify(change.reasons), memoryReasons(id));
    this.#db
      .prepare(
        `UPDATE memories SET placement = ?, placed_by = ?, updated_at = ?,
           text = COALESCE(?, text), reasons = COALESCE(?, reasons) WHERE id = ?`,
      )
      .run(
        change.placement,
        change.placedBy,
        change.updatedAt.getTime(),
        text ?? null,
        reasons ?? null,
        id,
      );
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
         WHERE (? IS NULL OR owner = ?) AND (? IS NULL OR viewer = ?)
         ORDER BY created_at, owner, viewer`,
      )
      .all(
        query.owner ?? null,
        query.owner ?? null,
        query.viewer ?? null,
        query.viewer ?? null,
      ) as Row[];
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
          'DELETE FROM access WHERE (owner = ? AND viewer = ?) OR (owner = ? AND viewer = ?)',
        )
        .run(block.blocker, block.blocked, block.blocked, block.blocker);
    });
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
           WHERE (blocker = ? AND blocked = ?) OR (blocker = ? AND blocked = ?) LIMIT 1`,
        )
        .get(a, b, b, a) !== undefined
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

  async withhold(withheld: Withheld) {
    this.#db
      .prepare(
        'INSERT INTO withheld (owner, person, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
      )
      .run(withheld.owner, withheld.person, withheld.createdAt.getTime());
  }

  async unwithhold(owner: PersonId, person: PersonId) {
    return (
      this.#db.prepare('DELETE FROM withheld WHERE owner = ? AND person = ?').run(owner, person)
        .changes === 1
    );
  }

  async isWithheld(owner: PersonId, person: PersonId) {
    return (
      this.#db
        .prepare('SELECT 1 FROM withheld WHERE owner = ? AND person = ? LIMIT 1')
        .get(owner, person) !== undefined
    );
  }

  async listWithheld(owner: PersonId) {
    const rows = this.#db
      .prepare('SELECT * FROM withheld WHERE owner = ? ORDER BY created_at DESC')
      .all(owner) as Row[];
    return rows.map(
      (row): Withheld => ({
        owner: row.owner as PersonId,
        person: row.person as PersonId,
        createdAt: new Date(row.created_at as number),
      }),
    );
  }

  async addAccountEvent(event: AccountEvent) {
    this.#db
      .prepare('INSERT INTO account_events (member, kind, made_by, at) VALUES (?, ?, ?, ?)')
      .run(event.member, event.kind, event.by ?? null, event.at.getTime());
  }

  async listAccountEvents(member: PersonId, limit: number) {
    const rows = this.#db
      .prepare('SELECT * FROM account_events WHERE member = ? ORDER BY at DESC, rowid DESC LIMIT ?')
      .all(member, limit) as Row[];
    return rows.map(
      (row): AccountEvent => ({
        member: row.member as PersonId,
        kind: row.kind as AccountEvent['kind'],
        by: (row.made_by as PersonId | null) ?? undefined,
        at: new Date(row.at as number),
      }),
    );
  }

  async addAnswer(subject: PersonId, at: Date) {
    this.#db.prepare('INSERT INTO answers (subject, at) VALUES (?, ?)').run(subject, at.getTime());
  }

  async countAnswers(subject: PersonId, since: Date) {
    const row = this.#db
      .prepare('SELECT COUNT(*) AS count FROM answers WHERE subject = ? AND at >= ?')
      .get(subject, since.getTime()) as { count: number };
    return row.count;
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
    });
  }

  async findCredential(hash: string, kind: Credential['kind']) {
    const row = this.#db
      .prepare('SELECT * FROM credentials WHERE hash = ? AND kind = ?')
      .get(hash, kind) as Row | undefined;
    return row && toCredential(row);
  }

  async takeCredential(hash: string, kind: Credential['kind'], at: Date) {
    return this.#db.transaction(() => {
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
    });
  }

  async deleteExpiredCredentials(before: Date) {
    this.#db.prepare('DELETE FROM credentials WHERE expires_at < ?').run(before.getTime());
  }

  async addWebSession(session: WebSession) {
    this.#db
      .prepare(
        `INSERT INTO web_sessions (hash, member, created_at, last_used_at, expires_at, vault)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        session.hash,
        session.member,
        session.createdAt.getTime(),
        session.lastUsedAt.getTime(),
        session.expiresAt.getTime(),
        session.vault ?? null,
      );
  }

  async setWebSessionVault(hash: string, vault: string | undefined) {
    this.#db.prepare('UPDATE web_sessions SET vault = ? WHERE hash = ?').run(vault ?? null, hash);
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
async function lockEverything(db: SqlDatabase, locker: Locker, keyed: boolean): Promise<boolean> {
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
      await locker.open(check.value, setting(KEY_CHECK));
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
  const photos = (db.prepare('SELECT member, version, data FROM photos').all() as Row[]).filter(
    (row) => !isLocked(row.data as string),
  );
  if (check && memories.length === 0 && settings.length === 0 && photos.length === 0) {
    return false;
  }
  const lock = async (value: string, place: string) =>
    isLocked(value) ? value : locker.lock(value, place);
  // Everything is locked first, then written in one transaction, which cannot wait.
  const lockedMemories = await Promise.all(
    memories.map(async (row) => {
      const id = row.id as string;
      return {
        id,
        text: await lock(row.text as string, memoryText(id)),
        reasons: await lock(row.reasons as string, memoryReasons(id)),
      };
    }),
  );
  const lockedSettings = await Promise.all(
    settings.map(async (row) => {
      const name = row.name as string;
      return { name, value: await locker.lock(row.value as string, setting(name)) };
    }),
  );
  const lockedPhotos = await Promise.all(
    photos.map(async (row) => ({
      member: row.member as string,
      data: await locker.lock(row.data as string, photoData(row.version as string)),
    })),
  );
  const keyCheck = check ? undefined : await locker.lock('atrium', setting(KEY_CHECK));
  db.transaction(() => {
    const updateMemory = db.prepare('UPDATE memories SET text = ?, reasons = ? WHERE id = ?');
    for (const memory of lockedMemories) {
      updateMemory.run(memory.text, memory.reasons, memory.id);
    }
    const updateSetting = db.prepare('UPDATE settings SET value = ? WHERE name = ?');
    for (const { name, value } of lockedSettings) {
      updateSetting.run(value, name);
    }
    const updatePhoto = db.prepare('UPDATE photos SET data = ? WHERE member = ?');
    for (const photo of lockedPhotos) {
      updatePhoto.run(photo.data, photo.member);
    }
    if (keyCheck !== undefined) {
      db.prepare('INSERT INTO settings (name, value) VALUES (?, ?)').run(KEY_CHECK, keyCheck);
    }
  });
  return memories.length > 0 || settings.length > 0 || photos.length > 0;
}

/**
 * True when the database was locked with an encryption key, so it must never be given a new one.
 * Reads only; a database with no tables yet is not locked.
 */
export function isLockedDatabase(db: SqlDatabase): boolean {
  const table = db
    .prepare("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'settings'")
    .get();
  return (
    table !== undefined &&
    db.prepare('SELECT 1 AS found FROM settings WHERE name = ?').get(KEY_CHECK) !== undefined
  );
}

/** Migrates the database and checks the key; wipes the old readable copies if it locked any. */
export async function prepareDatabase(db: SqlDatabase, key: string | undefined): Promise<Locker> {
  migrate(db);
  const locker = key === undefined ? NO_KEY : await keyLocker(key);
  if (await lockEverything(db, locker, key !== undefined)) {
    db.compact?.();
  }
  return locker;
}

function migrate(db: SqlDatabase) {
  const applied = db.schemaVersion();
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
      db.setSchemaVersion(index + 1);
    });
  }
}

function toMember(row: Row): Member {
  return {
    id: row.id as PersonId,
    displayName: row.display_name as string,
    admin: row.admin === 1,
    createdAt: new Date(row.created_at as number),
    ...(row.elsewhere === 1 ? { elsewhere: true } : {}),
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

async function toMemory(row: Row, locker: Locker): Promise<Memory> {
  const id = row.id as string;
  return {
    id,
    owner: row.owner as PersonId,
    text: await locker.open(row.text as string, memoryText(id)),
    placement: row.placement as StoredPlacement,
    placedBy: row.placed_by as PlacedBy,
    reasons: JSON.parse(
      await locker.open(row.reasons as string, memoryReasons(id)),
    ) as Memory['reasons'],
    ...savedVia(row),
    ...(typeof row.audience === 'string'
      ? { audience: JSON.parse(row.audience) as readonly string[] }
      : {}),
    ...(typeof row.replaced_by === 'string'
      ? { replaced: { by: row.replaced_by, at: new Date(row.replaced_at as number) } }
      : {}),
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
    vault: (row.vault as string | null) ?? undefined,
  };
}
