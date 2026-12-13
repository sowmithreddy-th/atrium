import { createHash, randomUUID } from 'node:crypto';
import type { Placement, PlacementReason, Relation } from '@atrium-ai/filter';
import { createAccounts } from './accounts.js';
import { type ClientBook, createConnections } from './connections.js';
import { AtriumError } from './errors.js';
import {
  type Access,
  type Block,
  type Member,
  type Memory,
  READERS,
  type Readers,
  type SavedVia,
  type StoredPlacement,
  type Withheld,
} from './model.js';
import {
  HANDLE_RULES,
  handleProblem,
  isStandIn,
  newStandInHandle,
  type PersonId,
  parsePersonId,
  STAND_IN_NAME,
} from './person-id.js';
import { cleanPhoto, type Photo } from './photo.js';
import { type ImportedMemory, readMemoriesFile } from './portable.js';
import { ANSWER_LENGTH, answerText, findQuestion, splitAnswer } from './questions.js';
import { rankByQuestion } from './rank.js';
import { routedSecret } from './secrets.js';
import { createSessions } from './sessions.js';
import type { AtriumStore } from './store.js';
import type { OpenKey } from './vault.js';
import { createVaults } from './vaults.js';

const SEPARATE: Relation = { relation: 'separate' };

/** Anything that places statements, such as a filter from `@atrium-ai/filter`. */
export interface Placer {
  placeMany(
    statements: readonly string[],
  ): Promise<ReadonlyArray<{ placement: Placement; reasons: readonly PlacementReason[] }>>;
  /**
   * How each new statement relates to earlier ones, so a changed fact replaces the old one.
   * Without it, every new fact is kept beside the earlier ones.
   */
  relateMany?(statements: readonly string[], earlier: readonly string[]): Promise<Relation[]>;
  /**
   * Which of a person's shared facts bear on a question asked about them: their indexes, most
   * useful first, at most `max`; `undefined` when it could not check. Without it, an answer is
   * the facts that share the most words with the question.
   */
  selectRelevant?(
    question: string,
    facts: readonly string[],
    max: number,
  ): Promise<readonly number[] | undefined>;
}

/**
 * The people beyond this store, on a service that keeps each person's account and memories in their
 * own place and lets them share through groups. The service answers every question live, so a
 * card kept here never decides who may read whom. Without it, everyone is a member of this store.
 */
export interface Network {
  /** Everyone the actor shares a group with now, as cards kept here (`Member.elsewhere`). */
  people(actor: PersonId): Promise<Member[]>;
  /**
   * The groups through which `reader` may see `subject`'s shared memories now: groups both are in
   * and `subject` shares with. Empty when there are none, or when it could not be checked.
   */
  sharedGroups(reader: PersonId, subject: PersonId): Promise<readonly string[]>;
  /** For someone kept elsewhere: whether the actor may read them, asked of their own place. */
  mayRead(actor: PersonId, subject: PersonId): Promise<boolean>;
  /** Asks someone kept elsewhere, in their own place; undefined when they cannot be asked. */
  ask(
    actor: PersonId,
    subject: PersonId,
    input: { question: string; limit: number },
  ): Promise<{ about: Member; memories: Memory[]; unchecked?: true } | undefined>;
}

/** A group's name, as an audience names it. */
const GROUP_NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export interface AtriumOptions {
  readonly store: AtriumStore;
  readonly placer: Placer;
  /** This server's host name, the part after the @ in every member's address. */
  readonly serverName: string;
  /** Defaults to the system clock. */
  readonly now?: () => Date;
  /** Named in every secret this store gives out, so a service can route it (see `routedSecret`). */
  readonly route?: string | undefined;
  /** The people beyond this store, on a service that keeps each person apart. */
  readonly network?: Network | undefined;
  /** Where registered clients are kept, when a service shares one place for every store. */
  readonly clients?: ClientBook | undefined;
}

export type RememberResult =
  /** Kept. `replaces` is an earlier memory this one changed, now marked replaced. */
  | { readonly status: 'stored'; readonly memory: Memory; readonly replaces?: Memory | undefined }
  /** Already kept (same words, whatever the capitals, spacing or final full stop): not added again. */
  | { readonly status: 'already'; readonly memory: Memory }
  | { readonly status: 'refused'; readonly reasons: readonly PlacementReason[] };

/** What an import did with each memory in the file. */
export interface ImportSummary {
  readonly shared: number;
  readonly private: number;
  /** Placed never-store by the filter, or too long to keep. */
  readonly refused: number;
  /** Already kept, word for word, so not added twice. */
  readonly alreadyThere: number;
}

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
  labelLength: 60,
  /** People asked about in one question: a dinner or a trip for a group. */
  peoplePerAsk: 6,
} as const;

/** Facts an answer about one person carries unless asked for another number. */
export const ANSWER_FACTS = 5;

/**
 * Facts read by the model that chooses an answer's facts: those sharing the most words with the
 * question, then the newest. Chosen to keep the request small; most people share fewer.
 */
export const JUDGED_FACTS = 100;

