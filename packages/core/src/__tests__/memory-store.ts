import type {
  Access,
  AccountEvent,
  Block,
  Connection,
  Credential,
  Member,
  MemberAccount,
  Memory,
  RegisteredClient,
  SignInLink,
  WebSession,
  Withheld,
} from '../model.js';
import type { PersonId } from '../person-id.js';
import type { Photo } from '../photo.js';
import type { AtriumStore } from '../store.js';
import type { VaultRecord } from '../vault.js';

/** An `AtriumStore` held in memory, for tests of the service rules. */
export class InMemoryStore implements AtriumStore {
  readonly members = new Map<PersonId, Member>();
  readonly tokens = new Map<string, PersonId>();
  readonly tokenLabels = new Map<string, string>();
  readonly tokenVaults = new Map<string, string>();
  readonly vaults = new Map<PersonId, VaultRecord>();
  readonly guidesHidden = new Set<PersonId>();
  readonly readers = new Map<PersonId, Readers>();
  readonly closed = new Map<PersonId, string>();
  readonly photos = new Map<PersonId, Photo>();
  readonly memories = new Map<string, Memory>();
  readonly access = new Map<string, Access>();
  readonly blocks = new Map<string, Block>();
  readonly withheld = new Map<string, Withheld>();
  readonly answers: { subject: PersonId; at: Date }[] = [];
  readonly accountEvents: AccountEvent[] = [];
  readonly clients = new Map<string, RegisteredClient>();
  readonly connections = new Map<string, Connection>();
  readonly credentials = new Map<string, Credential>();
  readonly webSessions = new Map<string, WebSession>();
  readonly passwords = new Map<PersonId, string>();
  readonly links = new Map<string, SignInLink>();
  readonly settings = new Map<string, string>();

