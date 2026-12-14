import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type ClonaarMemoryError,
  challengeOf,
  createClonaarMemory,
  type PersonId,
  type Placer,
} from '@clonaar/core';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { newKey } from './cipher.js';
import { MIGRATIONS } from './migrations.js';
import { MEMBER_COLUMNS, MEMBER_REFERENCES } from './sql-store.js';
import { SqliteStore } from './sqlite-store.js';

const MOM = 'mom@home.example' as PersonId;
const RAVI = 'ravi@home.example' as PersonId;

const shareAll: Placer = {
  async placeMany(statements) {
    return statements.map((text) =>
      text.includes('secret')
        ? { placement: 'private', reasons: [{ kind: 'kept_private', note: 'secret' }] }
        : { placement: 'shared', reasons: [] },
    );
  },
};

const open: SqliteStore[] = [];
const folders: string[] = [];

async function memoryStore() {
  const store = await SqliteStore.open(':memory:');
  open.push(store);
  return store;
}

afterEach(() => {
  for (const store of open.splice(0)) {
    store.close();
  }
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

async function withFamily() {
  const store = await memoryStore();
  const clonaar = createClonaarMemory({ store, placer: shareAll, serverName: 'home.example' });
  await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
  await clonaar.addMember({ handle: 'ravi', displayName: 'Ravi' });
  return { store, clonaar };
}

describe('SqliteStore', () => {
  it('runs the full flow: remember, ask, count', async () => {
    const { clonaar } = await withFamily();
    await clonaar.remember(MOM, ['Loves gardening', 'Has a secret plan to retire early']);

    const answer = await clonaar.ask(RAVI, { about: 'mom', question: 'garden gifts' });

    expect(answer.memories.map((memory) => memory.text)).toEqual(['Loves gardening']);
    await expect(clonaar.answersAbout(MOM, new Date(0))).resolves.toBe(1);
  });

  it('round-trips memories with their reasons, newest first', async () => {
    const { store, clonaar } = await withFamily();
    await clonaar.remember(MOM, ['First']);
    await clonaar.remember(MOM, ['Has a secret']);

    const memories = await store.listMemories(MOM);

    expect(memories.map((memory) => memory.text)).toEqual(['Has a secret', 'First']);
    expect(memories[0]).toMatchObject({
      placement: 'private',
      placedBy: 'filter',
      reasons: [{ kind: 'kept_private', note: 'secret' }],
    });
    await expect(store.listMemories(MOM, { placement: 'shared' })).resolves.toHaveLength(1);
  });

  it('sets a replaced memory aside and puts it back', async () => {
    const { store, clonaar } = await withFamily();
    const [old] = await clonaar.remember(MOM, ['Lives in Pune']);
    const [now] = await clonaar.remember(MOM, ['Moved to Delhi']);
    const oldId = old?.status === 'stored' ? old.memory.id : '';
    const newId = now?.status === 'stored' ? now.memory.id : '';
    const at = new Date('2026-12-10T10:00:00Z');

    await store.setReplaced(oldId, { by: newId, at });

    expect((await store.listMemories(MOM)).map((m) => m.text)).toEqual(['Moved to Delhi']);
    await expect(store.listMemories(MOM, { placement: 'shared' })).resolves.toHaveLength(1);
    const [aside] = await store.listMemories(MOM, { replaced: 'only' });
    expect(aside).toMatchObject({ text: 'Lives in Pune', replaced: { by: newId, at } });
    await expect(store.listMemories(MOM, { replaced: 'include' })).resolves.toHaveLength(2);

    await store.setReplaced(oldId, undefined);
    const back = await store.getMemory(oldId);
    expect(back?.replaced).toBeUndefined();
    await expect(store.listMemories(MOM)).resolves.toHaveLength(2);
  });

  it('keeps where each memory was saved from, and what each key was made for', async () => {
    const { store, clonaar } = await withFamily();
    await clonaar.remember(MOM, ['Old fact']);
    await clonaar.remember(MOM, ['From the page'], { kind: 'page' });
    await clonaar.remember(MOM, ['From a script'], { kind: 'api' });
    await clonaar.remember(MOM, ['From Cursor'], { kind: 'assistant', name: 'Cursor' });

    const byText = Object.fromEntries(
      (await store.listMemories(MOM)).map((memory) => [memory.text, memory.savedVia]),
    );

    expect(byText).toEqual({
      'Old fact': undefined,
      'From the page': { kind: 'page' },
      'From a script': { kind: 'api' },
      'From Cursor': { kind: 'assistant', name: 'Cursor' },
    });
    const labelled = await clonaar.issueToken(MOM, { label: 'Claude Code' });
    const plain = await clonaar.issueToken(MOM);
    await expect(clonaar.authenticateKey(labelled)).resolves.toEqual({
      member: MOM,
      label: 'Claude Code',
    });
    await expect(clonaar.authenticateKey(plain)).resolves.toEqual({
      member: MOM,
      label: undefined,
    });
  });

  it('moves a member who has not joined, and every row naming them, to a new id', async () => {
    const { store, clonaar } = await withFamily();
    const aunt = 'aunt@home.example' as PersonId;
    const meera = 'meera@home.example' as PersonId;
    await clonaar.addMember({ handle: 'aunt', displayName: 'Auntie' });
    await clonaar.accounts.createLink(aunt, MOM);
    await clonaar.withhold(RAVI, 'aunt');
    await clonaar.block(aunt, 'mom');
    await store.addAnswer(aunt, new Date());
    await clonaar.hideGuide(aunt);

    await expect(store.changeIdBeforeJoining(aunt, RAVI)).resolves.toBe('taken');
    await expect(store.changeIdBeforeJoining(aunt, meera)).resolves.toBe('changed');

    await expect(store.getMember(aunt)).resolves.toBeUndefined();
    await expect(store.getMember(meera)).resolves.toMatchObject({ displayName: 'Auntie' });
    await expect(store.isBlockedEitherWay(meera, MOM)).resolves.toBe(true);
    await expect(store.countAnswers(meera, new Date(0))).resolves.toBe(1);
    await expect(store.listAccountEvents(meera, 5)).resolves.toHaveLength(1);
    await expect(store.guideHidden(meera)).resolves.toBe(true);
    await expect(store.isWithheld(RAVI, meera)).resolves.toBe(true);
    const [{ member }] = await store
      .listMemberAccounts(new Date())
      .then((all) => all.filter((account) => account.member.id === meera && account.linkExpiresAt));
    expect(member.id).toBe(meera);

    await expect(store.changeIdBeforeJoining(aunt, meera)).resolves.toBe('missing');
    await store.setPasswordHash(meera, 'pk1$a$b');
    await expect(store.changeIdBeforeJoining(meera, aunt)).resolves.toBe('joined');
  });

  it('knows every column of members and every column that names one', () => {
    const db = new Database(':memory:');
    for (const migration of MIGRATIONS) db.exec(migration);
    const columns = (db.pragma('table_info(members)') as { name: string }[])
      .map((column) => column.name)
      .filter((name) => name !== 'id');
    expect([...MEMBER_COLUMNS].sort()).toEqual(columns.sort());
    const tables = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
    ).map((table) => table.name);
    const references = tables.flatMap((table) =>
      (db.pragma(`foreign_key_list(${table})`) as { table: string; from: string }[])
        .filter((key) => key.table === 'members')
        .map((key) => `${table}.${key.from}`),
    );
    expect(MEMBER_REFERENCES.map(([table, column]) => `${table}.${column}`).sort()).toEqual(
      references.sort(),
    );
    db.close();
  });

  it('keeps cards for people kept elsewhere', async () => {
    const store = await memoryStore();
    const at = new Date('2026-12-11T00:00:00Z');
    await store.addMember({ id: MOM, displayName: 'Mom', admin: false, createdAt: at });
    await store.putCard({ id: MOM, displayName: 'Not Mom', createdAt: at });
    await store.putCard({ id: RAVI, displayName: 'Ravi', createdAt: at });
    await store.putCard({ id: RAVI, displayName: 'Ravi K', createdAt: at });
    expect(await store.getMember(MOM)).toEqual({
      id: MOM,
      displayName: 'Mom',
      admin: false,
      createdAt: at,
    });
    expect(await store.getMember(RAVI)).toMatchObject({ displayName: 'Ravi K', elsewhere: true });
  });

  it('makes a memory once meant for only some groups private, and forgets the groups', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'clonaar-memory-store-'));
    folders.push(folder);
    const path = join(folder, 'clonaar-memory.db');
    const db = new Database(path);
    const before = MIGRATIONS.findIndex((migration) => migration.includes('DROP COLUMN audience'));
    for (const migration of MIGRATIONS.slice(0, before)) db.exec(migration);
    db.prepare(
      "INSERT INTO members (id, display_name, created_at) VALUES ('mom@home.example', 'Mom', 1)",
    ).run();
    const add = db.prepare(
      "INSERT INTO memories (id, owner, text, placement, placed_by, reasons, audience, created_at, updated_at) VALUES (?, 'mom@home.example', ?, 'shared', 'filter', '[]', ?, 1, 1)",
    );
    add.run('limited', 'Is planning a surprise', '["friends"]');
    add.run('everyone', 'Loves jazz', null);
    db.pragma(`user_version = ${before}`);
    db.close();

    const store = await SqliteStore.open(path);
    open.push(store);
    expect(await store.getMemory('limited')).toMatchObject({
      placement: 'private',
      placedBy: 'owner',
    });
    expect(await store.getMemory('everyone')).toMatchObject({
      placement: 'shared',
      placedBy: 'filter',
    });
    expect(Object.keys((await store.getMemory('limited')) ?? {})).not.toContain('audience');
  });

  it('remembers that a member hid the getting-started steps', async () => {
    const { clonaar } = await withFamily();
    await expect(clonaar.guideHidden(MOM)).resolves.toBe(false);
    await clonaar.hideGuide(MOM);
    await clonaar.hideGuide(MOM);
    await expect(clonaar.guideHidden(MOM)).resolves.toBe(true);
    await expect(clonaar.guideHidden(RAVI)).resolves.toBe(false);
  });

  it('blocks: neither reads the other', async () => {
    const { store, clonaar } = await withFamily();

    await clonaar.block(RAVI, 'mom');

    await expect(store.isBlockedEitherWay(MOM, RAVI)).resolves.toBe(true);
    const error = await clonaar
      .ask(MOM, { about: 'ravi' })
      .catch((reason: ClonaarMemoryError) => reason);
    expect(error).toMatchObject({ code: 'not_available' });
  });

  it('turns "only people I approve" into stopping sharing with everyone else, then drops approvals', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'clonaar-memory-store-'));
    folders.push(folder);
    const path = join(folder, 'clonaar-memory.db');
    const db = new Database(path);
    const before = MIGRATIONS.findIndex((migration) => migration.includes('DROP TABLE access'));
    for (const migration of MIGRATIONS.slice(0, before)) db.exec(migration);
    const member = db.prepare(
      'INSERT INTO members (id, display_name, created_at, readers) VALUES (?, ?, 1, ?)',
    );
    member.run('mom@home.example', 'Mom', 'approved');
    member.run('ravi@home.example', 'Ravi', 'everyone');
    member.run('uncle@home.example', 'Uncle', 'everyone');
    member.run('aunt@home.example', 'Aunt', 'everyone');
    const access = db.prepare(
      "INSERT INTO access (owner, viewer, state, created_at, updated_at) VALUES ('mom@home.example', ?, ?, 1, 1)",
    );
    access.run('ravi@home.example', 'approved');
    access.run('uncle@home.example', 'requested');
    // Aunt already did not get Mom's memories, and Ravi had stopped sharing with Uncle himself.
    db.prepare(
      "INSERT INTO withheld (owner, person, created_at) VALUES ('ravi@home.example', 'uncle@home.example', 5)",
    ).run();
    db.pragma(`user_version = ${before}`);
    db.close();

    const store = await SqliteStore.open(path);
    open.push(store);
    // Mom approved only Ravi: Uncle (who only asked) and Aunt see nothing of hers, as before.
    expect((await store.listWithheld(MOM)).map((one) => one.person).sort()).toEqual([
      'aunt@home.example',
      'uncle@home.example',
    ]);
    await expect(store.isWithheld(MOM, RAVI)).resolves.toBe(false);
    // Someone who let everyone read keeps doing so, and their own choices stay.
    expect((await store.listWithheld(RAVI)).map((one) => one.person)).toEqual([
      'uncle@home.example',
    ]);
    const reopened = new Database(path, { readonly: true });
    const tables = reopened
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'access'")
      .all();
    const columns = (reopened.pragma('table_info(members)') as { name: string }[]).map(
      (column) => column.name,
    );
    reopened.close();
    expect(tables).toEqual([]);
    expect(columns).not.toContain('readers');
  });

  it('counts answers from a given moment', async () => {
    const { store } = await withFamily();
    for (let minute = 1; minute <= 3; minute += 1) {
      await store.addAnswer(MOM, new Date(Date.UTC(2026, 11, 1, 0, minute)));
    }

    expect(await store.countAnswers(MOM, new Date(Date.UTC(2026, 11, 1, 0, 2)))).toBe(2);
    expect(await store.countAnswers(RAVI, new Date(0))).toBe(0);
  });

  it('keeps only when each old read happened, and deletes who read what', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'clonaar-memory-answers-'));
    folders.push(folder);
    const file = join(folder, 'clonaar-memory.db');
    {
      const old = new Database(file);
      for (const [index, sql] of MIGRATIONS.entries()) {
        if (sql.includes('CREATE TABLE answers')) {
          old.pragma(`user_version = ${index}`);
          break;
        }
        old.exec(sql);
      }
      old
        .prepare("INSERT INTO members (id, display_name, created_at) VALUES (?, 'Mom', 0)")
        .run(MOM);
      old
        .prepare(
          'INSERT INTO audit_entries (id, subject, reader, memory_ids, at) VALUES (?, ?, ?, ?, ?)',
        )
        .run('e1', MOM, RAVI, '["m1"]', 5);
      old.close();

      const store = await SqliteStore.open(file);
      expect(await store.countAnswers(MOM, new Date(0))).toBe(1);
      store.close();
      const after = new Database(file);
      const tables = after.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
      after.close();
      expect(JSON.stringify(tables)).not.toContain('audit_entries');
    }
  });

  it('keeps data in a file across reopening and applies the schema once', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'clonaar-memory-store-'));
    folders.push(folder);
    const path = join(folder, 'clonaar-memory.db');

    const first = await SqliteStore.open(path);
    await createClonaarMemory({
      store: first,
      placer: shareAll,
      serverName: 'home.example',
    }).addMember({
      handle: 'mom',
      displayName: 'Mom',
    });
    first.close();

    const second = await SqliteStore.open(path);
    open.push(second);
    await expect(second.listMembers()).resolves.toHaveLength(1);
  });

  it('refuses a database from a newer version', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'clonaar-memory-store-'));
    folders.push(folder);
    const path = join(folder, 'clonaar-memory.db');
    const db = new Database(path);
    db.pragma('user_version = 999');
    db.close();

    await expect(SqliteStore.open(path)).rejects.toThrow(/newer version/);
  });
});

