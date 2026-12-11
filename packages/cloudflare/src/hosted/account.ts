import {
  hashPasswordKey,
  isPasswordKey,
  newRecoveryKey,
  normalizeRecoveryKey,
  verifyPassword,
} from '@atrium-ai/core';

/**
 * One person's account on the hosted service: one username and one password for every Atrium they
 * are in, as one Slack account opens many workspaces.
 *
 * The password the account keeps for each Atrium (a long random password key, see the server's
 * `hosted-accounts.ts`) opens that Atrium's lock on their private memories, so it is never stored
 * as it is. It is locked with the account's own key: 32 random bytes that are themselves stored
 * only locked, by the person's password (the key their browser derives from it), by their recovery
 * key, and by each signed-in browser's session token, which the service keeps only as a hash. The
 * service alone, or someone with its database, opens none of them: the same promise each Atrium
 * makes about private memories.
 */

/** Where an account keeps its records: a Durable Object's own storage. */
export interface AccountStorage {
  get(key: string): unknown;
  put(key: string, value: unknown): void;
  delete(key: string): void;
  list(prefix: string): Iterable<[string, unknown]>;
}

export interface Profile {
  readonly username: string;
  readonly name: string;
  readonly createdAt: string;
}

/** An Atrium the person is in, by its name, and when they joined it. */
export interface Membership {
  readonly name: string;
  readonly joinedAt: string;
}

/** How long a signed-in browser stays signed in without being used, and at most. */
export const ACCOUNT_SESSION = { idle: 30 * 86_400_000, longest: 365 * 86_400_000 } as const;

const FREE_FAILURES = 5;
const FIRST_LOCK = 30_000;
const LONGEST_LOCK = 15 * 60_000;

interface Copies {
  password: string;
  recovery?: string;
}

interface Session {
  copy: string;
  createdAt: number;
  usedAt: number;
}

interface Group {
  name: string;
  /** The password key for that Atrium, locked with the account's key. */
  credential: string;
  joinedAt: string;
}

const text = new TextEncoder();
const words = new TextDecoder();

function b64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

function unb64(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value, 'base64url'));
}

/** An AES-GCM key made from a secret for one purpose. */
async function aesKey(material: Uint8Array, purpose: string) {
  const base = await crypto.subtle.importKey('raw', material, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: text.encode(purpose) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function lock(value: Uint8Array, material: Uint8Array, purpose: string): Promise<string> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    await aesKey(material, purpose),
    value,
  );
  return `${b64(nonce)}.${b64(new Uint8Array(sealed))}`;
}

async function open(
  locked: string,
  material: Uint8Array,
  purpose: string,
): Promise<Uint8Array | undefined> {
  const [nonce, sealed] = locked.split('.');
  if (!nonce || !sealed) return undefined;
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: unb64(nonce) },
        await aesKey(material, purpose),
        unb64(sealed),
      ),
    );
  } catch {
    return undefined;
  }
}

async function sha256(value: string): Promise<string> {
  return b64(new Uint8Array(await crypto.subtle.digest('SHA-256', text.encode(value))));
}

/**
 * The id of an account's sign-in, from its token: what each Atrium it opened remembers, so signing
 * out of the account signs that browser out of them too. The token cannot be found from it.
 */
export function accountSessionId(token: string): Promise<string> {
  return sha256(token);
}

/** The words for a wrong password; the same whether the username exists or not. */
export const WRONG_PASSWORD = 'That username and password do not match.';

/** An account's answer across a Durable Object call: its value, or the sentence for why not. */
export type Result<T> = { ok: T } | { error: string; kind: AccountError['kind'] };

/** Runs `run`, turning an `AccountError` into its sentence; anything else is thrown on. */
export async function attempt<T>(run: () => T | Promise<T>): Promise<Result<T>> {
  try {
    return { ok: await run() };
  } catch (error) {
    if (error instanceof AccountError) {
      return { error: error.message, kind: error.kind };
    }
    throw error;
  }
}

/** Thrown with a sentence the page shows as it is. */
export class AccountError extends Error {
  override readonly name = 'AccountError';
  constructor(
    message: string,
    readonly kind: 'wrong' | 'locked' | 'invalid' | 'taken' | 'gone' = 'invalid',
  ) {
    super(message);
  }
}

/**
 * The account kept in one Durable Object (`idFromName(<username>)`), which makes a username taken
 * once and for everyone. `domain` is the service's, part of the address its password key is for.
 */
export class Account {
  constructor(
    private readonly storage: AccountStorage,
    private readonly domain: string,
    private readonly now: () => number = Date.now,
  ) {}

  /** The address the person's password key is made for, by their browser: `<username>@<domain>`. */
  address(username: string): string {
    return `${username}@${this.domain}`;
  }

  profile(): Profile | undefined {
    return this.storage.get('profile') as Profile | undefined;
  }

