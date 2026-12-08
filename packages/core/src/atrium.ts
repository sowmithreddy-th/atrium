import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Placement, PlacementReason } from '@atrium-ai/filter';
import { createAccounts } from './accounts.js';
import { createConnections } from './connections.js';
import { AtriumError } from './errors.js';
import type { Access, Block, Member, Memory, SavedVia, StoredPlacement } from './model.js';
import { type PersonId, parsePersonId } from './person-id.js';
import { ANSWER_LENGTH, answerText, decisionQuestion, splitAnswer } from './questions.js';
import { rankByQuestion } from './rank.js';
import { createSessions } from './sessions.js';
import type { AtriumStore } from './store.js';

/** Anything that places statements, such as a filter from `@atrium-ai/filter`. */
export interface Placer {
  placeMany(
    statements: readonly string[],
  ): Promise<ReadonlyArray<{ placement: Placement; reasons: readonly PlacementReason[] }>>;
}

export interface AtriumOptions {
  readonly store: AtriumStore;
  readonly placer: Placer;
  /** This server's host name, the part after the @ in every member's address. */
  readonly serverName: string;
  /** Defaults to the system clock. */
  readonly now?: () => Date;
}

export type RememberResult =
  | { readonly status: 'stored'; readonly memory: Memory }
  | { readonly status: 'refused'; readonly reasons: readonly PlacementReason[] };

export interface AccessOverview {
  /** People who may read my shared memories. */
  readonly viewers: readonly Access[];
  /** People asking to read my shared memories. */
  readonly requests: readonly Access[];
  /** People whose shared memories I may read. */
  readonly reading: readonly Access[];
  /** My requests still waiting for an answer. */
  readonly pending: readonly Access[];
}

export const LIMITS = {
  statementsPerCall: 50,
  statementLength: 1_000,
  answerSize: 25,
  auditPage: 100,
  labelLength: 60,
} as const;

const TOKEN_PREFIX = 'atr_';

/**
 * Creates the Atrium service: memories, approvals, blocking, asking and the audit log. Every
 * method takes the acting member first; the caller is responsible for authenticating them.
 */