describe('connected assistants', () => {
  const resource = 'https://clonaar.example/mcp';
  const verifier = 'v'.repeat(43);

  async function connect(clonaar: ReturnType<typeof createClonaarMemory>, token: string) {
    const id = await clonaar.connections.begin({
      clientId: 'https://claude.ai/oauth/client',
      clientName: 'Claude',
      redirectUri: 'https://claude.ai/api/mcp/auth_callback',
      codeChallenge: challengeOf(verifier),
      resource,
    });
    const { code } = await clonaar.connections.approve(id, { key: token });
    return clonaar.connections.exchangeCode({
      code,
      clientId: 'https://claude.ai/oauth/client',
      redirectUri: 'https://claude.ai/api/mcp/auth_callback',
      codeVerifier: verifier,
    });
  }

  it('signs an assistant in, rotates its tokens and detects a replayed refresh token', async () => {
    const store = await memoryStore();
    const clonaar = createClonaarMemory({ store, placer: shareAll, serverName: 'home.example' });
    await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
    const first = await connect(clonaar, await clonaar.issueToken(MOM));

    await expect(clonaar.connections.authenticate(first.accessToken, resource)).resolves.toBe(MOM);
    const second = await clonaar.connections.refresh({
      refreshToken: first.refreshToken,
      clientId: 'https://claude.ai/oauth/client',
    });
    await expect(clonaar.connections.list(MOM)).resolves.toEqual([
      expect.objectContaining({ clientName: 'Claude' }),
    ]);

    await expect(
      clonaar.connections.refresh({
        refreshToken: first.refreshToken,
        clientId: 'https://claude.ai/oauth/client',
      }),
    ).rejects.toMatchObject({ code: 'invalid' });
    await expect(clonaar.connections.authenticate(second.accessToken, resource)).resolves.toBe(
      undefined,
    );
  });

  it('deletes connections and their tokens with the member sign-out', async () => {
    const store = await memoryStore();
    const clonaar = createClonaarMemory({ store, placer: shareAll, serverName: 'home.example' });
    await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
    const issued = await connect(clonaar, await clonaar.issueToken(MOM));

    await expect(clonaar.revokeTokens(MOM)).resolves.toBe(2);
    await expect(store.listConnections(MOM)).resolves.toEqual([]);
    await expect(clonaar.connections.authenticate(issued.accessToken, resource)).resolves.toBe(
      undefined,
    );
  });

  it('keeps web sessions and ends them with the member sign-out', async () => {
    const store = await memoryStore();
    const clonaar = createClonaarMemory({ store, placer: shareAll, serverName: 'home.example' });
    await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
    const key = await clonaar.issueToken(MOM);
    const session = await clonaar.sessions.start(key);

    await expect(clonaar.sessions.authenticate(session?.token ?? '')).resolves.toBe(MOM);
    await expect(clonaar.revokeTokens(MOM)).resolves.toBe(2);
    await expect(clonaar.sessions.authenticate(session?.token ?? '')).resolves.toBeUndefined();
  });

  it('touches, deletes and expires web sessions', async () => {
    const store = await memoryStore();
    await store.addMember({ id: MOM, displayName: 'Mom', createdAt: new Date(0) });
    const session = {
      hash: 'h',
      member: MOM,
      createdAt: new Date(1000),
      lastUsedAt: new Date(1000),
      expiresAt: new Date(5000),
    };
    await store.addWebSession(session);

    await store.touchWebSession('h', new Date(2000), new Date(9000));
    await expect(store.findWebSession('h')).resolves.toEqual({
      ...session,
      lastUsedAt: new Date(2000),
      expiresAt: new Date(9000),
    });
    await store.deleteExpiredWebSessions(new Date(8999));
    await expect(store.findWebSession('h')).resolves.toBeDefined();
    await store.deleteExpiredWebSessions(new Date(9000));
    await expect(store.findWebSession('h')).resolves.toBeUndefined();
    await expect(store.deleteWebSession('h')).resolves.toBe(false);
  });

  it('keeps registered clients', async () => {
    const store = await memoryStore();
    const clonaar = createClonaarMemory({ store, placer: shareAll, serverName: 'home.example' });

    const client = await clonaar.connections.registerClient({
      name: 'Gemini',
      redirectUris: ['https://oauth-redirect.googleusercontent.com/r/x'],
    });

    await expect(store.getClient(client.id)).resolves.toEqual(client);
  });

  it('reads memories and keys made before sources were recorded', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'clonaar-memory-store-'));
    folders.push(folder);
    const path = join(folder, 'clonaar-memory.db');
    const db = new Database(path);
    const before = MIGRATIONS.length - 1;
    for (const migration of MIGRATIONS.slice(0, before)) db.exec(migration);
    db.prepare(
      "INSERT INTO members (id, display_name, created_at) VALUES ('mom@home.example', 'Mom', 1)",
    ).run();
    db.prepare(
      "INSERT INTO memories (id, owner, text, placement, placed_by, reasons, created_at, updated_at) VALUES ('m1', 'mom@home.example', 'Loves jazz', 'shared', 'filter', '[]', 1, 1)",
    ).run();
    db.prepare(
      "INSERT INTO tokens (hash, member, created_at) VALUES ('h', 'mom@home.example', 1)",
    ).run();
    db.pragma(`user_version = ${before}`);
    db.close();

    const store = await SqliteStore.open(path);
    open.push(store);

    const [memory] = await store.listMemories(MOM);
    expect(memory?.text).toBe('Loves jazz');
    expect(memory?.savedVia).toBeUndefined();
    await expect(store.findToken('h')).resolves.toEqual({ member: MOM, label: undefined });
  });

  it('upgrades a database made by the first schema', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'clonaar-memory-store-'));
    folders.push(folder);
    const path = join(folder, 'clonaar-memory.db');
    const db = new Database(path);
    db.exec(MIGRATIONS[0] ?? '');
    db.prepare("INSERT INTO members VALUES ('mom@home.example', 'Mom', 0)").run();
    db.pragma('user_version = 1');
    db.close();

    const store = await SqliteStore.open(path);
    open.push(store);

    await expect(store.listMembers()).resolves.toHaveLength(1);
    await expect(store.listConnections(MOM)).resolves.toEqual([]);
    await expect(store.findWebSession('none')).resolves.toBeUndefined();
  });
});

