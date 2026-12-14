/** A member's address, `handle@server`. */
export type PersonId = string;

export type Placement = 'shared' | 'private';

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

/** Someone the member stopped sharing with. */
export interface Stopped {
  readonly person: PersonId;
  readonly createdAt: Date;
}

export interface SharingOverview {
  /** Who reads my shared memories now: everyone on the server but the people below and blocks. */
  readonly sharedWith: readonly PersonId[];
  /** People I stopped sharing with. They are not told, and I still read what they share. */
  readonly stopped: readonly Stopped[];
  /** People whose shared memories I may read, and so may ask about. */
  readonly canAsk: readonly PersonId[];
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
