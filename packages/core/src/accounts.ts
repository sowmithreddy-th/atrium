import { AtriumError } from './errors.js';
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
import { hash, secret } from './secrets.js';
import type { AtriumStore } from './store.js';

/**
 * How people sign in: a username and a password they chose, set through a single-use link the
 * administrator sends them. Access keys (`atr_…`) remain for programs and still sign in too.
 */

/** How long a sign-in link works, in milliseconds. */
export const SIGN_IN_LINK_TTL = 7 * 24 * 60 * 60_000;

/** Failed password attempts allowed before a username is locked for a while. */
const FREE_FAILURES = 5;
const FIRST_LOCK = 30_000;
const LONGEST_LOCK = 15 * 60_000;
/** Usernames whose failures are remembered at once; the oldest are forgotten first. */
const REMEMBERED = 10_000;

const LINK_PREFIX = 'atl_';

/** `password` is the password itself or the password key a page's script made from it. */
export type SignInProof =
  | { readonly key: string }
  | { readonly username: string; readonly password: string };

export function createAccounts(deps: {
  store: AtriumStore;
  now: () => Date;
  /** Resolves a member's own access token, as `Atrium.authenticate` does. */
  authenticateMember: (token: string) => Promise<PersonId | undefined>;
  /** Turns a username, or a full address, into this server's member id; throws if malformed. */
  toPersonId: (input: string) => PersonId;
}) {
  const { store, now, authenticateMember, toPersonId } = deps;
  const failures = new Map<string, { count: number; lockedUntil: number }>();
  // Compared against when there is no password to check, so a wrong username takes as long as a
  // wrong password and does not reveal who is a member.
  let decoy: Promise<string> | undefined;

  const older = () =>
    new AtriumError(
      'forbidden',
      'This password was saved by an older Atrium. Ask your administrator for a new sign-in link.',
    );

  const wrong = () => new AtriumError('forbidden', 'That username and password do not match.');

  function checkLock(username: string) {
    const entry = failures.get(username);
    const wait = entry ? entry.lockedUntil - now().getTime() : 0;
    if (wait > 0) {
      const minutes = Math.ceil(wait / 60_000);
      throw new AtriumError(
        'rate_limited',
        `Too many tries. Try again in ${minutes === 1 ? 'a minute' : `${minutes} minutes`}.`,
      );
    }
  }

  function recordFailure(username: string) {
    const count = (failures.get(username)?.count ?? 0) + 1;
    const over = count - FREE_FAILURES + 1;
    const lock = over > 0 ? Math.min(FIRST_LOCK * 2 ** (over - 1), LONGEST_LOCK) : 0;
    failures.delete(username);
    failures.set(username, { count, lockedUntil: now().getTime() + lock });
    if (failures.size > REMEMBERED) {
      const oldest = failures.keys().next().value;
      if (oldest !== undefined) {
        failures.delete(oldest);
      }
    }
  }

  async function setPassword(member: Member, password: string): Promise<void> {
    const problem = passwordProblem(password, member.id);
    const key = problem ? undefined : await passwordKeyFor(password, member.id);
    if (problem || key === undefined) {
      throw new AtriumError('invalid', problem ?? 'That password could not be used.');
    }
    await store.setPasswordHash(member.id, await hashPasswordKey(key));
  }

  async function requireMember(id: PersonId): Promise<Member> {
    const member = await store.getMember(id);
    if (!member) {
      throw new AtriumError('not_found', 'No such member.');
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

  return {
    /**
     * Checks a username and password, or an access key, and returns the member. A wrong answer is
     * `forbidden`; after five wrong passwords in a row a username is locked, from 30 seconds
     * doubling to 15 minutes, and further tries are `rate_limited`.
     */
    async signIn(proof: SignInProof): Promise<PersonId> {
      if ('key' in proof) {
        const member = await authenticateMember(proof.key.trim());
        if (!member) {
          throw new AtriumError('forbidden', 'That access key is not valid.');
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
      checkLock(username);
      const stored = id && (await store.getPasswordHash(id));
      decoy ??= passwordKeyFor(secret(), 'nobody@atrium').then((key) => hashPasswordKey(key ?? ''));
      const matches = await verifyPassword(proof.password, id ?? username, stored || (await decoy));
      if (!id || !stored || !matches) {
        recordFailure(username);
        // A page's script sent a key, which an older hash cannot check.
        throw stored && isOlderPasswordHash(stored) && isPasswordKey(proof.password)
          ? older()
          : wrong();
      }
      failures.delete(username);
      if (isOlderPasswordHash(stored)) {
        // Saved before password keys; the password was sent, so it is stored the new way now.
        const key = await passwordKeyFor(proof.password, id);
        if (key !== undefined) {
          await store.setPasswordHash(id, await hashPasswordKey(key));
        }
      }
      return id;
    },

    /** Sets a member's password, replacing any earlier one. */
    async setPassword(member: PersonId, password: string): Promise<void> {
      await setPassword(await requireMember(member), password);
    },

    /** A member changes their own password. `current` is required if they already have one. */
    async changePassword(
      member: PersonId,
      current: string | undefined,
      next: string,
    ): Promise<void> {
      const stored = await store.getPasswordHash(member);
      if (stored && !(current && (await verifyPassword(current, member, stored)))) {
        throw new AtriumError('forbidden', 'Your current password is not right.');
      }
      await setPassword(await requireMember(member), next);
    },

    hasPassword: async (member: PersonId) => (await store.getPasswordHash(member)) !== undefined,

    /**
     * Creates a single-use link with which a member chooses their password, replacing any earlier
     * one. The secret is returned once and stored hashed. `by` is the administrator who made it, left
     * out when the server's command line did; the member sees it on their own page.
     */
    async createLink(member: PersonId, by?: PersonId): Promise<{ token: string; expiresAt: Date }> {
      await requireMember(member);
      const token = LINK_PREFIX + secret();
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
     * Uses a link: sets the member's password and ends their web sessions elsewhere. Returns the
     * member. A link works once; a bad password leaves it unused, so they can try again.
     */
    async useLink(token: string, password: string): Promise<PersonId> {
      const member = await linkMember(token);
      if (!member) {
        throw new AtriumError('not_found', 'This link has expired or was already used.');
      }
      const problem = passwordProblem(password, member.id);
      if (problem) {
        throw new AtriumError('invalid', problem);
      }
      const taken = await store.takeSignInLink(hash(token), now());
      if (!taken || taken.alreadyUsed || taken.link.expiresAt <= now()) {
        throw new AtriumError('not_found', 'This link has expired or was already used.');
      }
      await setPassword(member, password);
      await store.addAccountEvent({ member: member.id, kind: 'password-set-with-link', at: now() });
      await store.deleteWebSessionsOf(member.id);
      return member.id;
    },
  };
}
