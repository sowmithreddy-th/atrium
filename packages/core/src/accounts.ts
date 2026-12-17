import { ClonaarMemoryError } from './errors.js';
import type { Member } from './model.js';
import {
  hashPasswordKey,
  isOlderPasswordHash,
  isPasswordKey,
  passwordKeyFor,
  passwordProblem,
  verifyPassword,
} from './passwords.js';
import type { PersonId } from './person-id.js';
import { hash, routedSecret, secret } from './secrets.js';
import type { ClonaarMemoryStore } from './store.js';
import type { OpenKey } from './vault.js';
import type { Vaults } from './vaults.js';

/**
 * How people sign in: a username and a password they chose, set through a single-use link the
 * administrator sends them. Access keys (`cmk_…`) remain for programs and still sign in too.
 */

/** How long a sign-in link works, in milliseconds. */
export const SIGN_IN_LINK_TTL = 7 * 24 * 60 * 60_000;

/**
 * Wrong passwords allowed before a lock, from 30 seconds doubling to 15 minutes. Counted so that a
 * stranger cannot lock someone out of their own account, as large sign-in services count them:
 * - per address and username: 5, so wrong guesses lock the guesser's address, not the owner's;
 * - per member, from every address together: 100, so guessing from many addresses is bounded too.
 *   Only real members are counted here, so made-up usernames cannot push a member's count out.
 * Without the caller's address, the username alone allows 5, as it did before addresses were known.
 * A count is forgotten a day after its last failure.
 */
const FREE_PER_ADDRESS = 5;
const FREE_PER_MEMBER = 100;
const FIRST_LOCK = 30_000;
const LONGEST_LOCK = 15 * 60_000;
const FORGOTTEN_AFTER = 24 * 60 * 60_000;
/** Address-and-username counts remembered at once; the oldest are forgotten first. */
const REMEMBERED = 10_000;

interface FailureCount {
  count: number;
  lockedUntil: number;
  lastAt: number;
}

const LINK_PREFIX = 'cml_';

/** `password` is the password itself or the password key a page's script made from it. */
export type SignInProof =
  { readonly key: string } | { readonly username: string; readonly password: string };

