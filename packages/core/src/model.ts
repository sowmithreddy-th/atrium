import type { Placement, PlacementReason } from '@atrium-ai/filter';
import type { PersonId } from './person-id.js';

/** A person with an account on this server. */
/**
 * Who may read a member's shared memories: everyone on this Atrium (the default: being invited is
 * the trust step, as in a family circle), or only people the member approved.
 */
export type Readers = 'everyone' | 'approved';

export const READERS: readonly Readers[] = ['everyone', 'approved'];

export interface Member {
  readonly id: PersonId;
  readonly displayName: string;
  /** Administrators add and remove members and change the server's settings. */
  readonly admin: boolean;
  readonly createdAt: Date;
  /**
   * Someone whose account and memories are kept in their own place, on a service that keeps each
   * person apart (see `Network`): this row is only a card for them, so blocks can name them. A card
   * never signs in and holds no memories.
   */
  readonly elsewhere?: boolean | undefined;
}

/** A member as the administrator sees them: whether they can sign in yet. */
export interface MemberAccount {
  readonly member: Member;
  /** True once the member has chosen a password. */
  readonly hasPassword: boolean;
  /** When the member's unused sign-in link expires, if they have one. */
  readonly linkExpiresAt?: Date | undefined;
}

/**
 * A single-use link that lets a member choose their password: an invitation for someone new, or
 * a way back in for someone who forgot theirs. Only the hash of the link's secret is stored.
 */
export interface SignInLink {
  readonly hash: string;
  readonly member: PersonId;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly usedAt?: Date | undefined;
}

/** Where a kept memory lives. A statement placed `never_store` is never kept. */
export type StoredPlacement = Exclude<Placement, 'never_store'>;

/** Who decided a memory's placement: the filter, or the person by changing it. */
export type PlacedBy = 'filter' | 'owner';

/**
 * Where a memory was saved from: the member's own page, a program using the HTTP API, or an AI
 * assistant, named by the connection it signed in with or the program its access key was made for.
 */
export type SavedVia =
  | { readonly kind: 'page' }
  | { readonly kind: 'api' }
  | { readonly kind: 'assistant'; readonly name: string };

/** One fact about a person, kept on their behalf. */
export interface Memory {
  readonly id: string;
  readonly owner: PersonId;
  readonly text: string;
  readonly placement: StoredPlacement;
  readonly placedBy: PlacedBy;
  /** Why the filter did not share it. Empty when shared, or when the owner chose. */
  readonly reasons: readonly PlacementReason[];
  /** Absent for memories saved before this was recorded. */
  readonly savedVia?: SavedVia | undefined;
  /**
   * Who sees a shared memory where people share through groups (see `Network`): only people in
   * these groups. Absent: everyone the owner shares with.
   */
  readonly audience?: readonly string[] | undefined;
  /**
   * A private memory locked with its owner's own key, which this request does not hold: its text
   * and reasons are empty. See `vault.ts`.
   */
  readonly locked?: boolean | undefined;
  /**
   * Set when a later memory replaced this one (it changed, or said the same more fully). A replaced
   * memory is read by nobody, the owner's assistants included; the owner can restore or delete it.
   */
  readonly replaced?: { readonly by: string; readonly at: Date } | undefined;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * Permission for `viewer` to read `owner`'s shared memories. `requested` until the owner
 * approves it; declining or revoking deletes it.
 */
export interface Access {
  readonly owner: PersonId;
  readonly viewer: PersonId;
  readonly state: 'requested' | 'approved';
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface Block {
  readonly blocker: PersonId;
  readonly blocked: PersonId;
  readonly createdAt: Date;
}

/** A record that `reader` was given some of `subject`'s shared memories. */

/**
 * Something that happened to a member's way of signing in, shown on their own page. Nothing lets an
 * administrator change or remove it, so a reset link an administrator used themselves cannot be hidden
 * from the person it was for.
 */
export interface AccountEvent {
  readonly member: PersonId;
  /** A sign-in link was made for them; their password was set with one. */
  readonly kind: 'link-made' | 'password-set-with-link';
  /** The administrator who made the link; undefined when the server's command line made it. */
  readonly by?: PersonId | undefined;
  readonly at: Date;
}

/** A client that registered itself because it has no metadata document (RFC 7591). */
export interface RegisteredClient {
  readonly id: string;
  readonly name: string;
  readonly redirectUris: readonly string[];
  readonly createdAt: Date;
}

/** An AI assistant a member allowed to act for them through the MCP connector. */
export interface Connection {
  readonly id: string;
  readonly member: PersonId;
  readonly clientId: string;
  readonly clientName: string;
  readonly createdAt: Date;
  readonly lastUsedAt: Date;
}

/** A member signed in to the web page. Only the hash of the session token is stored. */
export interface WebSession {
  readonly hash: string;
  readonly member: PersonId;
  readonly createdAt: Date;
  readonly lastUsedAt: Date;
  readonly expiresAt: Date;
  /** A copy of the member's own key, locked by the session token (see `vault.ts`). */
  readonly vault?: string | undefined;
  /**
   * The sign-in elsewhere this session came from, when a service keeps people's accounts: its id,
   * so signing out there signs this browser out here too.
   */
  readonly via?: string | undefined;
}

/**
 * A hashed secret of the authorization flow: a sign-in in progress, a code, or an access or
 * refresh token. Only the hash is stored.
 */
export interface Credential {
  readonly hash: string;
  readonly kind: 'request' | 'code' | 'access' | 'refresh';
  /** The connection an access or refresh token belongs to. */
  readonly connection?: string | undefined;
  readonly data: Readonly<Record<string, string>>;
  readonly expiresAt: Date;
  /** When a single-use credential was used. */
  readonly usedAt?: Date | undefined;
}
