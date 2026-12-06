import type { Placement, PlacementReason } from '@atrium-ai/filter';
import type { PersonId } from './person-id.js';

/** A person with an account on this server. */
export interface Member {
  readonly id: PersonId;
  readonly displayName: string;
  readonly createdAt: Date;
}

/** Where a kept memory lives. A statement placed `never_store` is never kept. */
export type StoredPlacement = Exclude<Placement, 'never_store'>;

/** Who decided a memory's placement: the filter, or the person by changing it. */
export type PlacedBy = 'filter' | 'owner';

/** One fact about a person, kept on their behalf. */
export interface Memory {
  readonly id: string;
  readonly owner: PersonId;
  readonly text: string;
  readonly placement: StoredPlacement;
  readonly placedBy: PlacedBy;
  /** Why the filter did not share it. Empty when shared, or when the owner chose. */
  readonly reasons: readonly PlacementReason[];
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
export interface AuditEntry {
  readonly id: string;
  readonly subject: PersonId;
  readonly reader: PersonId;
  readonly memoryIds: readonly string[];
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