  /**
   * Makes the account, unless the username is taken. `passwordKey` is what the sign-up page's
   * script derived from the password. Returns the new browser's session token.
   */
  async create(input: { username: string; name: string; passwordKey: string }): Promise<string> {
    if (this.profile() || this.storage.get('deleted')) {
      throw new AccountError(`The username ${input.username} is taken. Choose another.`, 'taken');
    }
    this.requirePasswordKey(input.username, input.passwordKey);
    const key = crypto.getRandomValues(new Uint8Array(32));
    this.storage.put('profile', {
      username: input.username,
      name: input.name,
      createdAt: new Date(this.now()).toISOString(),
    } satisfies Profile);
    this.storage.put('password', await hashPasswordKey(input.passwordKey));
    this.storage.put('copies', {
      password: await lock(key, text.encode(input.passwordKey), 'atrium-account:password'),
    } satisfies Copies);
    this.storage.put('groups', []);
    return this.startSession(key);
  }

  /** Signs in with the password key; returns a new session token. Five wrong tries lock it a while. */
  async signIn(passwordKey: string): Promise<string> {
    const profile = this.requireProfile();
    this.checkLock();
    const stored = this.storage.get('password');
    const right =
      typeof stored === 'string' &&
      isPasswordKey(passwordKey) &&
      (await verifyPassword(passwordKey, this.address(profile.username), stored));
    const key = right ? await this.keyFromPassword(passwordKey) : undefined;
    if (!key) {
      this.recordFailure();
      throw new AccountError(WRONG_PASSWORD, 'wrong');
    }
    this.storage.delete('failures');
    return this.startSession(key);
  }

  /** The profile of a signed-in browser, or undefined if its session ended. Keeps it signed in. */
  async session(token: string): Promise<Profile | undefined> {
    const profile = this.profile();
    const stored = await this.sessionOf(token);
    if (!profile || !stored) return undefined;
    this.storage.put(stored.id, { ...stored.session, usedAt: this.now() } satisfies Session);
    return profile;
  }

  async signOut(token: string): Promise<void> {
    this.storage.delete(`session:${await sha256(token)}`);
  }

  /** Every Atrium the account is in, oldest first. */
  groups(): Membership[] {
    return (
      (this.storage.get('groups') as Group[] | undefined)?.map((group) => ({
        name: group.name,
        joinedAt: group.joinedAt,
      })) ?? []
    );
  }

  /**
   * A new password key for joining the Atrium `name` at `host`: 32 random bytes, for the address
   * the person will have there. Returned for the Atrium, and kept locked once they joined.
   */
  newCredential(host: string): string {
    const profile = this.requireProfile();
    const random = crypto.getRandomValues(new Uint8Array(32));
    return `pk1:${b64(random)}:${profile.username}@${host}`;
  }

  /** Keeps the password key of an Atrium the person joined, locked with the account's key. */
  async addGroup(token: string, name: string, credential: string): Promise<void> {
    const key = await this.requireKey(token);
    const groups = (this.storage.get('groups') as Group[]).filter((group) => group.name !== name);
    groups.push({
      name,
      credential: await lock(text.encode(credential), key, `atrium-account:group:${name}`),
      joinedAt: new Date(this.now()).toISOString(),
    });
    this.storage.put('groups', groups);
  }

  /** The password key for an Atrium the person is in, or undefined if they are not in it. */
  async credential(token: string, name: string): Promise<string | undefined> {
    const key = await this.requireKey(token);
    const group = (this.storage.get('groups') as Group[]).find((item) => item.name === name);
    if (!group) return undefined;
    const opened = await open(group.credential, key, `atrium-account:group:${name}`);
    return opened ? words.decode(opened) : undefined;
  }

  /** Forgets an Atrium the person is no longer in: deleted, or they were removed. */
  removeGroup(name: string): void {
    const groups = (this.storage.get('groups') as Group[] | undefined) ?? [];
    this.storage.put(
      'groups',
      groups.filter((group) => group.name !== name),
    );
  }

  /** Whether a recovery key was made. */
  hasRecoveryKey(): boolean {
    return (this.storage.get('copies') as Copies | undefined)?.recovery !== undefined;
  }

  /** Makes a recovery key, replacing any earlier one. Shown to the person once. */
  async makeRecoveryKey(token: string): Promise<string> {
    const key = await this.requireKey(token);
    const recovery = newRecoveryKey();
    const copies = this.storage.get('copies') as Copies;
    this.storage.put('copies', {
      ...copies,
      recovery: await lock(
        key,
        text.encode(normalizeRecoveryKey(recovery) ?? ''),
        'atrium-account:recovery',
      ),
    } satisfies Copies);
    return recovery;
  }

  /**
   * Changes the password: the current one is checked, every other browser is signed out, and this
   * one gets a new session token.
   */
  async changePassword(token: string, current: string, next: string): Promise<string> {
    const profile = this.requireProfile();
    const key = await this.requireKey(token);
    this.checkLock();
    const stored = this.storage.get('password');
    if (
      typeof stored !== 'string' ||
      !isPasswordKey(current) ||
      !(await verifyPassword(current, this.address(profile.username), stored))
    ) {
      this.recordFailure();
      throw new AccountError('Your current password is not right.', 'wrong');
    }
    return this.setPassword(key, next);
  }