/** One person in an answer about several. */
export type AskAnswer =
  | {
      readonly person: string;
      readonly status: 'answered';
      readonly about: Member;
      readonly memories: Memory[];
    }
  /** Reachable, but which of their facts bear on the question could not be checked just now. */
  | { readonly person: string; readonly status: 'unchecked'; readonly about: Member }
  /** Not a member, not readable by the actor, or the actor: never which. */
  | { readonly person: string; readonly status: 'not_available' };

const TOKEN_PREFIX = 'atr_';

/**
 * Creates the Atrium service: memories, approvals, blocking and asking. Every
 * method takes the acting member first; the caller is responsible for authenticating them.
 */
export function createAtrium(options: AtriumOptions) {
  const { store, placer, route } = options;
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

  /** Everyone but `actor` who might read them or be asked: members here, or the network's people. */
  async function others(actor: PersonId): Promise<Member[]> {
    const people = options.network
      ? await options.network.people(actor)
      : await store.listMembers();
    return people.filter((member) => member.id !== actor && !isStandIn(member.id));
  }

  /** The members who may read `subject`'s shared memories. */
  async function readersOfMember(subject: PersonId): Promise<Member[]> {
    const people = await others(subject);
    const allowed = await Promise.all(people.map((member) => mayRead(member.id, subject)));
    return people.filter((_, index) => allowed[index]);
  }

  /** Whether `reader` may read `subject`'s shared memories. */
  async function mayRead(reader: PersonId, subject: PersonId): Promise<boolean> {
    const network = options.network;
    if (network && reader !== subject && (await store.getMember(subject))?.elsewhere) {
      return !(await store.isBlockedEitherWay(reader, subject)) && network.mayRead(reader, subject);
    }
    if (!(await mayReadHere(reader, subject))) {
      return false;
    }
    return !network || (await network.sharedGroups(reader, subject)).length > 0;
  }

  /** Blocks, and who `subject` lets read them: the checks this store decides alone. */
  async function mayReadHere(reader: PersonId, subject: PersonId): Promise<boolean> {
    if (reader === subject || (await store.isBlockedEitherWay(reader, subject))) {
      return false;
    }
    // Someone the subject stopped sharing with reads nothing of theirs, through any group: this
    // check runs in the subject's own place, which every read of them passes through.
    if (await store.isWithheld(subject, reader)) {
      return false;
    }
    if ((await store.getReaders(subject)) === 'everyone') {
      return true;
    }
    return (await store.getAccess(subject, reader))?.state === 'approved';
  }

  /** Someone other than the actor who may be reached: a member, with no block either way. */
  async function reachable(actor: PersonId, other: string): Promise<PersonId> {
    const id = toPersonId(other);
    if (id === actor) {
      throw new AtriumError('invalid', 'That is you.');
    }
    // Someone in the actor's groups who has no card here yet gets one from the network's people.
    if (options.network && !(await store.getMember(id))) {
      await options.network.people(actor);
    }
    if (!(await store.getMember(id)) || (await store.isBlockedEitherWay(actor, id))) {
      throw new AtriumError('not_available', 'That person cannot be reached.');
    }
    return id;
  }

  /** Refused where people share through groups: approvals belong to a single Atrium. */
  function noApprovalsOnNetwork() {
    if (options.network) {
      throw new AtriumError(
        'invalid',
        'Here, the groups you are in decide who sees what you share.',
      );
    }
  }

  /** Whether a memory may be seen through these groups (`undefined`: no groups here). */
  function seenThrough(memory: Memory, groups: readonly string[] | undefined): boolean {
    return (
      groups === undefined ||
      memory.audience === undefined ||
      memory.audience.some((group) => groups.includes(group))
    );
  }

  /** A memory as it leaves for someone else: which groups it is for stays with its owner. */
  function forReader(memory: Memory): Memory {
    const { audience: _, ...rest } = memory;
    return rest;
  }

  /** A new form of a memory keeps who the earlier one was for. */
  function keepAudience(memory: Memory, earlier: Memory | undefined): Memory {
    return earlier?.audience ? { ...memory, audience: earlier.audience } : memory;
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

  /** A name to show someone by: 1 to 100 characters once trimmed. */
  function displayNameOf(input: string): string {
    const displayName = input.trim();
    if (!displayName || [...displayName].length > 100) {
      throw new AtriumError('invalid', 'Use a name of 1 to 100 characters.');
    }
    return displayName;
  }

  /** The id a username gives on this server, with a sentence for one that will not do. */
  function ownId(handle: string): PersonId {
    try {
      const parsed = parsePersonId(handle.includes('@') ? handle : `${handle}@${serverName}`);
      if (parsed.server === serverName) {
        return parsed.id;
      }
    } catch {
      // Said below.
    }
    throw new AtriumError('invalid', HANDLE_RULES);
  }

  async function keepAnAdmin() {
    const admins = (await store.listMembers()).filter((member) => member.admin);
    if (admins.length <= 1) {
      throw new AtriumError('forbidden', 'Someone must stay an administrator.');
    }
  }

  const vaults = createVaults({ store, now });

  const accounts = createAccounts({
    store,
    now,
    authenticateMember: authenticate,
    toPersonId,
    vaults,
    route: options.route,
  });

  /** A memory of the actor's that their key opens; a locked one cannot be changed. */
  async function openMemory(actor: PersonId, id: string, key?: OpenKey): Promise<Memory> {
    const [memory] = await vaults.reveal([await ownMemory(actor, id)], key);
    if (!memory) {
      throw new AtriumError('not_found', 'No such memory.');
    }
    return memory;
  }

  const service = {
    serverName,

    /** Adds a member. Only the server's administrator should be able to call this. */
    /**
     * A new invitation: a place for someone not yet known, with a stand-in name and username they
     * replace with their own when they open the link (see `isStandIn`).
     */
    async invite(): Promise<Member> {
      for (;;) {
        const member: Member = {
          id: ownId(newStandInHandle()),
          displayName: STAND_IN_NAME,
          admin: false,
          createdAt: now(),
        };
        if (await store.addMember(member)) {
          return member;
        }
      }
    },

    async addMember(input: {
      handle: string;
      displayName: string;
      admin?: boolean | undefined;
    }): Promise<Member> {
      const id = ownId(input.handle);
      const problem = handleProblem(id.slice(0, id.lastIndexOf('@')));
      if (problem) {
        throw new AtriumError('invalid', problem);
      }
      const displayName = displayNameOf(input.displayName);
      const member: Member = { id, displayName, admin: input.admin === true, createdAt: now() };
      if (!(await store.addMember(member))) {
        throw new AtriumError('invalid', `${id} is already a member.`);
      }
      return member;
    },

    /** The actor changes the name everyone on this Atrium sees them by. */
    async setDisplayName(actor: PersonId, name: string): Promise<Member> {
      const member = await requireMember(actor);
      const displayName = displayNameOf(name);
      await store.setDisplayName(actor, displayName);
      return { ...member, displayName };
    },

    /**
     * Someone opening their invitation link sets their own name and username, which the
     * administrator only suggested. The username can change only until they join (they choose a
     * password): after that, people and assistants find them by it. Returns them as they are now.
     */
    async chooseOwnName(token: string, input: { name: string; handle: string }): Promise<Member> {
      const member = await accounts.peekLink(token);
      if (!member) {
        throw new AtriumError('not_found', 'This link has expired or was already used.');
      }
      const displayName = displayNameOf(input.name);
      const id = ownId(input.handle.trim());
      if (isStandIn(id)) {
        throw new AtriumError('invalid', 'Choose your username.');
      }
      // Keeping the username they were given is allowed, even one from before this rule; never an
      // invitation's stand-in, which is not theirs.
      const problem =
        id === member.id && !isStandIn(id)
          ? undefined
          : handleProblem(id.slice(0, id.lastIndexOf('@')));
      if (problem) {
        throw new AtriumError('invalid', problem);
      }
      const moved = await store.changeIdBeforeJoining(member.id, id);
      if (moved === 'taken') {
        throw new AtriumError(
          'invalid',
          `The username ${id.slice(0, id.lastIndexOf('@'))} is taken. Choose another.`,
        );
      }
      if (moved === 'missing') {
        throw new AtriumError('not_found', 'This link has expired or was already used.');
      }
      if (moved === 'joined') {
        throw new AtriumError('forbidden', 'Your username can no longer change.');
      }
      await store.setDisplayName(id, displayName);
      return { ...member, id, displayName };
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

    /** Closes an announcement from Atrium's makers on the member's page; the next one shows again. */
    async closeAnnouncement(member: PersonId, announcement: string): Promise<void> {
      await requireMember(member);
      if (!/^[a-z0-9-]{1,64}$/.test(announcement)) {
        throw new AtriumError('invalid', 'That is not an announcement.');
      }
      await store.closeAnnouncement(member, announcement);
    },

    /** The id of the announcement the member last closed, if any. */
    closedAnnouncement: (member: PersonId): Promise<string | undefined> =>
      store.closedAnnouncement(member),

    /**
     * Sets the member's photo, shown beside their name to the people on this Atrium, or removes it
     * with undefined. Only a small JPEG is taken, and everything in it but the picture is removed
     * first: where it was taken, the camera, comments.
     */
    async setPhoto(member: PersonId, bytes: Uint8Array | undefined): Promise<void> {
      await requireMember(member);
      await store.putPhoto(member, bytes === undefined ? undefined : cleanPhoto(bytes));
    },

    /** The member's photo, if they have one. */
    photo: (member: PersonId): Promise<Photo | undefined> => store.getPhoto(member),

    /** Which members have a photo, and its version (it changes with the photo, for caching). */
    photoVersions: (): Promise<ReadonlyMap<PersonId, string>> => store.photoVersions(),

    /** Who may read the member's shared memories. */
    readers: (member: PersonId): Promise<Readers> => store.getReaders(member),

    /**
     * Chooses who may read the actor's shared memories. Approvals given before are kept. Moving from
     * everyone to only people they approve keeps the people reading them now, as Instagram keeps
     * followers when an account goes private, so nobody is cut off by surprise: all of them, or,
     * given `keep`, only those of them it names (by member id).
     */
    async setReaders(actor: PersonId, readers: string, keep?: readonly string[]): Promise<Readers> {
      if (!READERS.includes(readers as Readers)) {
        throw new AtriumError(
          'invalid',
          'Choose everyone on this Atrium, or only people you approve.',
        );
      }
      await requireMember(actor);
      if (readers === 'approved') {
        noApprovalsOnNetwork();
      }
      if (readers === 'approved' && (await store.getReaders(actor)) === 'everyone') {
        const now_ = now();
        // Approved first, then the switch, so nobody kept loses access in between.
        for (const reader of await readersOfMember(actor)) {
          // Unticked means "ask first": an approval left from an earlier switch goes too.
          if (keep && !keep.includes(reader.id)) {
            await store.deleteAccess(actor, reader.id);
            continue;
          }
          const existing = await store.getAccess(actor, reader.id);
          await store.putAccess({
            owner: actor,
            viewer: reader.id,
            state: 'approved',
            createdAt: existing?.createdAt ?? now_,
            updatedAt: now_,
          });
        }
      }
      await store.setReaders(actor, readers as Readers);
      return readers as Readers;
    },

    /** The members the actor may ask about: everyone whose shared memories they can read. */
    async peopleToAsk(actor: PersonId): Promise<Member[]> {
      const people = await others(actor);
      const allowed = await Promise.all(people.map((member) => mayRead(actor, member.id)));
      return people.filter((_, index) => allowed[index]);
    },

    /** The members who may read the actor's shared memories. */
    readersOf: (actor: PersonId): Promise<Member[]> => readersOfMember(actor),

    /** Whether `reader` may read `subject`'s shared memories now: what `Network.mayRead` asks. */
    mayRead: (reader: PersonId, subject: PersonId): Promise<boolean> => mayRead(reader, subject),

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
     * Removes a member and everything that is theirs. The last administrator cannot be removed.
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
      options: { label?: string | undefined; key?: OpenKey | undefined } = {},
    ): Promise<string> {
      await requireMember(member);
      const label = options.label?.trim() || undefined;
      if (label && label.length > LIMITS.labelLength) {
        throw new AtriumError(
          'invalid',
          `A key's label is at most ${LIMITS.labelLength} characters.`,
        );
      }
      const token = TOKEN_PREFIX + routedSecret(route);
      // Made by the member with their key open, the key keeps a copy: their private memories open
      // for it. One an administrator makes for them has none.
      const vault =
        options.key?.member === member ? await options.key.copyFor('access-key', token) : undefined;
      await store.addToken({ hash: hashToken(token), member, createdAt: now(), label, vault });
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

    /** Each member's own lock on their private memories; see `vaults.ts`. */
    vaults,

    /** AI assistants connected through OAuth; see `connections.ts`. */
    connections: createConnections({
      store,
      now,
      unlock: accounts.unlock,
      vaults,
      route: options.route,
      clients: options.clients,
    }),

    /** Members signed in to the web page; see `sessions.ts`. */
    sessions: createSessions({
      store,
      now,
      authenticateMember: authenticate,
      route: options.route,
    }),

    /**
     * Places and keeps statements about the actor. A statement placed `never_store` is refused
     * and not kept. `savedVia` records where they came from, for the member's own view.
     */
    async remember(
      actor: PersonId,
      statements: readonly string[],
      savedVia?: SavedVia,
      key?: OpenKey,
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

      // A fact already kept, or said twice in one go, is not placed or kept again.
      const current = (await vaults.reveal(await store.listMemories(actor), key)).filter(
        (memory) => !memory.locked,
      );
      const kept = new Map<string, Memory>();
      for (const memory of current) {
        kept.set(sameWords(memory.text), memory);
      }
      const fresh: string[] = [];
      const seen = new Set<string>();
      for (const text of texts) {
        const words = sameWords(text);
        if (!kept.has(words) && !seen.has(words)) {
          seen.add(words);
          fresh.push(text);
        }
      }

      // How each new fact relates to the ones kept before: the same in other words (not kept
      // again), an update (it replaces the earlier one), or separate. One request for the batch.
      const earlier = earlierToCompare(fresh, current);
      const relations: Relation[] =
        placer.relateMany && earlier.length > 0 && fresh.length > 0
          ? await placer
              .relateMany(
                fresh,
                earlier.map((memory) => memory.text),
              )
              .catch(() => fresh.map(() => SEPARATE))
          : fresh.map(() => SEPARATE);
      const sameAs = new Map<string, Memory>();
      const updates = new Map<string, Memory>();
      fresh.forEach((text, index) => {
        const relation = relations[index] ?? SEPARATE;
        const target = relation.relation === 'separate' ? undefined : earlier[relation.earlier];
        if (target && relation.relation === 'same') {
          sameAs.set(sameWords(text), target);
        } else if (target && relation.relation === 'updates') {
          updates.set(sameWords(text), target);
        }
      });
      // An earlier fact is replaced by one new fact at most.
      const claimed = new Set<string>();
      for (const [words, target] of updates) {
        if (claimed.has(target.id)) {
          updates.delete(words);
        } else {
          claimed.add(target.id);
        }
      }

      const toPlace = fresh.filter((text) => !sameAs.has(sameWords(text)));
      const placed = (toPlace.length > 0 ? await place(actor, toPlace, savedVia) : []).map(
        (result, index): RememberResult => {
          const replaces = updates.get(sameWords(toPlace[index] ?? ''));
          if (result.status !== 'stored' || !replaces) {
            return result;
          }
          // A fact its owner chose to keep private stays private in its new form.
          const memory: Memory = keepAudience(
            replaces.placedBy === 'owner' && replaces.placement === 'private'
              ? { ...result.memory, placement: 'private', placedBy: 'owner', reasons: [] }
              : result.memory,
            replaces,
          );
          return { status: 'stored', memory, replaces };
        },
      );
      await store.addMemories(
        await vaults.protect(
          placed.flatMap((result) => (result.status === 'stored' ? [result.memory] : [])),
          key,
        ),
      );
      const at = now();
      for (const result of placed) {
        if (result.status === 'stored' && result.replaces) {
          await store.setReplaced(result.replaces.id, { by: result.memory.id, at });
        }
      }

      const byWords = new Map(toPlace.map((text, index) => [sameWords(text), placed[index]]));
      const firstSeen = new Set<string>();
      return texts.map((text): RememberResult => {
        const words = sameWords(text);
        const earlierCopy = kept.get(words) ?? sameAs.get(words);
        if (earlierCopy) {
          return { status: 'already', memory: earlierCopy };
        }
        const result = byWords.get(words);
        if (!result) {
          throw new Error('A statement was not placed.');
        }
        if (firstSeen.has(words)) {
          // Said twice in one go: the second is the first one, already saved.
          return result.status === 'stored' ? { status: 'already', memory: result.memory } : result;
        }
        firstSeen.add(words);
        return result;
      });
    },

    /**
     * Keeps the actor's answer to one of the questions, in place of any earlier answer to it. The
     * answer is placed like any memory, and like a saved fact it replaces another fact it changes
     * (see `remember`). If the owner had made an earlier answer or the changed fact private, the
     * new answer stays private too. A refused answer leaves the earlier one as it was.
     */
    async answerQuestion(
      actor: PersonId,
      questionId: string,
      input: { answer?: string | undefined; reason?: string | undefined },
      key?: OpenKey,
    ): Promise<RememberResult> {
      await requireMember(actor);
      const question = findQuestion(questionId);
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

      const current = await vaults.reveal(await store.listMemories(actor), key);
      const earlier = current.filter(
        (memory) => splitAnswer(memory.text)?.question.id === question.id,
      );
      const [result] = await place(actor, [text], { kind: 'page' });
      if (!result || result.status === 'refused') {
        return result ?? { status: 'refused', reasons: [] };
      }

      // An answer that changes another fact kept before ("Is vegetarian" against "Eats fish on
      // weekends") sets that fact aside, as a save does. The answer itself is always kept, since it
      // is what the page shows, so only a change is acted on; unsure or failed means keep both.
      // Facts the earlier answer replaced are weighed again: the new answer may change them too,
      // and any it does not change come back, since the answer that replaced them is gone.
      const earlierIds = new Set(earlier.map((memory) => memory.id));
      const replacedByEarlier = (
        await vaults.reveal(await store.listMemories(actor, { replaced: 'only' }), key)
      ).filter((memory) => memory.replaced !== undefined && earlierIds.has(memory.replaced.by));
      const others = [...current, ...replacedByEarlier].filter(
        (memory) => !memory.locked && splitAnswer(memory.text)?.question.id !== question.id,
      );
      const compared = earlierToCompare([text], others);
      const [relation] =
        placer.relateMany && compared.length > 0
          ? await placer
              .relateMany(
                [text],
                compared.map((memory) => memory.text),
              )
              .catch(() => [SEPARATE])
          : [SEPARATE];
      const replaces = relation?.relation === 'updates' ? compared[relation.earlier] : undefined;

      const keptPrivate = [...earlier, ...(replaces ? [replaces] : [])].some(
        (memory) => memory.placedBy === 'owner' && memory.placement === 'private',
      );
      const memory: Memory = keepAudience(
        keptPrivate
          ? { ...result.memory, placement: 'private', placedBy: 'owner', reasons: [] }
          : result.memory,
        earlier[0] ?? replaces,
      );
      await store.addMemories(await vaults.protect([memory], key));
      for (const old of earlier) {
        await store.deleteMemory(old.id);
      }
      for (const old of replacedByEarlier) {
        if (old.id !== replaces?.id) {
          await store.setReplaced(old.id, undefined);
        }
      }
      if (replaces) {
        await store.setReplaced(replaces.id, { by: memory.id, at: now() });
        return { status: 'stored', memory, replaces };
      }
      return { status: 'stored', memory };
    },

    /**
     * Adds the memories in a memories file (see `readMemoriesFile`) to the actor's own. Each one is
     * placed by the filter again, as if typed: what it places never-store is refused. A memory the
     * file has private stays private; one the member placed themselves keeps that placement; one
     * the filter shared is placed as the filter decides now. Memories already kept word for word are
     * skipped, so importing the same file twice adds nothing.
     */
    async importMemories(actor: PersonId, file: unknown, key?: OpenKey): Promise<ImportSummary> {
      await requireMember(actor);
      const incoming = readMemoriesFile(file);
      const kept = new Set(
        (await vaults.reveal(await store.listMemories(actor), key)).map((memory) => memory.text),
      );
      let alreadyThere = 0;
      let refused = 0;
      const fresh: ImportedMemory[] = [];
      for (const memory of incoming) {
        if (kept.has(memory.text)) {
          alreadyThere += 1;
        } else if (memory.text.length > LIMITS.statementLength) {
          refused += 1;
        } else {
          kept.add(memory.text);
          fresh.push(memory);
        }
      }

      const at = now();
      const counts = { shared: 0, private: 0 };
      for (let start = 0; start < fresh.length; start += LIMITS.statementsPerCall) {
        const batch = fresh.slice(start, start + LIMITS.statementsPerCall);
        const results = await place(
          actor,
          batch.map((memory) => memory.text),
          undefined,
        );
        const memories: Memory[] = [];
        results.forEach((result, index) => {
          const from = batch[index];
          if (!from || result.status === 'refused') {
            refused += 1;
            return;
          }
          const memory: Memory = {
            ...importedPlacement(from, result.memory),
            ...(from.savedVia ? { savedVia: from.savedVia } : {}),
            createdAt: from.savedAt && from.savedAt <= at ? from.savedAt : at,
            updatedAt: at,
          };
          counts[memory.placement] += 1;
          memories.push(memory);
        });
        await store.addMemories(await vaults.protect(memories, key));
      }
      return { ...counts, refused, alreadyThere };
    },

    /**
     * The actor's memories. Private ones open with their key; without it they come back marked
     * `locked`, with no text.
     */
    /** The actor's memories, newest first. Replaced ones only when `replaced` asks for them. */
    async listMemories(
      actor: PersonId,
      filter: {
        placement?: StoredPlacement | undefined;
        replaced?: 'include' | 'only' | undefined;
      } = {},
      key?: OpenKey,
    ) {
      return vaults.reveal(await store.listMemories(actor, filter), key);
    },

    /**
     * Puts a replaced memory back in use, beside the one that replaced it: the owner's way to undo
     * an update they did not mean.
     */
    async restoreMemory(actor: PersonId, id: string): Promise<void> {
      await ownMemory(actor, id);
      await store.setReplaced(id, undefined);
    },

    /**
     * The actor's own memories, shared and private, most relevant to the question first: what
     * their own assistant reads before helping them. Never anyone else's, so nothing is counted.
     */
    async recall(
      actor: PersonId,
      input: { question: string; limit?: number | undefined },
      key?: OpenKey,
    ): Promise<Memory[]> {
      const limit = input.limit ?? 10;
      if (!Number.isInteger(limit) || limit < 1 || limit > LIMITS.answerSize) {
        throw new AtriumError('invalid', `limit must be between 1 and ${LIMITS.answerSize}.`);
      }
      const open = (await vaults.reveal(await store.listMemories(actor), key)).filter(
        (memory) => !memory.locked,
      );
      return rankByQuestion(open, input.question).slice(0, limit);
    },

    /** The owner moves one of their memories between shared and private. */
    async setPlacement(
      actor: PersonId,
      id: string,
      placement: StoredPlacement,
      key?: OpenKey,
    ): Promise<Memory> {
      if (placement !== 'shared' && placement !== 'private') {
        throw new AtriumError('invalid', 'A memory can be moved to shared or private.');
      }
      const memory = await openMemory(actor, id, key);
      if (memory.locked) {
        throw new AtriumError(
          'forbidden',
          'This private memory is locked. Sign in with your password to move it.',
        );
      }
      const moved: Memory = {
        ...memory,
        placement,
        placedBy: 'owner',
        reasons: [],
        updatedAt: now(),
      };
      // Sharing takes it out of the member's own lock; making it private puts it in.
      const [stored] = await vaults.protect([moved], key);
      await store.setPlacement(id, {
        placement,
        placedBy: 'owner',
        updatedAt: moved.updatedAt,
        text: stored?.text ?? moved.text,
        reasons: [],
      });
      return moved;
    },

    /**
     * Asks the filter again about a memory it could not check (the model was down or too slow), so
     * the person is not left to decide alone. It moves where the answer says, as a new save would:
     * shared, private, or deleted when it is something never kept. Still unchecked, it stays private.
     */
    async recheck(
      actor: PersonId,
      id: string,
      key?: OpenKey,
    ): Promise<{ outcome: 'shared' | 'private' | 'unchecked' | 'refused'; memory: Memory }> {
      const memory = await openMemory(actor, id, key);
      if (memory.locked) {
        throw new AtriumError(
          'forbidden',
          'This private memory is locked. Sign in with your password to check it again.',
        );
      }
      if (
        memory.placedBy !== 'filter' ||
        !memory.reasons.some((reason) => reason.kind === 'check_failed')
      ) {
        throw new AtriumError(
          'invalid',
          'Only a memory the filter could not check is checked again.',
        );
      }
      const [decision] = await placer.placeMany([memory.text]);
      if (!decision || decision.reasons.some((reason) => reason.kind === 'check_failed')) {
        return { outcome: 'unchecked', memory };
      }
      if (decision.placement === 'never_store') {
        await store.deleteMemory(id);
        return { outcome: 'refused', memory };
      }
      const moved: Memory = {
        ...memory,
        placement: decision.placement,
        placedBy: 'filter',
        reasons: decision.reasons,
        updatedAt: now(),
      };
      const [stored] = await vaults.protect([moved], key);
      await store.setPlacement(id, {
        placement: moved.placement,
        placedBy: 'filter',
        updatedAt: moved.updatedAt,
        text: stored?.text ?? moved.text,
        reasons: moved.reasons,
      });
      return { outcome: moved.placement === 'shared' ? 'shared' : 'private', memory: moved };
    },

    /**
     * Chooses who sees one of the actor's shared memories, where people share through groups:
     * everyone they share with (`undefined`), or only people in these groups.
     */
    async setAudience(
      actor: PersonId,
      id: string,
      groups: readonly string[] | undefined,
    ): Promise<Memory> {
      if (!options.network) {
        throw new AtriumError('invalid', 'This Atrium has no groups to choose from.');
      }
      const memory = await ownMemory(actor, id);
      let audience: string[] | undefined;
      if (groups !== undefined) {
        audience = [...new Set(groups.map((group) => group.trim().toLowerCase()))];
        if (
          audience.length === 0 ||
          audience.length > 100 ||
          audience.some((group) => !GROUP_NAME.test(group))
        ) {
          throw new AtriumError('invalid', 'Choose everyone, or one or more of your groups.');
        }
      }
      await store.setAudience(id, audience);
      const { audience: _, ...rest } = memory;
      return audience ? { ...rest, audience } : rest;
    },

    /**
     * Keeps a card for someone kept elsewhere, where people share through groups, so blocks can
     * name them. The network calls this; nobody signs in as a card.
     */
    async putCard(id: string, displayName: string): Promise<void> {
      if (!options.network) {
        throw new AtriumError('invalid', 'This Atrium keeps everyone itself.');
      }
      const person = parsePersonId(id).id;
      if ((await store.getMember(person))?.elsewhere === false) {
        return;
      }
      await store.putCard({
        id: person,
        displayName: displayNameOf(displayName),
        createdAt: now(),
      });
    },

    /** Removes the card of someone whose account was deleted; never a member who is not a card. */
    async removeCard(id: string): Promise<void> {
      const person = parsePersonId(id).id;
      if ((await store.getMember(person))?.elsewhere) {
        await store.removeMember(person);
      }
    },

    /** Deletes a memory. Memories it replaced come back, since nothing replaces them any more. */
    async forget(actor: PersonId, id: string): Promise<void> {
      await ownMemory(actor, id);
      for (const earlier of await store.listMemories(actor, { replaced: 'only' })) {
        if (earlier.replaced?.by === id) {
          await store.setReplaced(earlier.id, undefined);
        }
      }
      await store.deleteMemory(id);
    },

    /** Asks another member for permission to read their shared memories. */
    async requestAccess(actor: PersonId, owner: string): Promise<Access> {
      noApprovalsOnNetwork();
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
      noApprovalsOnNetwork();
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
     * Stops sharing with one person, one way and silently: they read none of the actor's shared
     * memories, through any group, until the actor shares again. The actor still reads theirs.
     */
    async withhold(actor: PersonId, other: string): Promise<Withheld> {
      const person = await reachable(actor, other);
      const withheld: Withheld = { owner: actor, person, createdAt: now() };
      await store.withhold(withheld);
      return withheld;
    },

    /** Shares with them again, as with everyone else in the actor's groups. */
    async shareAgain(actor: PersonId, other: string): Promise<void> {
      await store.unwithhold(actor, toPersonId(other));
    },

    listWithheld: (actor: PersonId) => store.listWithheld(actor),

    /**
     * How many of `subject`'s shared memories `reader` may read now: exactly what asking about
     * them could return, counted, never their words. Undefined when the reader may read none of
     * them, for whatever reason (blocked, not shared with, no group in common), always alike.
     */
    async sharedCount(reader: PersonId, subject: PersonId): Promise<number | undefined> {
      if (!(await mayReadHere(reader, subject))) {
        return undefined;
      }
      const groups = options.network
        ? await options.network.sharedGroups(reader, subject)
        : undefined;
      if (groups && groups.length === 0) {
        return undefined;
      }
      return (await store.listMemories(subject, { placement: 'shared' })).filter((memory) =>
        seenThrough(memory, groups),
      ).length;
    },

    /** How many of the actor's shared memories one group of theirs may see. */
    async sharedWithGroup(actor: PersonId, group: string): Promise<number> {
      return (await store.listMemories(actor, { placement: 'shared' })).filter((memory) =>
        seenThrough(memory, [group]),
      ).length;
    },

    /**
     * Returns another member's shared memories, most relevant to the question first, if the actor
     * may read them: everyone on this Atrium may, unless that member chose only people they approve. Only a count of answers is kept for them, never who asked. Any reason the person
     * cannot be asked gives the same `not_available` error.
     */
    async ask(
      actor: PersonId,
      input: { about: string; question?: string | undefined; limit?: number | undefined },
    ): Promise<{ about: Member; memories: Memory[]; unchecked?: true }> {
      const limit = input.limit ?? ANSWER_FACTS;
      if (!Number.isInteger(limit) || limit < 1 || limit > LIMITS.answerSize) {
        throw new AtriumError('invalid', `limit must be between 1 and ${LIMITS.answerSize}.`);
      }
      const subject = await reachable(actor, input.about);
      const network = options.network;
      if (network && (await store.getMember(subject))?.elsewhere) {
        // Asked in their own place, which decides on its own whether the actor may read them.
        const answer = await network.ask(actor, subject, {
          question: (input.question ?? '').trim(),
          limit,
        });
        if (!answer) {
          throw new AtriumError('not_available', 'That person cannot be reached.');
        }
        return answer;
      }
      if (!(await mayReadHere(actor, subject))) {
        throw new AtriumError('not_available', 'That person cannot be reached.');
      }
      // Where people share through groups, only through a group the two share now, and only the
      // memories meant for one of those groups.
      const groups = network ? await network.sharedGroups(actor, subject) : undefined;
      if (groups && groups.length === 0) {
        throw new AtriumError('not_available', 'That person cannot be reached.');
      }

      const shared = (await store.listMemories(subject, { placement: 'shared' }))
        .filter((memory) => seenThrough(memory, groups))
        .map(forReader);
      const question = (input.question ?? '').trim();
      const ranked = rankByQuestion(shared, question);
      let memories = ranked.slice(0, limit);
      // With a question and a model, only the facts that bear on it are sent: a question often
      // shares no words with what answers it, so the model reads them. If it cannot check, nothing
      // is sent, never everything.
      if (question && placer.selectRelevant && ranked.length > 0) {
        const candidates = ranked.slice(0, JUDGED_FACTS);
        const picked = await placer
          .selectRelevant(
            question,
            candidates.map((memory) => memory.text),
            limit,
          )
          .catch(() => undefined);
        if (picked === undefined) {
          return { about: await requireMember(subject), memories: [], unchecked: true };
        }
        memories = picked
          .map((index) => candidates[index])
          .filter((memory): memory is Memory => memory !== undefined)
          .slice(0, limit);
      }
      // Only when it happened is kept, for the count on the member's page: never who asked, what,
      // or which memories answered, so looking someone up leaves no trace anyone can read.
      if (memories.length > 0) {
        await store.addAnswer(subject, now());
      }
      return { about: await requireMember(subject), memories };
    },

    /**
     * Asks about several people at once, each checked on their own, as one question for a group
     * (a dinner, a trip, a gift from all of them). Anyone who cannot be asked, for any reason, is
     * `not_available`, the same as asking about them alone.
     */
    async askMany(
      actor: PersonId,
      input: { people: readonly string[]; question: string; limit?: number | undefined },
    ): Promise<AskAnswer[]> {
      // Each person once, as first written: "Mom" and "mom" are one question.
      const people: string[] = [];
      for (const typed of input.people) {
        const person = typed.trim();
        if (person && !people.some((seen) => seen.toLowerCase() === person.toLowerCase())) {
          people.push(person);
        }
      }
      if (people.length === 0 || people.length > LIMITS.peoplePerAsk) {
        throw new AtriumError('invalid', `Ask about 1 to ${LIMITS.peoplePerAsk} people at once.`);
      }
      return Promise.all(
        people.map(async (person): Promise<AskAnswer> => {
          try {
            const answer = await service.ask(actor, {
              about: person,
              question: input.question,
              limit: input.limit,
            });
            return answer.unchecked
              ? { person, status: 'unchecked', about: answer.about }
              : { person, status: 'answered', about: answer.about, memories: answer.memories };
          } catch (error) {
            if (
              error instanceof AtriumError &&
              (error.code === 'not_available' ||
                error.code === 'not_found' ||
                error.code === 'invalid')
            ) {
              return { person, status: 'not_available' };
            }
            throw error;
          }
        }),
      );
    },

    /** How many questions about the actor their shared memories answered since `since`. */
    async answersAbout(actor: PersonId, since: Date): Promise<number> {
      return store.countAnswers(actor, since);
    },
  };
  return service;
}

export type Atrium = ReturnType<typeof createAtrium>;

/** How many earlier facts one save is compared with: chosen to keep the request small. */
export const COMPARED_FACTS = 40;

/**
 * The earlier facts a save is compared with: all of them when there are few, else the ones sharing
 * the most words with the new facts, then the newest. A changed fact often shares no words with
 * the one it changes ("Is vegetarian", "Started eating fish"), so this never requires a match.
 */
function earlierToCompare(statements: readonly string[], memories: readonly Memory[]): Memory[] {
  if (memories.length <= COMPARED_FACTS) {
    return [...memories];
  }
  return rankByQuestion(memories, statements.join(' ')).slice(0, COMPARED_FACTS);
}

/** A memory's words compared as people read them: capitals, spacing and a final full stop aside. */
function sameWords(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!]+$/, '');
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Where an imported memory goes, given the file's placement and the filter's new one: never looser
 * than the file, and a placement the member chose is theirs to keep.
 */
function importedPlacement(from: ImportedMemory, placed: Memory): Memory {
  if (from.placedBy === 'owner') {
    return { ...placed, placement: from.placement, placedBy: 'owner', reasons: [] };
  }
  if (from.placement === 'private' && placed.placement === 'shared') {
    // The filter would share it now, but the member's file kept it private: it stays private,
    // and the member's page says it was their choice, which a later move can change.
    return { ...placed, placement: 'private', placedBy: 'owner', reasons: [] };
  }
  return placed;
}
