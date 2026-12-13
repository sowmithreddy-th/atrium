import type {
  Access,
  AccountEvent,
  Block,
  Connection,
  Credential,
  Member,
  MemberAccount,
  Memory,
  PlacedBy,
  Readers,
  RegisteredClient,
  SignInLink,
  StoredPlacement,
  WebSession,
  Withheld,
} from './model.js';
import type { PersonId } from './person-id.js';
import type { Photo } from './photo.js';
import type { VaultRecord } from './vault.js';

/**
 * Where Atrium keeps its data. `@atrium-ai/store-sqlite` implements it; any other database can.
 *
 * Methods that change more than one row must do so atomically.
 */
export interface AtriumStore {
  /** Adds a member. Returns false if the id is taken. */
  addMember(member: Member): Promise<boolean>;
  /**
   * Keeps a card for someone kept elsewhere (`Member.elsewhere`), or updates its name. Never
   * changes a member who is not a card.
   */
  putCard(card: { id: PersonId; displayName: string; createdAt: Date }): Promise<void>;
  getMember(id: PersonId): Promise<Member | undefined>;
  listMembers(): Promise<Member[]>;
  setAdmin(id: PersonId, admin: boolean): Promise<void>;
  /** Changes the name a member is shown by. */
  setDisplayName(id: PersonId, displayName: string): Promise<void>;
  /**
   * Gives a member who has not chosen a password yet a new id, and moves every row that names them
   * to it, atomically: `taken` when the new id is someone else's, `joined` once they have a
   * password (people and assistants find someone by their id, so it changes only before they join),
   * `missing` when there is no such member.
   */
  changeIdBeforeJoining(
    from: PersonId,
    to: PersonId,
  ): Promise<'changed' | 'taken' | 'joined' | 'missing'>;
  /** Records that a member hid the getting-started steps on their page. */
  hideGuide(id: PersonId, at: Date): Promise<void>;
  /** Whether a member hid the getting-started steps on their page. */
  guideHidden(id: PersonId): Promise<boolean>;
  /** Records that a member closed the announcement with this id. */
  closeAnnouncement(id: PersonId, announcement: string): Promise<void>;
  /** The id of the announcement a member last closed, if any. */
  closedAnnouncement(id: PersonId): Promise<string | undefined>;
  /** Sets a member's photo, already checked (see photo.ts), or removes it with undefined. */
  putPhoto(id: PersonId, photo: Photo | undefined): Promise<void>;
  getPhoto(id: PersonId): Promise<Photo | undefined>;
  /** The version of every member's photo, for the members who have one. */
  photoVersions(): Promise<ReadonlyMap<PersonId, string>>;
  /** Who may read a member's shared memories; `everyone` unless they chose otherwise. */
  getReaders(id: PersonId): Promise<Readers>;
  setReaders(id: PersonId, readers: Readers): Promise<void>;
  /**
   * Deletes a member and everything that is theirs: memories, keys, approvals both ways, blocks,
   * connections, sessions, sign-in links and the count of answers about them. Returns false if there was none.
   */
  removeMember(id: PersonId): Promise<boolean>;
  /** Every member, with whether they can sign in yet; a link counts only if unused at `now`. */
  listMemberAccounts(now: Date): Promise<MemberAccount[]>;

  /** The stored hash of a member's password, if they chose one. */
  getPasswordHash(member: PersonId): Promise<string | undefined>;
  /**
   * Saves the hash of a member's password. Given `vault`, saves that lock too, in the same
   * transaction, so a new password and the copy of the key it opens are never saved apart.
   */
  setPasswordHash(member: PersonId, hash: string, vault?: VaultRecord): Promise<void>;

  /** Stores a sign-in link and deletes the member's earlier ones, atomically. */
  replaceSignInLink(link: SignInLink): Promise<void>;
  findSignInLink(hash: string): Promise<SignInLink | undefined>;
  /**
   * Marks a sign-in link used and returns it as it was, atomically, so it works only once.
   * `alreadyUsed` is true if it had been used before.
   */
  takeSignInLink(
    hash: string,
    at: Date,
  ): Promise<{ link: SignInLink; alreadyUsed: boolean } | undefined>;

  /** The server's own settings, saved by its setup page. */
  getSettings(): Promise<Record<string, string>>;
  /** Saves settings; a `null` value deletes that setting. */
  putSettings(values: Readonly<Record<string, string | null>>): Promise<void>;

  /** `label` names the program the key was made for, such as "Claude Code". */
  addToken(token: {
    hash: string;
    member: PersonId;
    createdAt: Date;
    label?: string | undefined;
    /** A copy of the member's own key, locked by the token. */
    vault?: string | undefined;
  }): Promise<void>;
  findToken(
    hash: string,
  ): Promise<
    { member: PersonId; label?: string | undefined; vault?: string | undefined } | undefined
  >;
  /** How many access keys a member has. */
  countTokens(member: PersonId): Promise<number>;
  /** Deletes every token of a member. Returns how many were deleted. */
  revokeTokens(member: PersonId): Promise<number>;

