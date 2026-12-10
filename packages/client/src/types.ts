/** A member's address, `handle@server`. */
export type PersonId = string;

export type Placement = 'shared' | 'private';

/** Who may read a member's shared memories: everyone on the Atrium, or only people they approved. */
export type Readers = 'everyone' | 'approved';

export interface Member {
  readonly id: PersonId;
  readonly displayName: string;
  readonly createdAt: Date;
}

/** Why the filter kept a memory private, or refused a statement. */
export interface PlacementReason {
  readonly kind: string;
  readonly [detail: string]: unknown;
}

export interface Memory {
  readonly id: string;
  readonly text: string;
  readonly placement: Placement;
  /** Who decided the placement: the filter, or the member by changing it. */
  readonly placedBy: 'filter' | 'owner';
  readonly reasons: readonly PlacementReason[];
  /** Where it was saved from; `null` for memories saved before this was recorded. */
  readonly savedVia: SavedVia | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** The member's own page, a program using the HTTP API, or a named AI assistant. */
export type SavedVia =
  | { readonly kind: 'page' }
  | { readonly kind: 'api' }
  | { readonly kind: 'assistant'; readonly name: string };

/** The result for one saved statement. */
export type SaveResult =
  /** `replaces`: an earlier memory this one changed, now set aside (see the account page). */
  | { readonly status: 'stored'; readonly memory: Memory; readonly replaces?: Memory }
  /** Already kept, so not added again; `memory` is the one kept. */
  | { readonly status: 'already'; readonly memory: Memory }
  | { readonly status: 'refused'; readonly reasons: readonly PlacementReason[] };

/** Another member's shared memory, as a reader sees it. */
export interface SharedMemory {
  readonly id: string;
  readonly text: string;
  readonly createdAt: Date;
}

export interface Answer {
  readonly about: Member;
  /** What bears on the question, most useful first. */
  readonly memories: readonly SharedMemory[];
  /**
   * Which memories bear on the question could not be checked just now, so none were sent. It does
   * not mean they shared nothing.
   */
  readonly unchecked?: true;
  /**
   * How to answer from these memories: what may be guessed and what never. Give it to the model
   * that writes the answer.
   */
  readonly guidance: string;
}

export interface Access {
  readonly owner: PersonId;
  readonly viewer: PersonId;
  readonly state: 'requested' | 'approved';
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface AccessOverview {
  /** Who may read my shared memories: everyone on this Atrium (the default) or only `viewers`. */
  readonly readers: Readers;
  /** People I approved, who may read my shared memories whichever `readers` I chose. */
  readonly viewers: readonly Access[];
  /** People asking to read my shared memories. */
  readonly requests: readonly Access[];
  /** People who approved me. Everyone on the Atrium who lets everyone read may be asked too. */
  readonly reading: readonly Access[];
  /** My requests still waiting for an answer. */
  readonly pending: readonly Access[];
}

export interface Block {
  readonly blocked: PersonId;
  readonly createdAt: Date;
}

/** An AI assistant the member connected by signing in. */
export interface Connection {
  readonly id: string;
  readonly client: string;
  readonly clientId: string;
  readonly createdAt: Date;
  readonly lastUsedAt: Date;
}