  /** A forgotten password: the recovery key opens the account for a new one. Signs everyone out. */
  async recover(recoveryKey: string, next: string): Promise<string> {
    this.requireProfile();
    this.checkLock();
    const copies = this.storage.get('copies') as Copies;
    const typed = normalizeRecoveryKey(recoveryKey);
    const key =
      copies.recovery && typed
        ? await open(copies.recovery, text.encode(typed), 'atrium-account:recovery')
        : undefined;
    if (!key) {
      this.recordFailure();
      throw new AccountError('That recovery key does not match this username.', 'wrong');
    }
    this.storage.delete('failures');
    return this.setPassword(key, next);
  }

  /**
   * Deletes the account when its person asks, with their password, once they are in no Atrium
   * (leaving one is its administrator's to do, or deleting it theirs).
   */
  async remove(token: string, passwordKey: string): Promise<void> {
    const profile = this.requireProfile();
    await this.requireKey(token);
    if (this.groups().length > 0) {
      throw new AccountError('Leave every Atrium you are in before you delete your account.');
    }
    this.checkLock();
    const stored = this.storage.get('password');
    if (
      typeof stored !== 'string' ||
      !isPasswordKey(passwordKey) ||
      !(await verifyPassword(passwordKey, this.address(profile.username), stored))
    ) {
      this.recordFailure();
      throw new AccountError('Your password is not right.', 'wrong');
    }
    this.delete();
  }

  /** The ids of every sign-in the account has now, current or not (see `accountSessionId`). */
  sessionIds(): string[] {
    return [...this.storage.list('session:')].map(([id]) => id.slice('session:'.length));
  }

  /** Deletes the account for good; its username is never given to anyone else. */
  delete(): void {
    for (const [key] of [...this.storage.list('')]) {
      this.storage.delete(key);
    }
    this.storage.put('deleted', true);
  }

  private async setPassword(key: Uint8Array, next: string): Promise<string> {
    const profile = this.requireProfile();
    this.requirePasswordKey(profile.username, next);
    const copies = this.storage.get('copies') as Copies;
    this.storage.put('password', await hashPasswordKey(next));
    this.storage.put('copies', {
      ...copies,
      password: await lock(key, text.encode(next), 'atrium-account:password'),
    } satisfies Copies);
    for (const [id] of [...this.storage.list('session:')]) {
      this.storage.delete(id);
    }
    return this.startSession(key);
  }

  private requirePasswordKey(username: string, passwordKey: string) {
    if (!isPasswordKey(passwordKey) || !passwordKey.endsWith(`:${this.address(username)}`)) {
      throw new AccountError(
        'This browser did not prepare your password. Turn on JavaScript, or use an up-to-date browser, and try again.',
      );
    }
  }

  private requireProfile(): Profile {
    const profile = this.profile();
    if (!profile) {
      throw new AccountError(WRONG_PASSWORD, 'wrong');
    }
    return profile;
  }

  private async keyFromPassword(passwordKey: string): Promise<Uint8Array | undefined> {
    const copies = this.storage.get('copies') as Copies | undefined;
    return copies
      ? open(copies.password, text.encode(passwordKey), 'atrium-account:password')
      : undefined;
  }

  private async startSession(key: Uint8Array): Promise<string> {
    const token = b64(crypto.getRandomValues(new Uint8Array(32)));
    const now = this.now();
    this.storage.put(`session:${await sha256(token)}`, {
      copy: await lock(key, text.encode(token), 'atrium-account:session'),
      createdAt: now,
      usedAt: now,
    } satisfies Session);
    return token;
  }

  private async sessionOf(token: string): Promise<{ id: string; session: Session } | undefined> {
    const id = `session:${await sha256(token)}`;
    const session = this.storage.get(id) as Session | undefined;
    const now = this.now();
    if (
      !session ||
      now - session.usedAt > ACCOUNT_SESSION.idle ||
      now - session.createdAt > ACCOUNT_SESSION.longest
    ) {
      if (session) this.storage.delete(id);
      return undefined;
    }
    return { id, session };
  }

  private async requireKey(token: string): Promise<Uint8Array> {
    const found = await this.sessionOf(token);
    const key = found
      ? await open(found.session.copy, text.encode(token), 'atrium-account:session')
      : undefined;
    if (!key) {
      throw new AccountError('Your sign-in has ended. Sign in again.', 'gone');
    }
    return key;
  }

  private checkLock() {
    const failures = this.storage.get('failures') as
      | { count: number; lockedUntil: number }
      | undefined;
    if (failures && failures.lockedUntil > this.now()) {
      throw new AccountError('Too many wrong tries. Wait a few minutes, then try again.', 'locked');
    }
  }

  private recordFailure() {
    const failures = (this.storage.get('failures') as
      | { count: number; lockedUntil: number }
      | undefined) ?? { count: 0, lockedUntil: 0 };
    const count = failures.count + 1;
    const over = count - FREE_FAILURES;
    const lockedUntil = over >= 0 ? this.now() + Math.min(FIRST_LOCK * 2 ** over, LONGEST_LOCK) : 0;
    this.storage.put('failures', { count, lockedUntil });
  }
}