  async addMember(member: Member) {
    if (this.members.has(member.id)) {
      return false;
    }
    this.members.set(member.id, member);
    return true;
  }
  async putCard(card: { id: PersonId; displayName: string; createdAt: Date }) {
    const existing = this.members.get(card.id);
    if (!existing) {
      this.members.set(card.id, { ...card, admin: false, elsewhere: true });
    } else if (existing.elsewhere) {
      this.members.set(card.id, { ...existing, displayName: card.displayName });
    }
  }
  async getMember(id: PersonId) {
    return this.members.get(id);
  }
  async listMembers() {
    return [...this.members.values()];
  }
  async setAdmin(id: PersonId, admin: boolean) {
    const member = this.members.get(id);
    if (member) {
      this.members.set(id, { ...member, admin });
    }
  }
  async setDisplayName(id: PersonId, displayName: string) {
    const member = this.members.get(id);
    if (member) {
      this.members.set(id, { ...member, displayName });
    }
  }
  async changeIdBeforeJoining(from: PersonId, to: PersonId) {
    const member = this.members.get(from);
    if (!member) return 'missing' as const;
    if (this.passwords.has(from)) return 'joined' as const;
    if (from === to) return 'changed' as const;
    if (this.members.has(to)) return 'taken' as const;
    const move = (id: PersonId) => (id === from ? to : id);
    this.members.delete(from);
    this.members.set(to, { ...member, id: to });
    if (this.guidesHidden.delete(from)) this.guidesHidden.add(to);
    const closed = this.closed.get(from);
    if (closed !== undefined) {
      this.closed.delete(from);
      this.closed.set(to, closed);
    }
    const readers = this.readers.get(from);
    if (readers) {
      this.readers.delete(from);
      this.readers.set(to, readers);
    }
    for (const [key, owner] of this.tokens) this.tokens.set(key, move(owner));
    for (const [key, memory] of this.memories) {
      this.memories.set(key, { ...memory, owner: move(memory.owner) });
    }
    for (const [key, access] of [...this.access]) {
      this.access.delete(key);
      const moved = { ...access, owner: move(access.owner), viewer: move(access.viewer) };
      this.access.set(`${moved.owner}|${moved.viewer}`, moved);
    }
    for (const [key, block] of [...this.blocks]) {
      this.blocks.delete(key);
      const moved = { ...block, blocker: move(block.blocker), blocked: move(block.blocked) };
      this.blocks.set(`${moved.blocker}|${moved.blocked}`, moved);
    }
    for (const [key, held] of [...this.withheld]) {
      this.withheld.delete(key);
      const moved = { ...held, owner: move(held.owner), person: move(held.person) };
      this.withheld.set(`${moved.owner}|${moved.person}`, moved);
    }
    for (const answer of this.answers) answer.subject = move(answer.subject);
    for (const [index, event] of this.accountEvents.entries()) {
      this.accountEvents[index] = { ...event, member: move(event.member) };
    }
    for (const [key, connection] of this.connections) {
      this.connections.set(key, { ...connection, member: move(connection.member) });
    }
    for (const [key, session] of this.webSessions) {
      this.webSessions.set(key, { ...session, member: move(session.member) });
    }
    for (const [key, link] of this.links)
      this.links.set(key, { ...link, member: move(link.member) });
    return 'changed' as const;
  }
  async hideGuide(id: PersonId) {
    if (this.members.has(id)) this.guidesHidden.add(id);
  }
  async guideHidden(id: PersonId) {
    return this.guidesHidden.has(id);
  }
  async closeAnnouncement(id: PersonId, announcement: string) {
    if (this.members.has(id)) this.closed.set(id, announcement);
  }
  async closedAnnouncement(id: PersonId) {
    return this.closed.get(id);
  }
  async putPhoto(id: PersonId, photo: Photo | undefined) {
    if (!this.members.has(id)) return;
    if (photo) this.photos.set(id, photo);
    else this.photos.delete(id);
  }
  async getPhoto(id: PersonId) {
    return this.photos.get(id);
  }
  async photoVersions() {
    return new Map([...this.photos].map(([id, photo]) => [id, photo.version]));
  }
  async getReaders(id: PersonId) {
    return this.readers.get(id) ?? 'everyone';
  }
  async setReaders(id: PersonId, readers: Readers) {
    if (this.members.has(id)) this.readers.set(id, readers);
  }
  async removeMember(id: PersonId) {
    if (!this.members.delete(id)) {
      return false;
    }
    this.guidesHidden.delete(id);
    this.readers.delete(id);
    this.closed.delete(id);
    this.photos.delete(id);
    const mine = (owner: PersonId) => owner === id;
    for (const [key, owner] of this.tokens) if (mine(owner)) this.tokens.delete(key);
    this.vaults.delete(id);
    for (const [key, memory] of this.memories) if (mine(memory.owner)) this.memories.delete(key);
    for (const [key, access] of this.access) {
      if (mine(access.owner) || mine(access.viewer)) this.access.delete(key);
    }
    for (const [key, block] of this.blocks) {
      if (mine(block.blocker) || mine(block.blocked)) this.blocks.delete(key);
    }
    for (const [key, held] of this.withheld) {
      if (mine(held.owner) || mine(held.person)) this.withheld.delete(key);
    }
    this.answers.splice(
      0,
      this.answers.length,
      ...this.answers.filter((answer) => !mine(answer.subject)),
    );
    this.accountEvents.splice(
      0,
      this.accountEvents.length,
      ...this.accountEvents.filter((event) => !mine(event.member)),
    );
    await this.deleteConnectionsOf(id);
    await this.deleteWebSessionsOf(id);
    this.passwords.delete(id);
    for (const [key, link] of this.links) if (mine(link.member)) this.links.delete(key);
    return true;
  }
  async listMemberAccounts(now: Date) {
    return [...this.members.values()].map((member): MemberAccount => {
      const link = [...this.links.values()].find(
        (candidate) =>
          candidate.member === member.id && !candidate.usedAt && candidate.expiresAt > now,
      );
      return { member, hasPassword: this.passwords.has(member.id), linkExpiresAt: link?.expiresAt };
    });
  }

  async getPasswordHash(member: PersonId) {
    return this.passwords.get(member);
  }
  async setPasswordHash(member: PersonId, hash: string, vault?: VaultRecord) {
    this.passwords.set(member, hash);
    if (vault) {
      this.vaults.set(vault.member, vault);
    }
  }

  async replaceSignInLink(link: SignInLink) {
    for (const [key, other] of this.links) if (other.member === link.member) this.links.delete(key);
    this.links.set(link.hash, link);
  }
  async findSignInLink(hash: string) {
    return this.links.get(hash);
  }
  async takeSignInLink(hash: string, at: Date) {
    const link = this.links.get(hash);
    if (!link) {
      return undefined;
    }
    this.links.set(hash, { ...link, usedAt: link.usedAt ?? at });
    return { link, alreadyUsed: link.usedAt !== undefined };
  }

  async getSettings() {
    return Object.fromEntries(this.settings);
  }
  async putSettings(values: Readonly<Record<string, string | null>>) {
    for (const [name, value] of Object.entries(values)) {
      if (value === null) this.settings.delete(name);
      else this.settings.set(name, value);
    }
  }

