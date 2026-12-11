import { createHash } from 'node:crypto';
import type { WebSession } from './model.js';
import type { PersonId } from './person-id.js';
import { hash, routedSecret, sameText } from './secrets.js';
import type { AtriumStore } from './store.js';
import type { OpenKey } from './vault.js';

/**
 * Members signed in to the web page. A member signs in with their access key once; the browser then
 * holds only a session token, so the key is never kept by the browser.
 */

/** How long a session lives, in milliseconds. */
export const SESSION_TTL = {
  /** A session not used for this long ends. */
  idle: 7 * 24 * 60 * 60_000,
  /** No session lasts longer than this, however often it is used. */
  absolute: 30 * 24 * 60 * 60_000,
} as const;

const SESSION_PREFIX = 'ats_';
/** Extend a session's expiry at most this often, so reading a page is not always a write. */
const TOUCH_INTERVAL = 5 * 60_000;

export interface StartedSession {
  /** Given to the browser and never stored; only its hash is. */
  readonly token: string;
  readonly member: PersonId;
  readonly expiresAt: Date;
}

export function createSessions(deps: {
  store: AtriumStore;
  now: () => Date;
  /** Resolves a member's own access token, as `Atrium.authenticate` does. */
  authenticateMember: (token: string) => Promise<PersonId | undefined>;
  /** Named in every session token, when a service routes them (see `routedSecret`). */
  route?: string | undefined;
}) {
  const { store, now, authenticateMember, route } = deps;

  function expiry(session: Pick<WebSession, 'createdAt'>, usedAt: Date): Date {
    return new Date(
      Math.min(
        usedAt.getTime() + SESSION_TTL.idle,
        session.createdAt.getTime() + SESSION_TTL.absolute,
      ),
    );
  }

  return {
    /** Starts a session for the member whose access key this is, or returns undefined. */
    async start(memberToken: string): Promise<StartedSession | undefined> {
      const member = await authenticateMember(memberToken);
      return member ? this.startFor(member) : undefined;
    },

    /**
     * Starts a session for a member whose identity the caller has already checked, for example
     * with their password. Given their opened key, the session keeps a copy of it, locked by the
     * session's token, so their private memories open on their page.
     */
    async startFor(member: PersonId, key?: OpenKey, via?: string): Promise<StartedSession> {
      const at = now();
      await store.deleteExpiredWebSessions(at);
      const token = SESSION_PREFIX + routedSecret(route);
      const session: WebSession = {
        hash: hash(token),
        member,
        createdAt: at,
        lastUsedAt: at,
        expiresAt: expiry({ createdAt: at }, at),
        vault: key && key.member === member ? await key.copyFor('session', token) : undefined,
        via,
      };
      await store.addWebSession(session);
      return { token, member, expiresAt: session.expiresAt };
    },

    /** The member a session token belongs to, or undefined once it has ended. */
    async authenticate(token: string): Promise<PersonId | undefined> {
      if (!token.startsWith(SESSION_PREFIX)) {
        return undefined;
      }
      const session = await store.findWebSession(hash(token));
      const at = now();
      if (!session) {
        return undefined;
      }
      if (session.expiresAt <= at) {
        await store.deleteWebSession(session.hash);
        return undefined;
      }
      if (at.getTime() - session.lastUsedAt.getTime() >= TOUCH_INTERVAL) {
        await store.touchWebSession(session.hash, at, expiry(session, at));
      }
      return session.member;
    },

    /** Ends every session that came from these sign-ins elsewhere. */
    endVia(via: readonly string[]): Promise<number> {
      return via.length > 0 ? store.deleteWebSessionsVia(via) : Promise.resolve(0);
    },

    /** Ends a session. Ending one that already ended is not an error. */
    async end(token: string): Promise<void> {
      await store.deleteWebSession(hash(token));
    },

    /**
     * The value every form of a session must send back, so another site cannot submit a form on
     * the member's behalf. Derived from the session token, which it does not reveal.
     */
    formToken(token: string): string {
      return createHash('sha256').update(`atrium-form:${token}`).digest('base64url');
    },

    /** True if `given` is the form token of this session. */
    checkFormToken(token: string, given: string): boolean {
      return sameText(this.formToken(token), given);
    },
  };
}
