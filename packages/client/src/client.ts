import { segment, Transport, type TransportOptions } from './http.js';
import type {
  Access,
  AccessOverview,
  Answer,
  AuditEntry,
  Block,
  Connection,
  Member,
  Memory,
  PersonId,
  Placement,
  PlacementReason,
  SaveResult,
  SharedMemory,
} from './types.js';

type Wire<T> = { [K in keyof T]: T[K] extends Date ? string : T[K] };

const member = (raw: Wire<Member>): Member => ({ ...raw, createdAt: new Date(raw.createdAt) });

const memory = (raw: Wire<Memory>): Memory => ({
  ...raw,
  createdAt: new Date(raw.createdAt),
  updatedAt: new Date(raw.updatedAt),
});

const sharedMemory = (raw: Wire<SharedMemory>): SharedMemory => ({
  ...raw,
  createdAt: new Date(raw.createdAt),
});

const access = (raw: Wire<Access>): Access => ({
  ...raw,
  createdAt: new Date(raw.createdAt),
  updatedAt: new Date(raw.updatedAt),
});

const block = (raw: Wire<Block>): Block => ({ ...raw, createdAt: new Date(raw.createdAt) });

const auditEntry = (raw: Wire<AuditEntry>): AuditEntry => ({ ...raw, at: new Date(raw.at) });

const connection = (raw: Wire<Connection>): Connection => ({
  ...raw,
  createdAt: new Date(raw.createdAt),
  lastUsedAt: new Date(raw.lastUsedAt),
});

type WireSaveResult =
  | { status: 'stored'; memory: Wire<Memory> }
  | { status: 'refused'; reasons: readonly PlacementReason[] };

/**
 * Acts for one member of an Atrium server.
 *
 * ```ts
 * const atrium = new AtriumClient({ baseUrl: 'https://atrium.example', token: process.env.ATRIUM_TOKEN });
 * await atrium.memories.save(['Is training for the Chicago marathon in October']);
 * const answer = await atrium.ask('mom', { question: 'birthday gift ideas' });
 * ```
 */
export class AtriumClient {
  readonly #http: Transport;

  constructor(options: TransportOptions) {
    this.#http = new Transport(options);
  }

  /** The member this client acts for. */
  async me(): Promise<Member> {
    return member(await this.#http.request('GET', '/v1/me'));
  }

  readonly memories = {
    /**
     * Saves statements about the member. The server places each one as shared or private, and
     * refuses statements that must never be stored.
     */
    save: async (statements: readonly string[]): Promise<SaveResult[]> => {
      const { results } = await this.#http.request<{ results: WireSaveResult[] }>(
        'POST',
        '/v1/memories',
        { statements },
      );
      return results.map((result) =>
        result.status === 'stored' ? { status: 'stored', memory: memory(result.memory) } : result,
      );
    },

    /** The member's memories, newest first. */
    list: async (filter: { placement?: Placement } = {}): Promise<Memory[]> => {
      const query = filter.placement ? `?placement=${filter.placement}` : '';
      const { memories } = await this.#http.request<{ memories: Wire<Memory>[] }>(
        'GET',
        `/v1/memories${query}`,
      );
      return memories.map(memory);
    },

    /** Moves a memory to shared or private. */
    setPlacement: async (id: string, placement: Placement): Promise<Memory> =>
      memory(await this.#http.request('PATCH', `/v1/memories/${segment(id)}`, { placement })),

    /** Deletes a memory for good. */
    delete: (id: string): Promise<void> =>
      this.#http.request('DELETE', `/v1/memories/${segment(id)}`),
  };

  readonly access = {
    overview: async (): Promise<AccessOverview> => {
      const raw = await this.#http.request<Record<keyof AccessOverview, Wire<Access>[]>>(
        'GET',
        '/v1/access',
      );
      return {
        viewers: raw.viewers.map(access),
        requests: raw.requests.map(access),
        reading: raw.reading.map(access),
        pending: raw.pending.map(access),
      };
    },