  async addToken(token: {
    hash: string;
    member: PersonId;
    label?: string | undefined;
    vault?: string | undefined;
  }) {
    this.tokens.set(token.hash, token.member);
    if (token.label) this.tokenLabels.set(token.hash, token.label);
    if (token.vault) this.tokenVaults.set(token.hash, token.vault);
  }
  async findToken(hash: string) {
    const member = this.tokens.get(hash);
    return (
      member && { member, label: this.tokenLabels.get(hash), vault: this.tokenVaults.get(hash) }
    );
  }
  async getVault(member: PersonId) {
    return this.vaults.get(member);
  }
  async putVault(record: VaultRecord) {
    this.vaults.set(record.member, record);
  }
  async forgetVaultCopies(member: PersonId) {
    for (const [hash, owner] of this.tokens) if (owner === member) this.tokenVaults.delete(hash);
    for (const [hash, session] of this.webSessions) {
      if (session.member === member) this.webSessions.set(hash, { ...session, vault: undefined });
    }
  }
  async countTokens(member: PersonId) {
    return [...this.tokens.values()].filter((owner) => owner === member).length;
  }
  async revokeTokens(member: PersonId) {
    let count = 0;
    for (const [hash, owner] of this.tokens) {
      if (owner === member) {
        this.tokens.delete(hash);
        count += 1;
      }
    }
    return count;
  }

