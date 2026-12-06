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
