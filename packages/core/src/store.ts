import type {
  Access,
  AuditEntry,
  Block,
  Connection,
  Credential,
  Member,
  Memory,
  PlacedBy,
  RegisteredClient,
  StoredPlacement,
  WebSession,
} from './model.js';
import type { PersonId } from './person-id.js';

/**
 * Where Atrium keeps its data. `@atrium-ai/store-sqlite` implements it; any other database can.
 *
 * Methods that change more than one row must do so atomically.
 */
export interface AtriumStore {
  /** Adds a member. Returns false if the id is taken. */
  addMember(member: Member): Promise<boolean>;
  getMember(id: PersonId): Promise<Member | undefined>;
  listMembers(): Promise<Member[]>;

  addToken(token: { hash: string; member: PersonId; createdAt: Date }): Promise<void>;
  findTokenMember(hash: string): Promise<PersonId | undefined>;
  /** Deletes every token of a member. Returns how many were deleted. */
  revokeTokens(member: PersonId): Promise<number>;

  addMemories(memories: readonly Memory[]): Promise<void>;
  getMemory(id: string): Promise<Memory | undefined>;
  /** A member's memories, newest first. */
  listMemories(
    owner: PersonId,
    filter?: { placement?: StoredPlacement | undefined },
  ): Promise<Memory[]>;
  setPlacement(
    id: string,
    change: { placement: StoredPlacement; placedBy: PlacedBy; updatedAt: Date },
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

  addAuditEntry(entry: AuditEntry): Promise<void>;
  /** A member's audit entries, newest first. */
  listAuditEntries(
    subject: PersonId,
    page: { limit: number; before?: Date },
  ): Promise<AuditEntry[]>;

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
  findWebSession(hash: string): Promise<WebSession | undefined>;
  touchWebSession(hash: string, lastUsedAt: Date, expiresAt: Date): Promise<void>;
  deleteWebSession(hash: string): Promise<boolean>;
  /** Ends every web session of a member. Returns how many. */
  deleteWebSessionsOf(member: PersonId): Promise<number>;
  deleteExpiredWebSessions(before: Date): Promise<void>;
}