  async addMemories(memories: readonly Memory[]) {
    for (const memory of memories) {
      this.memories.set(memory.id, memory);
    }
  }
  async getMemory(id: string) {
    return this.memories.get(id);
  }
  async listMemories(
    owner: PersonId,
    filter: { placement?: Memory['placement']; replaced?: 'include' | 'only' | undefined } = {},
  ) {
    return [...this.memories.values()]
      .filter((memory) => memory.owner === owner)
      .filter((memory) => !filter.placement || memory.placement === filter.placement)
      .filter((memory) =>
        filter.replaced === 'include'
          ? true
          : filter.replaced === 'only'
            ? memory.replaced !== undefined
            : memory.replaced === undefined,
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  async setAudience(id: string, audience: readonly string[] | undefined) {
    const memory = this.memories.get(id);
    if (memory) {
      const { audience: _, ...rest } = memory;
      this.memories.set(id, audience ? { ...rest, audience } : rest);
    }
  }
  async setReplaced(id: string, replaced: { by: string; at: Date } | undefined) {
    const memory = this.memories.get(id);
    if (memory) {
      const { replaced: _, ...rest } = memory;
      this.memories.set(id, replaced ? { ...rest, replaced } : rest);
    }
  }
  async setPlacement(
    id: string,
    change: Pick<Memory, 'placement' | 'placedBy' | 'updatedAt'> & {
      text?: string | undefined;
      reasons?: Memory['reasons'] | undefined;
    },
  ) {
    const memory = this.memories.get(id);
    if (memory) {
      this.memories.set(id, {
        ...memory,
        placement: change.placement,
        placedBy: change.placedBy,
        updatedAt: change.updatedAt,
        ...(change.text === undefined ? {} : { text: change.text }),
        ...(change.reasons === undefined ? {} : { reasons: change.reasons }),
      });
    }
  }
  async deleteMemory(id: string) {
    return this.memories.delete(id);
  }

  async getAccess(owner: PersonId, viewer: PersonId) {
    return this.access.get(`${owner}|${viewer}`);
  }
  async putAccess(access: Access) {
    this.access.set(`${access.owner}|${access.viewer}`, access);
  }
  async deleteAccess(owner: PersonId, viewer: PersonId) {
    return this.access.delete(`${owner}|${viewer}`);
  }
  async listAccess(query: { owner?: PersonId; viewer?: PersonId }) {
    return [...this.access.values()].filter(
      (access) =>
        (!query.owner || access.owner === query.owner) &&
        (!query.viewer || access.viewer === query.viewer),
    );
  }

  async block(block: Block) {
    this.blocks.set(`${block.blocker}|${block.blocked}`, block);
    this.access.delete(`${block.blocker}|${block.blocked}`);
    this.access.delete(`${block.blocked}|${block.blocker}`);
  }
  async unblock(blocker: PersonId, blocked: PersonId) {
    return this.blocks.delete(`${blocker}|${blocked}`);
  }
  async isBlockedEitherWay(a: PersonId, b: PersonId) {
    return this.blocks.has(`${a}|${b}`) || this.blocks.has(`${b}|${a}`);
  }
  async listBlocks(blocker: PersonId) {
    return [...this.blocks.values()].filter((block) => block.blocker === blocker);
  }
  async withhold(withheld: Withheld) {
    const key = `${withheld.owner}|${withheld.person}`;
    if (!this.withheld.has(key)) this.withheld.set(key, withheld);
  }
  async unwithhold(owner: PersonId, person: PersonId) {
    return this.withheld.delete(`${owner}|${person}`);
  }
  async isWithheld(owner: PersonId, person: PersonId) {
    return this.withheld.has(`${owner}|${person}`);
  }
  async listWithheld(owner: PersonId) {
    return [...this.withheld.values()]
      .filter((held) => held.owner === owner)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async addAccountEvent(event: AccountEvent) {
    this.accountEvents.push(event);
  }
  async listAccountEvents(member: PersonId, limit: number) {
    return this.accountEvents
      .filter((event) => event.member === member)
      .reverse()
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, limit);
  }

  async addAnswer(subject: PersonId, at: Date) {
    this.answers.push({ subject, at });
  }
  async countAnswers(subject: PersonId, since: Date) {
    return this.answers.filter((answer) => answer.subject === subject && answer.at >= since).length;
  }

  async addClient(client: RegisteredClient) {
    this.clients.set(client.id, client);
  }
  async getClient(id: string) {
    return this.clients.get(id);
  }

  async addConnection(connection: Connection) {
    this.connections.set(connection.id, connection);
  }
  async getConnection(id: string) {
    return this.connections.get(id);
  }
  async listConnections(member: PersonId) {
    return [...this.connections.values()]
      .filter((connection) => connection.member === member)
      .sort((a, b) => b.lastUsedAt.getTime() - a.lastUsedAt.getTime());
  }
  async touchConnection(id: string, at: Date) {
    const connection = this.connections.get(id);
    if (connection) {
      this.connections.set(id, { ...connection, lastUsedAt: at });
    }
  }
  async deleteConnection(id: string) {
    for (const [hash, credential] of this.credentials) {
      if (credential.connection === id) {
        this.credentials.delete(hash);
      }
    }
    return this.connections.delete(id);
  }
  async deleteConnectionsOf(member: PersonId) {
    let count = 0;
    for (const connection of [...this.connections.values()]) {
      if (connection.member === member && (await this.deleteConnection(connection.id))) {
        count += 1;
      }
    }
    return count;
  }

  async addCredentials(credentials: readonly Credential[]) {
    for (const credential of credentials) {
      this.credentials.set(credential.hash, credential);
    }
  }
  async findCredential(hash: string, kind: Credential['kind']) {
    const credential = this.credentials.get(hash);
    return credential?.kind === kind ? credential : undefined;
  }
  async takeCredential(hash: string, kind: Credential['kind'], at: Date) {
    const credential = await this.findCredential(hash, kind);
    if (!credential) {
      return undefined;
    }
    this.credentials.set(hash, { ...credential, usedAt: credential.usedAt ?? at });
    return { credential, alreadyUsed: credential.usedAt !== undefined };
  }
  async deleteExpiredCredentials(before: Date) {
    for (const [hash, credential] of this.credentials) {
      if (credential.expiresAt < before) {
        this.credentials.delete(hash);
      }
    }
  }

  async addWebSession(session: WebSession) {
    this.webSessions.set(session.hash, session);
  }
  async findWebSession(hash: string) {
    return this.webSessions.get(hash);
  }
  async setWebSessionVault(hash: string, vault: string | undefined) {
    const session = this.webSessions.get(hash);
    if (session) {
      this.webSessions.set(hash, { ...session, vault });
    }
  }
  async touchWebSession(hash: string, lastUsedAt: Date, expiresAt: Date) {
    const session = this.webSessions.get(hash);
    if (session) {
      this.webSessions.set(hash, { ...session, lastUsedAt, expiresAt });
    }
  }
  async deleteWebSession(hash: string) {
    return this.webSessions.delete(hash);
  }
  async deleteWebSessionsOf(member: PersonId) {
    let count = 0;
    for (const [hash, session] of this.webSessions) {
      if (session.member === member) {
        this.webSessions.delete(hash);
        count += 1;
      }
    }
    return count;
  }
  async deleteExpiredWebSessions(before: Date) {
    for (const [hash, session] of this.webSessions) {
      if (session.expiresAt <= before) {
        this.webSessions.delete(hash);
      }
    }
  }
}