export function createAtrium(options: AtriumOptions) {
  const { store, placer } = options;
  const now = options.now ?? (() => new Date());
  const serverName = parsePersonId(`x@${options.serverName}`).server;

  async function requireMember(id: PersonId): Promise<Member> {
    const member = await store.getMember(id);
    if (!member) {
      throw new AtriumError('not_found', 'No such member.');
    }
    return member;
  }

  async function ownMemory(actor: PersonId, id: string): Promise<Memory> {
    const memory = await store.getMemory(id);
    if (!memory || memory.owner !== actor) {
      throw new AtriumError('not_found', 'No such memory.');
    }
    return memory;
  }

  /** Places checked statements about the actor. Nothing is kept here; the caller stores them. */
  async function place(
    actor: PersonId,
    texts: readonly string[],
    savedVia: SavedVia | undefined,
  ): Promise<RememberResult[]> {
    const decisions = await placer.placeMany(texts);
    const at = now();
    return texts.map((text, index) => {
      const decision = decisions[index];
      if (!decision || decision.placement === 'never_store') {
        return { status: 'refused', reasons: decision?.reasons ?? [] };
      }
      return {
        status: 'stored',
        memory: {
          id: randomUUID(),
          owner: actor,
          text,
          placement: decision.placement,
          placedBy: 'filter',
          reasons: decision.reasons,
          ...(savedVia ? { savedVia } : {}),
          createdAt: at,
          updatedAt: at,
        },
      };
    });
  }

  /** Someone other than the actor who may be reached: a member, with no block either way. */
  async function reachable(actor: PersonId, other: string): Promise<PersonId> {
    const id = toPersonId(other);
    if (id === actor) {
      throw new AtriumError('invalid', 'That is you.');
    }
    if (!(await store.getMember(id)) || (await store.isBlockedEitherWay(actor, id))) {
      throw new AtriumError('not_available', 'That person cannot be reached.');
    }
    return id;
  }

  async function authenticateKey(
    token: string,
  ): Promise<{ member: PersonId; label?: string | undefined } | undefined> {
    if (!token.startsWith(TOKEN_PREFIX)) {
      return undefined;
    }
    return store.findToken(hashToken(token));
  }

  async function authenticate(token: string): Promise<PersonId | undefined> {
    return (await authenticateKey(token))?.member;
  }

  function toPersonId(input: string): PersonId {
    try {
      return parsePersonId(input.includes('@') ? input : `${input}@${serverName}`).id;
    } catch {
      throw new AtriumError('invalid', `Not a valid person: "${input}".`);
    }
  }

  async function keepAnAdmin() {
    const admins = (await store.listMembers()).filter((member) => member.admin);
    if (admins.length <= 1) {
      throw new AtriumError('forbidden', 'Someone must stay an administrator.');
    }
  }

  const accounts = createAccounts({
    store,
    now,
    authenticateMember: authenticate,
    toPersonId,
  });

  return {
    serverName,

    /** Adds a member. Only the server's administrator should be able to call this. */
    async addMember(input: {
      handle: string;
      displayName: string;
      admin?: boolean | undefined;
    }): Promise<Member> {
      const id = toPersonId(input.handle);
      if (parsePersonId(id).server !== serverName) {
        throw new AtriumError('invalid', 'Members must belong to this server.');
      }
      const displayName = input.displayName.trim();
      if (!displayName || displayName.length > 100) {
        throw new AtriumError('invalid', 'A display name of 1 to 100 characters is required.');
      }
      const member: Member = { id, displayName, admin: input.admin === true, createdAt: now() };
      if (!(await store.addMember(member))) {
        throw new AtriumError('invalid', `${id} is already a member.`);
      }
      return member;
    },

    listMembers: () => store.listMembers(),

    /** Every member, with whether they can sign in yet. For the administrator's page. */
    listAccounts: () => store.listMemberAccounts(now()),

    getMember: requireMember,

    /** Hides the getting-started steps on the member's page, for good. */
    async hideGuide(member: PersonId): Promise<void> {
      await requireMember(member);
      await store.hideGuide(member, now());
    },

    /** Whether the member hid the getting-started steps on their page. */
    guideHidden: (member: PersonId): Promise<boolean> => store.guideHidden(member),

    /** Turns a username, or a full address, into a member id on this server. */
    personId: toPersonId,

    /** Makes a member an administrator, or no longer one. Someone must stay one. */
    async setAdmin(member: PersonId, admin: boolean): Promise<Member> {
      const current = await requireMember(member);
      if (current.admin && !admin) {
        await keepAnAdmin();
      }
      await store.setAdmin(member, admin);
      return { ...current, admin };
    },

    /**
     * Removes a member and everything that is theirs. Entries in other people's audit logs that
     * record what they read are kept. The last administrator cannot be removed.
     */
    async removeMember(member: PersonId): Promise<void> {
      const current = await requireMember(member);
      if (current.admin) {
        await keepAnAdmin();
      }
      await store.removeMember(member);
    },

    /**
     * Creates a new access token for a member. The token is returned once and stored hashed.
     * `label` names the program it is for, such as "Claude Code", so what that program saves
     * can be shown as saved by it.
     */
    async issueToken(
      member: PersonId,
      options: { label?: string | undefined } = {},
    ): Promise<string> {
      await requireMember(member);
      const label = options.label?.trim() || undefined;
      if (label && label.length > LIMITS.labelLength) {
        throw new AtriumError(
          'invalid',
          `A key's label is at most ${LIMITS.labelLength} characters.`,
        );
      }
      const token = TOKEN_PREFIX + randomBytes(32).toString('base64url');
      await store.addToken({ hash: hashToken(token), member, createdAt: now(), label });
      return token;
    },

    /** The member an access token belongs to, and the label of the program it was made for. */
    authenticateKey,

    /**
     * Signs a member out everywhere: deletes their access tokens, disconnects their assistants and
     * ends their web sessions. Returns how many of those were removed.
     */
    async revokeTokens(member: PersonId): Promise<number> {
      return (
        (await store.revokeTokens(member)) +
        (await store.deleteConnectionsOf(member)) +
        (await store.deleteWebSessionsOf(member))
      );
    },

    /** How many access keys a member has. */
    countKeys: (member: PersonId) => store.countTokens(member),

    /**
     * Deletes a member's access keys only. Their web sessions and connected assistants, which
     * signed in separately, keep working.
     */
    revokeKeys: (member: PersonId) => store.revokeTokens(member),

    /** Signs a member out of the web page in every browser. Returns how many sessions ended. */
    revokeWebSessions: (member: PersonId) => store.deleteWebSessionsOf(member),

    /** The member a token belongs to, or undefined. */
    authenticate,

    /** Passwords and sign-in links; see `accounts.ts`. */
    accounts,

    /** AI assistants connected through OAuth; see `connections.ts`. */
    connections: createConnections({ store, now, signIn: accounts.signIn }),

    /** Members signed in to the web page; see `sessions.ts`. */
    sessions: createSessions({ store, now, authenticateMember: authenticate }),

    /**
     * Places and keeps statements about the actor. A statement placed `never_store` is refused
     * and not kept. `savedVia` records where they came from, for the member's own view.
     */
    async remember(
      actor: PersonId,
      statements: readonly string[],
      savedVia?: SavedVia,
    ): Promise<RememberResult[]> {
      await requireMember(actor);
      if (statements.length === 0 || statements.length > LIMITS.statementsPerCall) {
        throw new AtriumError(
          'invalid',
          `Send between 1 and ${LIMITS.statementsPerCall} statements at a time.`,
        );
      }
      const texts = statements.map((statement) => statement.trim());
      if (texts.some((text) => !text || text.length > LIMITS.statementLength)) {
        throw new AtriumError(
          'invalid',
          `Each statement must be 1 to ${LIMITS.statementLength} characters.`,
        );
      }

      const results = await place(actor, texts, savedVia);
      await store.addMemories(
        results.flatMap((result) => (result.status === 'stored' ? [result.memory] : [])),
      );
      return results;
    },

    /**
     * Keeps the actor's answer to one of the "How you decide" questions, in place of any earlier
     * answer to it. The answer is placed like any memory. If the owner had made an earlier answer
     * private, the new one stays private too. A refused answer leaves the earlier one as it was.
     */
    async answerQuestion(
      actor: PersonId,
      questionId: string,
      input: { answer?: string | undefined; reason?: string | undefined },
    ): Promise<RememberResult> {
      await requireMember(actor);
      const question = decisionQuestion(questionId);
      if (!question) {
        throw new AtriumError('not_found', 'There is no such question.');
      }
      if (
        (input.answer ?? '').length > ANSWER_LENGTH.answer ||
        (input.reason ?? '').length > ANSWER_LENGTH.reason
      ) {
        throw new AtriumError(
          'invalid',
          `Keep an answer to ${ANSWER_LENGTH.answer} characters and a reason to ${ANSWER_LENGTH.reason}.`,
        );
      }
      const text = answerText(question, input);
      if (!text) {
        throw new AtriumError('invalid', 'Write an answer first.');
      }

      const earlier = (await store.listMemories(actor)).filter(
        (memory) => splitAnswer(memory.text)?.question.id === question.id,
      );
      const [result] = await place(actor, [text], { kind: 'page' });
      if (!result || result.status === 'refused') {
        return result ?? { status: 'refused', reasons: [] };
      }
      const keptPrivate = earlier.some(
        (memory) => memory.placedBy === 'owner' && memory.placement === 'private',
      );
      const memory: Memory = keptPrivate
        ? { ...result.memory, placement: 'private', placedBy: 'owner', reasons: [] }
        : result.memory;
      await store.addMemories([memory]);
      for (const old of earlier) {
        await store.deleteMemory(old.id);
      }
      return { status: 'stored', memory };
    },

    listMemories(actor: PersonId, filter: { placement?: StoredPlacement | undefined } = {}) {
      return store.listMemories(actor, filter);
    },

    /**
     * The actor's own memories, shared and private, most relevant to the question first: what
     * their own assistant reads before helping them. Never anyone else's, so nothing is audited.
     */
    async recall(
      actor: PersonId,
      input: { question: string; limit?: number | undefined },
    ): Promise<Memory[]> {
      const limit = input.limit ?? 10;
      if (!Number.isInteger(limit) || limit < 1 || limit > LIMITS.answerSize) {
        throw new AtriumError('invalid', `limit must be between 1 and ${LIMITS.answerSize}.`);
      }
      return rankByQuestion(await store.listMemories(actor), input.question).slice(0, limit);
    },

    /** The owner moves one of their memories between shared and private. */
    async setPlacement(actor: PersonId, id: string, placement: StoredPlacement): Promise<Memory> {
      if (placement !== 'shared' && placement !== 'private') {
        throw new AtriumError('invalid', 'A memory can be moved to shared or private.');
      }
      const memory = await ownMemory(actor, id);
      const updatedAt = now();
      await store.setPlacement(id, { placement, placedBy: 'owner', updatedAt });
      return { ...memory, placement, placedBy: 'owner', updatedAt };
    },

    /** Deletes one of the actor's memories for good. */
    async forget(actor: PersonId, id: string): Promise<void> {
      await ownMemory(actor, id);
      await store.deleteMemory(id);
    },

    /** Asks another member for permission to read their shared memories. */
    async requestAccess(actor: PersonId, owner: string): Promise<Access> {
      const ownerId = await reachable(actor, owner);
      const existing = await store.getAccess(ownerId, actor);
      if (existing) {
        return existing;
      }
      const at = now();
      const access: Access = {
        owner: ownerId,
        viewer: actor,
        state: 'requested',
        createdAt: at,
        updatedAt: at,
      };
      await store.putAccess(access);
      return access;
    },

    /** Withdraws the actor's request, or stops reading someone they had access to. */
    async leave(actor: PersonId, owner: string): Promise<void> {
      await store.deleteAccess(toPersonId(owner), actor);
    },

    /** Lets a member read the actor's shared memories, whether or not they asked. */
    async approve(actor: PersonId, viewer: string): Promise<Access> {
      const viewerId = await reachable(actor, viewer);
      const existing = await store.getAccess(actor, viewerId);
      const at = now();
      const access: Access = {
        owner: actor,
        viewer: viewerId,
        state: 'approved',
        createdAt: existing?.createdAt ?? at,
        updatedAt: at,
      };
      await store.putAccess(access);
      return access;
    },

    /** Declines a request, or stops someone reading the actor's shared memories. */
    async remove(actor: PersonId, viewer: string): Promise<void> {
      await store.deleteAccess(actor, toPersonId(viewer));
    },

    async accessOverview(actor: PersonId): Promise<AccessOverview> {
      const [mine, theirs] = await Promise.all([
        store.listAccess({ owner: actor }),
        store.listAccess({ viewer: actor }),
      ]);
      return {
        viewers: mine.filter((access) => access.state === 'approved'),
        requests: mine.filter((access) => access.state === 'requested'),
        reading: theirs.filter((access) => access.state === 'approved'),
        pending: theirs.filter((access) => access.state === 'requested'),
      };
    },

    /** Blocks a member: all access between the two ends, and neither can reach the other. */
    async block(actor: PersonId, other: string): Promise<Block> {
      const blocked = toPersonId(other);
      if (blocked === actor) {
        throw new AtriumError('invalid', 'That is you.');
      }
      if (!(await store.getMember(blocked))) {
        throw new AtriumError('not_found', 'No such member.');
      }
      const block: Block = { blocker: actor, blocked, createdAt: now() };
      await store.block(block);
      return block;
    },

    async unblock(actor: PersonId, other: string): Promise<void> {
      await store.unblock(actor, toPersonId(other));
    },

    listBlocks: (actor: PersonId) => store.listBlocks(actor),

    /**
     * Returns another member's shared memories, most relevant to the question first, if they
     * approved the actor. Every answer is recorded in their audit log. Any reason the person
     * cannot be asked gives the same `not_available` error.
     */
    async ask(
      actor: PersonId,
      input: { about: string; question?: string | undefined; limit?: number | undefined },
    ): Promise<{ about: Member; memories: Memory[] }> {
      const limit = input.limit ?? 10;
      if (!Number.isInteger(limit) || limit < 1 || limit > LIMITS.answerSize) {
        throw new AtriumError('invalid', `limit must be between 1 and ${LIMITS.answerSize}.`);
      }
      const subject = await reachable(actor, input.about);
      const access = await store.getAccess(subject, actor);
      if (access?.state !== 'approved') {
        throw new AtriumError('not_available', 'That person cannot be reached.');
      }

      const shared = await store.listMemories(subject, { placement: 'shared' });
      const memories = rankByQuestion(shared, input.question ?? '').slice(0, limit);
      if (memories.length > 0) {
        await store.addAuditEntry({
          id: randomUUID(),
          subject,
          reader: actor,
          memoryIds: memories.map((memory) => memory.id),
          at: now(),
        });
      }
      return { about: await requireMember(subject), memories };
    },

    /** Who read the actor's shared memories, newest first. */
    async auditLog(
      actor: PersonId,
      page: { limit?: number | undefined; before?: Date | undefined } = {},
    ) {
      const limit = page.limit ?? 50;
      if (!Number.isInteger(limit) || limit < 1 || limit > LIMITS.auditPage) {
        throw new AtriumError('invalid', `limit must be between 1 and ${LIMITS.auditPage}.`);
      }
      return store.listAuditEntries(
        actor,
        page.before ? { limit, before: page.before } : { limit },
      );
    },
  };
}

export type Atrium = ReturnType<typeof createAtrium>;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