export function createAccounts(deps: {
  store: ClonaarMemoryStore;
  now: () => Date;
  /** Resolves a member's own access token, as `Clonaar Memory.authenticate` does. */
  authenticateMember: (token: string) => Promise<PersonId | undefined>;
  /** Turns a username, or a full address, into this server's member id; throws if malformed. */
  toPersonId: (input: string) => PersonId;
  vaults: Vaults;
  /** Named in every sign-in link, when a service routes them (see `routedSecret`). */
  route?: string | undefined;
}) {
  const { store, now, authenticateMember, toPersonId, vaults, route } = deps;
  const byAddress = new Map<string, FailureCount>();
  // One entry per member at most, so it needs no limit of its own.
  const byMember = new Map<string, FailureCount>();
  // Compared against when there is no password to check, so a wrong username takes as long as a
  // wrong password and does not reveal who is a member. It is the hash of a random password key,
  // made without the slow step: a page's script has already run that in the browser, and
  // Cloudflare Workers refuse it on the server (PBKDF2 above 100,000 rounds), which turned every
  // unknown username into a server error there.
  let decoy: Promise<string> | undefined;

  const older = () =>
    new ClonaarMemoryError(
      'forbidden',
      'This password was saved by an older Clonaar Memory. Ask your administrator for a new sign-in link.',
    );

  const wrong = () =>
    new ClonaarMemoryError('forbidden', 'That username and password do not match.');

  /** The counts a failure for this username from this address adds to, with what each allows. */
  function countsFor(username: string, from: string | undefined) {
    return [
      { map: byAddress, key: `${from ?? '?'}\n${username}`, free: FREE_PER_ADDRESS, bounded: true },
      { map: byMember, key: username, free: FREE_PER_MEMBER, bounded: false },
    ];
  }

  function current(map: Map<string, FailureCount>, key: string): FailureCount | undefined {
    const entry = map.get(key);
    if (entry && now().getTime() - entry.lastAt > FORGOTTEN_AFTER) {
      map.delete(key);
      return undefined;
    }
    return entry;
  }

  function checkLock(username: string, from?: string) {
    const at = now().getTime();
    const wait = Math.max(
      0,
      ...countsFor(username, from).map(
        ({ map, key }) => (current(map, key)?.lockedUntil ?? 0) - at,
      ),
    );
    if (wait > 0) {
      const minutes = Math.ceil(wait / 60_000);
      throw new ClonaarMemoryError(
        'rate_limited',
        `Too many tries. Try again in ${minutes === 1 ? 'a minute' : `${minutes} minutes`}.`,
      );
    }
  }

  /** `member`: the username names a real member, whose count across addresses is kept too. */
  function recordFailure(username: string, from: string | undefined, member: boolean) {
    const at = now().getTime();
    for (const { map, key, free, bounded } of countsFor(username, from)) {
      if (!bounded && !member) {
        continue;
      }
      const count = (current(map, key)?.count ?? 0) + 1;
      const over = count - free + 1;
      const lock = over > 0 ? Math.min(FIRST_LOCK * 2 ** (over - 1), LONGEST_LOCK) : 0;
      map.delete(key);
      map.set(key, { count, lockedUntil: at + lock, lastAt: at });
      if (bounded && map.size > REMEMBERED) {
        const oldest = map.keys().next().value;
        if (oldest !== undefined) {
          map.delete(oldest);
        }
      }
    }
  }

  /** A right password: the counts for this username start again. */
  function recordSuccess(username: string, from?: string) {
    for (const { map, key } of countsFor(username, from)) {
      map.delete(key);
    }
  }

  /** Sets the password and returns its key, which opens the member's own lock. */
  /** The key for a new password, or `invalid` with why it cannot be used. Saves nothing. */
  async function newPasswordKey(member: Member, password: string): Promise<string> {
    const problem = passwordProblem(password, member.id);
    const key = problem ? undefined : await passwordKeyFor(password, member.id);
    if (problem || key === undefined) {
      throw new ClonaarMemoryError('invalid', problem ?? 'That password could not be used.');
    }
    return key;
  }

  async function setPassword(member: Member, password: string): Promise<string> {
    const key = await newPasswordKey(member, password);
    await store.setPasswordHash(member.id, await hashPasswordKey(key));
    return key;
  }

  async function requireMember(id: PersonId): Promise<Member> {
    const member = await store.getMember(id);
    if (!member) {
      throw new ClonaarMemoryError('not_found', 'No such member.');
    }
    return member;
  }

  /** The member an unused, unexpired link belongs to, or undefined. */
  async function linkMember(token: string): Promise<Member | undefined> {
    if (!token.startsWith(LINK_PREFIX)) {
      return undefined;
    }
    const link = await store.findSignInLink(hash(token));
    if (!link || link.usedAt || link.expiresAt <= now()) {
      return undefined;
    }
    return store.getMember(link.member);
  }

  /**
   * Checks a username and password, or an access key, and returns the member. A wrong answer is
   * `forbidden`; after five wrong passwords in a row a username is locked, from 30 seconds
   * doubling to 15 minutes, and further tries are `rate_limited`.
   */
  async function signIn(proof: SignInProof, from?: string): Promise<PersonId> {
    if ('key' in proof) {
      const member = await authenticateMember(proof.key.trim());
      if (!member) {
        throw new ClonaarMemoryError('forbidden', 'That access key is not valid.');
      }
      return member;
    }
    let id: PersonId | undefined;
    try {
      id = toPersonId(proof.username.trim());
    } catch {
      id = undefined;
    }
    const username = id ?? proof.username.trim().toLowerCase();
    checkLock(username, from);
    const stored = id && (await store.getPasswordHash(id));
    decoy ??= hashPasswordKey(secret());
    // A password sent as typed, where the server cannot run the slow step, is refused with a
    // sentence that says why (see passwordKeyFor), whoever the username names.
    const matches = await verifyPassword(proof.password, id ?? username, stored || (await decoy));
    if (!id || !stored || !matches) {
      recordFailure(username, from, Boolean(id && stored));
      // A page's script sent a key, which an older hash cannot check.
      throw stored && isOlderPasswordHash(stored) && isPasswordKey(proof.password)
        ? older()
        : wrong();
    }
    recordSuccess(username, from);
    if (isOlderPasswordHash(stored)) {
      // Saved before password keys; the password was sent, so it is stored the new way now.
      const key = await passwordKeyFor(proof.password, id);
      if (key !== undefined) {
        await store.setPasswordHash(id, await hashPasswordKey(key));
      }
    }
    return id;
  }

  /** The key of the member's password, once it is checked; `forbidden` if it is wrong. */
  /**
   * Checks a signed-in member's password before something that needs it. Wrong answers count
   * towards the same lock as signing in, so a browser left signed in cannot be used to guess it.
   */
  async function checkedPasswordKey(member: PersonId, password: string): Promise<string> {
    checkLock(member);
    const stored = await store.getPasswordHash(member);
    const passwordKey = await passwordKeyFor(password, member);
    if (!stored || !passwordKey || !(await verifyPassword(password, member, stored))) {
      recordFailure(member, undefined, true);
      throw new ClonaarMemoryError('forbidden', 'Your password is not right.');
    }
    recordSuccess(member);
    return passwordKey;
  }

  return {
    signIn,

    /**
     * Signs in as `signIn` does, and opens the member's own key with what they proved: their
     * password (making the key on the first one) or an access key that holds a copy. No key while
     * their lock is locked, or for an access key made without one.
     */
    async unlock(
      proof: SignInProof,
      from?: string,
    ): Promise<{ member: PersonId; key?: OpenKey | undefined }> {
      const member = await signIn(proof, from);
      if ('key' in proof) {
        return { member, key: await vaults.withToken(proof.key.trim()) };
      }
      const passwordKey = await passwordKeyFor(proof.password, member);
      return {
        member,
        key: passwordKey ? await vaults.withPassword(member, passwordKey) : undefined,
      };
    },

    /**
     * Sets a member's password, replacing any earlier one: for the server's first administrator.
     * Their lock is made with it, or, if they had one, locked as after a reset.
     */
    async setPassword(member: PersonId, password: string): Promise<{ key?: OpenKey | undefined }> {
      const hadLock = (await vaults.status(member)) !== 'none';
      const passwordKey = await setPassword(await requireMember(member), password);
      if (hadLock) {
        await vaults.lockAfterReset(member);
        return {};
      }
      return { key: await vaults.withPassword(member, passwordKey) };
    },

    /**
     * A member changes their own password. `current` is required if they already have one. The new
     * password opens their lock as the old one did; `key` is the one the caller already holds,
     * which keeps it open when the old password no longer did. Returns the opened key.
     */
    async changePassword(
      member: PersonId,
      current: string | undefined,
      next: string,
      key?: OpenKey,
    ): Promise<{ key?: OpenKey | undefined }> {
      const stored = await store.getPasswordHash(member);
      let currentKey: string | undefined;
      if (stored) {
        try {
          currentKey = await checkedPasswordKey(member, current ?? '');
        } catch (error) {
          throw error instanceof ClonaarMemoryError && error.code === 'forbidden'
            ? new ClonaarMemoryError('forbidden', 'Your current password is not right.')
            : error;
        }
      }
      const opened =
        key ?? (currentKey ? await vaults.withPasswordIfMade(member, currentKey) : undefined);
      const passwordKey = await newPasswordKey(await requireMember(member), next);
      if (opened) {
        // The new password and the copy of the key it opens are saved together.
        await store.setPasswordHash(
          member,
          await hashPasswordKey(passwordKey),
          await vaults.withPasswordCopy(opened, passwordKey),
        );
        return { key: opened };
      }
      await store.setPasswordHash(member, await hashPasswordKey(passwordKey));
      return (await vaults.status(member)) === 'none'
        ? { key: await vaults.withPassword(member, passwordKey) }
        : {};
    },

    /**
     * Opens the member's key on their page: with their password, or, while it is locked after a
     * reset, with their recovery key and their password, which opens it from then on.
     */
    async openWith(member: PersonId, password: string, recoveryKey?: string): Promise<OpenKey> {
      const passwordKey = await checkedPasswordKey(member, password);
      const key = recoveryKey?.trim()
        ? await vaults.recover(member, recoveryKey, passwordKey)
        : await vaults.withPasswordIfMade(member, passwordKey);
      if (!key) {
        throw new ClonaarMemoryError(
          'invalid',
          recoveryKey?.trim()
            ? 'That recovery key does not match.'
            : 'Your password does not open your private memories yet. Use your recovery key.',
        );
      }
      return key;
    },

    /**
     * Gives up a lock nobody can open: deletes the private memories it locked and makes a new lock
     * for this password. Their assistants must connect again.
     */
    async startAgain(member: PersonId, password: string): Promise<OpenKey> {
      return vaults.startAgain(member, await checkedPasswordKey(member, password));
    },

    /**
     * A forgotten password where nobody can send a sign-in link (a service that keeps each person
     * apart has no administrator over them): the recovery key opens the member's lock, and the new
     * password opens it from then on. Every browser is signed out; assistants keep their own
     * copies. A wrong key counts towards the same lock as a wrong password.
     */
    async recover(
      username: string,
      recoveryKey: string,
      password: string,
      from?: string,
    ): Promise<{ member: PersonId; key: OpenKey }> {
      let id: PersonId | undefined;
      try {
        id = toPersonId(username.trim());
      } catch {
        id = undefined;
      }
      const name = id ?? username.trim().toLowerCase();
      checkLock(name, from);
      const member = id ? await store.getMember(id) : undefined;
      const mismatch = () =>
        new ClonaarMemoryError('forbidden', 'That recovery key does not match this username.');
      if (!member || member.elsewhere) {
        recordFailure(name, from, false);
        throw mismatch();
      }
      const passwordKey = await newPasswordKey(member, password);
      const key = await vaults.recover(member.id, recoveryKey, passwordKey);
      if (!key) {
        recordFailure(name, from, true);
        throw mismatch();
      }
      recordSuccess(name, from);
      await store.setPasswordHash(
        member.id,
        await hashPasswordKey(passwordKey),
        await vaults.withPasswordCopy(key, passwordKey),
      );
      await store.deleteWebSessionsOf(member.id);
      return { member: member.id, key };
    },

    hasPassword: async (member: PersonId) => (await store.getPasswordHash(member)) !== undefined,

    /**
     * Creates a single-use link with which a member chooses their password, replacing any earlier
     * one. The secret is returned once and stored hashed. `by` is the administrator who made it, left
     * out when the server's command line did; the member sees it on their own page.
     */
    async createLink(member: PersonId, by?: PersonId): Promise<{ token: string; expiresAt: Date }> {
      await requireMember(member);
      const token = LINK_PREFIX + routedSecret(route);
      const createdAt = now();
      const expiresAt = new Date(createdAt.getTime() + SIGN_IN_LINK_TTL);
      await store.replaceSignInLink({ hash: hash(token), member, createdAt, expiresAt });
      await store.addAccountEvent({ member, kind: 'link-made', by, at: createdAt });
      return { token, expiresAt };
    },

    /** What happened to a member's sign-in, newest first: links made for them and used. */
    events: (member: PersonId, limit = 20) => store.listAccountEvents(member, limit),

    /** Who a link is for, without using it: undefined once it expired or was used. */
    peekLink: linkMember,

    /**
     * Uses a link: sets the member's password and ends their web sessions elsewhere. A link works
     * once; a bad password or recovery key leaves it unused, so they can try again.
     *
     * Their lock: made with this password when they join; when they already had one, the recovery
     * key opens it for the new password, and without it the new password does not open it, so
     * whoever used the link cannot read their private memories. Returns the member and their key.
     */
    async useLink(
      token: string,
      password: string,
      recoveryKey?: string,
    ): Promise<{ member: PersonId; key?: OpenKey | undefined }> {
      const member = await linkMember(token);
      if (!member) {
        throw new ClonaarMemoryError('not_found', 'This link has expired or was already used.');
      }
      const problem = passwordProblem(password, member.id);
      if (problem) {
        throw new ClonaarMemoryError('invalid', problem);
      }
      const recovering = recoveryKey?.trim() ? recoveryKey.trim() : undefined;
      if (recovering && !(await vaults.recoveryFits(member.id, recovering))) {
        throw new ClonaarMemoryError(
          'invalid',
          'That recovery key does not match. Check it and try again.',
        );
      }
      const taken = await store.takeSignInLink(hash(token), now());
      if (!taken || taken.alreadyUsed || taken.link.expiresAt <= now()) {
        throw new ClonaarMemoryError('not_found', 'This link has expired or was already used.');
      }
      const hadLock = (await vaults.status(member.id)) !== 'none';
      const passwordKey = await setPassword(member, password);
      await store.addAccountEvent({ member: member.id, kind: 'password-set-with-link', at: now() });
      await store.deleteWebSessionsOf(member.id);
      let key: OpenKey | undefined;
      if (!hadLock) {
        key = await vaults.withPassword(member.id, passwordKey);
      } else if (recovering) {
        key = await vaults.recover(member.id, recovering, passwordKey);
      } else {
        await vaults.lockAfterReset(member.id);
      }
      return { member: member.id, key };
    },
  };
}