  addMemories(memories: readonly Memory[]): Promise<void>;
  getMemory(id: string): Promise<Memory | undefined>;
  /**
   * A member's memories, newest first. Replaced memories are left out unless `replaced` asks for
   * them: `include` for all, `only` for the replaced ones alone.
   */
  listMemories(
    owner: PersonId,
    filter?: {
      placement?: StoredPlacement | undefined;
      replaced?: 'include' | 'only' | undefined;
    },
  ): Promise<Memory[]>;
  /** Sets who sees a shared memory (`Memory.audience`); undefined for everyone. */
  setAudience(id: string, audience: readonly string[] | undefined): Promise<void>;
  /** Marks a memory replaced by another, or, with `undefined`, current again. */
  setReplaced(id: string, replaced: { by: string; at: Date } | undefined): Promise<void>;
  /** Changes where a memory lives; `text` and `reasons` replace the stored ones when given. */
  setPlacement(
    id: string,
    change: {
      placement: StoredPlacement;
      placedBy: PlacedBy;
      updatedAt: Date;
      text?: string | undefined;
      reasons?: Memory['reasons'] | undefined;
    },
  ): Promise<void>;
  deleteMemory(id: string): Promise<boolean>;

  getAccess(owner: PersonId, viewer: PersonId): Promise<Access | undefined>;
  putAccess(access: Access): Promise<void>;
  deleteAccess(owner: PersonId, viewer: PersonId): Promise<boolean>;
  listAccess(query: { owner?: PersonId; viewer?: PersonId }): Promise<Access[]>;

  /** Records the block and deletes all access between the two people, in both directions. */
  block(block: Block): Promise<void>;
  unblock(blocker: PersonId, blocked: PersonId): Promise<boolean>;
  /** True if either person has blocked the other. */
  isBlockedEitherWay(a: PersonId, b: PersonId): Promise<boolean>;
  listBlocks(blocker: PersonId): Promise<Block[]>;

  /**
   * People `owner` does not share with: one way and silent (Instagram's "Hide story from"). They
   * read none of the owner's shared memories, whatever group the two are in; the owner still reads
   * theirs. Kept until the owner shares again, or either is deleted.
   */
  withhold(withheld: Withheld): Promise<void>;
  unwithhold(owner: PersonId, person: PersonId): Promise<boolean>;
  isWithheld(owner: PersonId, person: PersonId): Promise<boolean>;
  listWithheld(owner: PersonId): Promise<Withheld[]>;

  /** A member's own lock on their private memories; see `vault.ts`. */
  getVault(member: PersonId): Promise<VaultRecord | undefined>;
  /** Saves a member's lock, replacing any earlier one. */
  putVault(record: VaultRecord): Promise<void>;
  /** Removes every copy of the member's key held by their sessions and access keys. */
  forgetVaultCopies(member: PersonId): Promise<void>;

  addAccountEvent(event: AccountEvent): Promise<void>;
  /** A member's account events, newest first. */
  listAccountEvents(member: PersonId, limit: number): Promise<AccountEvent[]>;

  /** Notes that the subject's shared memories answered a question: the time only, never who asked. */
  addAnswer(subject: PersonId, at: Date): Promise<void>;
  /** How many questions the subject's shared memories answered since `since`. */
  countAnswers(subject: PersonId, since: Date): Promise<number>;

  addClient(client: RegisteredClient): Promise<void>;
  getClient(id: string): Promise<RegisteredClient | undefined>;

  addConnection(connection: Connection): Promise<void>;
  getConnection(id: string): Promise<Connection | undefined>;
  /** A member's connections, most recently used first. */
  listConnections(member: PersonId): Promise<Connection[]>;
  touchConnection(id: string, at: Date): Promise<void>;
  /** Deletes a connection and its tokens. */
  deleteConnection(id: string): Promise<boolean>;
  /** Deletes every connection of a member and their tokens. Returns how many. */
  deleteConnectionsOf(member: PersonId): Promise<number>;

  addCredentials(credentials: readonly Credential[]): Promise<void>;
  findCredential(hash: string, kind: Credential['kind']): Promise<Credential | undefined>;
  /**
   * Marks a single-use credential used and returns it as it was, atomically, so two callers can
   * never both use it. `alreadyUsed` is true if it had been used before.
   */
  takeCredential(
    hash: string,
    kind: Credential['kind'],
    at: Date,
  ): Promise<{ credential: Credential; alreadyUsed: boolean } | undefined>;
  /** Deletes credentials that expired before the given time. */
  deleteExpiredCredentials(before: Date): Promise<void>;

  addWebSession(session: WebSession): Promise<void>;
  /** Gives a session a copy of its member's key, or takes it away. */
  setWebSessionVault(hash: string, vault: string | undefined): Promise<void>;
  findWebSession(hash: string): Promise<WebSession | undefined>;
  touchWebSession(hash: string, lastUsedAt: Date, expiresAt: Date): Promise<void>;
  deleteWebSession(hash: string): Promise<boolean>;
  /** Ends every web session of a member. Returns how many. */
  deleteWebSessionsOf(member: PersonId): Promise<number>;
  deleteExpiredWebSessions(before: Date): Promise<void>;
}