describe('encryption key', () => {
  function folderPath() {
    const folder = mkdtempSync(join(tmpdir(), 'clonaar-memory-store-'));
    folders.push(folder);
    return { folder, path: join(folder, 'clonaar-memory.db') };
  }

  /** Every byte the database left in its folder, as text that a search can run over. */
  function onDisk(folder: string): string {
    return readdirSync(folder)
      .map((name) => readFileSync(join(folder, name)).toString('latin1'))
      .join('');
  }

  async function fill(store: SqliteStore) {
    const clonaar = createClonaarMemory({ store, placer: shareAll, serverName: 'home.example' });
    await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
    await clonaar.remember(MOM, ['Loves Quillfeather jazz', 'Has a secret Zarthwick loan']);
    await store.putSettings({ model_api_key: 'sk-Plumbrook-key' });
  }

  it('locks memories, reasons and settings in the file, and reads them back with the key', async () => {
    const { folder, path } = folderPath();
    const key = newKey();
    const store = await SqliteStore.open(path, { key });
    await fill(store);
    store.close();

    const text = onDisk(folder);
    for (const word of ['Quillfeather', 'Zarthwick', 'secret', 'Plumbrook']) {
      expect(text).not.toContain(word);
    }

    const again = await SqliteStore.open(path, { key });
    open.push(again);
    const memories = await again.listMemories(MOM);
    expect(memories.map((memory) => memory.text).sort()).toEqual([
      'Has a secret Zarthwick loan',
      'Loves Quillfeather jazz',
    ]);
    expect(memories.find((memory) => memory.placement === 'private')?.reasons).toEqual([
      { kind: 'kept_private', note: 'secret' },
    ]);
    await expect(again.getSettings()).resolves.toEqual({ model_api_key: 'sk-Plumbrook-key' });
  });

  it('locks a photo in the file, reads it back with the key, and removes it with its member', async () => {
    const { folder, path } = folderPath();
    const key = newKey();
    const store = await SqliteStore.open(path, { key });
    const clonaar = createClonaarMemory({ store, placer: shareAll, serverName: 'home.example' });
    await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
    // Text standing in for picture bytes, so a search of the file can find it if it is not locked.
    const picture = new TextEncoder().encode('Quillfeather-picture-bytes');
    await store.putPhoto(MOM, { data: picture, version: 'v1' });
    store.close();

    const disk = onDisk(folder);
    expect(disk).not.toContain('Quillfeather');
    expect(disk).not.toContain(Buffer.from(picture).toString('base64'));

    const again = await SqliteStore.open(path, { key });
    open.push(again);
    expect(await again.getPhoto(MOM)).toEqual({ data: picture, version: 'v1' });
    expect([...(await again.photoVersions())]).toEqual([[MOM, 'v1']]);
    await again.removeMember(MOM);
    expect(await again.getPhoto(MOM)).toBeUndefined();
    expect((await again.photoVersions()).size).toBe(0);
  });

  it('locks a file written before there was a key, and wipes the readable copies', async () => {
    const { folder, path } = folderPath();
    const plain = await SqliteStore.open(path);
    await fill(plain);
    plain.close();
    expect(onDisk(folder)).toContain('Zarthwick');

    const key = newKey();
    const locked = await SqliteStore.open(path, { key });
    locked.close();

    const text = onDisk(folder);
    expect(text).not.toContain('Zarthwick');
    expect(text).not.toContain('Plumbrook');
    const again = await SqliteStore.open(path, { key });
    open.push(again);
    expect((await again.listMemories(MOM)).map((memory) => memory.text).sort()).toEqual([
      'Has a secret Zarthwick loan',
      'Loves Quillfeather jazz',
    ]);
  });

  it('refuses to open a locked file without its key, or with another key', async () => {
    const { path } = folderPath();
    const store = await SqliteStore.open(path, { key: newKey() });
    await fill(store);
    store.close();

    await expect(SqliteStore.open(path)).rejects.toThrow(/locked with an encryption key/);
    await expect(SqliteStore.open(path, { key: newKey() })).rejects.toThrow(/does not open/);
    await expect(SqliteStore.open(path, { key: 'too short' })).rejects.toThrow(/32 bytes/);
  });

  it('does not open a locked value moved to another memory', async () => {
    const { path } = folderPath();
    const key = newKey();
    const store = await SqliteStore.open(path, { key });
    await fill(store);
    store.close();

    const db = new Database(path);
    const rows = db.prepare('SELECT id, text FROM memories ORDER BY id').all() as {
      id: string;
      text: string;
    }[];
    db.prepare('UPDATE memories SET text = ? WHERE id = ?').run(rows[0]?.text, rows[1]?.id);
    db.close();

    const again = await SqliteStore.open(path, { key });
    open.push(again);
    await expect(again.listMemories(MOM)).rejects.toThrow();
  });
});
