import { segment, Transport, type TransportOptions } from './http.js';
import type {
  Answer,
  Block,
  Connection,
  Member,
  Memory,
  PersonId,
  Placement,
  PlacementReason,
  SaveResult,
  SharedMemory,
  SharingOverview,
  Stopped,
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

const stopped = (raw: Wire<Stopped>): Stopped => ({ ...raw, createdAt: new Date(raw.createdAt) });

const block = (raw: Wire<Block>): Block => ({ ...raw, createdAt: new Date(raw.createdAt) });

const connection = (raw: Wire<Connection>): Connection => ({
  ...raw,
  createdAt: new Date(raw.createdAt),
  lastUsedAt: new Date(raw.lastUsedAt),
});

type WireSaveResult =
  | { status: 'stored' | 'already'; memory: Wire<Memory> }
  | { status: 'refused'; reasons: readonly PlacementReason[] };

/**
 * Acts for one member of a Clonaar Memory server.
 *
 * ```ts
 * const clonaar = new ClonaarMemoryClient({ baseUrl: 'https://clonaar.example', token: process.env.CLONAAR_TOKEN });
 * await clonaar.memories.save(['Is training for the Chicago marathon in October']);
 * const answer = await clonaar.ask('mom', { question: 'birthday gift ideas' });
 * ```
 */
export class ClonaarMemoryClient {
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
        result.status === 'refused'
          ? result
          : { status: result.status, memory: memory(result.memory) },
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

  /**
   * Everyone on the server reads what this member shares, except people the member stopped sharing
   * with: one way and silently. The member still reads what those people share.
   */
  readonly sharing = {
    overview: async (): Promise<SharingOverview> => {
      const raw = await this.#http.request<{
        sharedWith: PersonId[];
        stopped: Wire<Stopped>[];
        canAsk: PersonId[];
      }>('GET', '/v1/sharing');
      return { ...raw, stopped: raw.stopped.map(stopped) };
    },

    /** Stops sharing with one person: they read none of my shared memories until I share again. */
    stop: async (person: PersonId): Promise<Stopped> =>
      stopped(await this.#http.request('PUT', `/v1/sharing/stopped/${segment(person)}`)),

    /** Shares with them again, as with everyone else. */
    resume: (person: PersonId): Promise<void> =>
      this.#http.request('DELETE', `/v1/sharing/stopped/${segment(person)}`),
  };

  readonly blocks = {
    list: async (): Promise<Block[]> => {
      const { blocks } = await this.#http.request<{ blocks: Wire<Block>[] }>('GET', '/v1/blocks');
      return blocks.map(block);
    },

    /** Neither the member nor the other reads what the other shares, and neither can reach the other. */
    add: async (person: PersonId): Promise<Block> =>
      block(await this.#http.request('PUT', `/v1/blocks/${segment(person)}`)),

    /** Removes a block: each reads what the other shares again, unless one stopped sharing. */
    remove: (person: PersonId): Promise<void> =>
      this.#http.request('DELETE', `/v1/blocks/${segment(person)}`),
  };

  /**
   * Reads what another member has shared that bears on the question, most useful first. Fails with
   * `not_available` when this member may not read them (they stopped sharing with this one, a
   * block, or no such member), whatever the reason.
   */
  async ask(about: PersonId, options: { question?: string; limit?: number } = {}): Promise<Answer> {
    const raw = await this.#http.request<{
      about: Wire<Member>;
      memories: Wire<SharedMemory>[];
      guidance: string;
      unchecked?: true;
    }>('POST', '/v1/ask', { about, ...options });
    return {
      about: member(raw.about),
      memories: raw.memories.map(sharedMemory),
      guidance: raw.guidance,
      ...(raw.unchecked ? { unchecked: true as const } : {}),
    };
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
export class ClonaarMemoryAdmin {
  readonly #http: Transport;

  /** `token` is the server's `CLONAAR_ADMIN_TOKEN`. */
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