    /** Asks a member for permission to read their shared memories. */
    request: async (person: PersonId): Promise<Access> =>
      access(await this.#http.request('POST', '/v1/access/requests', { person })),

    /** Lets a member read my shared memories, whether or not they asked. */
    approve: async (person: PersonId): Promise<Access> =>
      access(await this.#http.request('PUT', `/v1/access/viewers/${segment(person)}`)),

    /** Declines a request, or stops a member reading my shared memories. */
    remove: (person: PersonId): Promise<void> =>
      this.#http.request('DELETE', `/v1/access/viewers/${segment(person)}`),

    /** Withdraws my request, or stops reading a member's shared memories. */
    leave: (person: PersonId): Promise<void> =>
      this.#http.request('DELETE', `/v1/access/reading/${segment(person)}`),
  };

  readonly blocks = {
    list: async (): Promise<Block[]> => {
      const { blocks } = await this.#http.request<{ blocks: Wire<Block>[] }>('GET', '/v1/blocks');
      return blocks.map(block);
    },

    /** Ends all access between the member and another, in both directions. */
    add: async (person: PersonId): Promise<Block> =>
      block(await this.#http.request('PUT', `/v1/blocks/${segment(person)}`)),

    /** Removes a block. Access is not restored. */
    remove: (person: PersonId): Promise<void> =>
      this.#http.request('DELETE', `/v1/blocks/${segment(person)}`),
  };

  /**
   * Reads what a member who approved this one has shared, best match to the question first.
   * Fails with `not_available` for anyone else, whatever the reason.
   */
  async ask(about: PersonId, options: { question?: string; limit?: number } = {}): Promise<Answer> {
    const raw = await this.#http.request<{
      about: Wire<Member>;
      memories: Wire<SharedMemory>[];
      guidance: string;
    }>('POST', '/v1/ask', { about, ...options });
    return {
      about: member(raw.about),
      memories: raw.memories.map(sharedMemory),
      guidance: raw.guidance,
    };
  }

  /** Who read the member's shared memories, newest first. */
  async auditLog(page: { limit?: number; before?: Date } = {}): Promise<AuditEntry[]> {
    const query = new URLSearchParams();
    if (page.limit !== undefined) {
      query.set('limit', String(page.limit));
    }
    if (page.before) {
      query.set('before', page.before.toISOString());
    }
    const suffix = query.size ? `?${query}` : '';
    const { entries } = await this.#http.request<{ entries: Wire<AuditEntry>[] }>(
      'GET',
      `/v1/audit${suffix}`,
    );
    return entries.map(auditEntry);
  }

  readonly connections = {
    /** AI assistants the member connected by signing in. */
    list: async (): Promise<Connection[]> => {
      const { connections } = await this.#http.request<{ connections: Wire<Connection>[] }>(
        'GET',
        '/v1/connections',
      );
      return connections.map(connection);
    },

    /** Disconnects an assistant; its tokens stop working at once. */
    remove: (id: string): Promise<void> =>
      this.#http.request('DELETE', `/v1/connections/${segment(id)}`),
  };
}

/** The server administrator's operations: adding members and issuing their access keys. */
export class AtriumAdmin {
  readonly #http: Transport;

  /** `token` is the server's `ATRIUM_ADMIN_TOKEN`. */
  constructor(options: TransportOptions) {
    this.#http = new Transport(options);
  }

  async listMembers(): Promise<Member[]> {
    const { members } = await this.#http.request<{ members: Wire<Member>[] }>(
      'GET',
      '/v1/admin/members',
    );
    return members.map(member);
  }

  async addMember(input: { handle: string; displayName: string }): Promise<Member> {
    return member(await this.#http.request('POST', '/v1/admin/members', input));
  }

  /** Creates an access key for a member. It is returned once and cannot be read again. */
  async issueToken(person: PersonId): Promise<string> {
    const { token } = await this.#http.request<{ token: string }>(
      'POST',
      `/v1/admin/members/${segment(person)}/tokens`,
    );
    return token;
  }

  /** Signs a member out everywhere: their keys and connected assistants stop working. */
  async revokeTokens(person: PersonId): Promise<number> {
    const { revoked } = await this.#http.request<{ revoked: number }>(
      'DELETE',
      `/v1/admin/members/${segment(person)}/tokens`,
    );
    return revoked;
  }
}
