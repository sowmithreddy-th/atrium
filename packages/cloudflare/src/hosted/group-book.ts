import type {
  GroupInvitation,
  GroupMember,
  GroupProblem,
  GroupSummary,
  GroupView,
} from '@atrium-ai/server';

/**
 * One group, kept in its own Durable Object (`idFromName(<name>)`): only a list of people, each
 * with their share switch, and its invitation links. Nobody's memories are here: each person's
 * stay in their own home, which asks the group, every time, who may see them.
 */

/** Where a group keeps itself: its Durable Object's own storage (`ctx.storage.kv`). */
export interface GroupStorage {
  get(key: string): unknown;
  put(key: string, value: unknown): void;
  delete(key: string): void;
}

/** Someone in the group, as kept. */
interface Kept {
  readonly username: string;
  name: string;
  admin: boolean;
  shares: boolean;
  /** ISO time. */
  readonly joinedAt: string;
}

interface Info {
  readonly name: string;
  title: string;
  /** ISO time. */
  readonly createdAt: string;
}

/** An open invitation, by the hash of its secret. */
interface Invite {
  /** ISO time. */
  readonly expiresAt: string;
}

/** As long as an invitation link works. */
export const INVITE_DAYS = 7;
/** Open invitations a group keeps at once; the oldest goes when another is made. */
export const MAX_INVITES = 100;
/** People a group can have. */
export const MAX_MEMBERS = 200;

/** An invitation link's secret. */
const INVITE = /^atg_[A-Za-z0-9_-]{20,100}$/;

const INFO = 'group';
const MEMBERS = 'members';
const INVITES = 'invites';
/** Kept after a group ends, so its name is never given to another group. */
const ENDED = 'ended';

export class GroupBook {
  readonly #kv: GroupStorage;
  readonly #now: () => Date;

  constructor(kv: GroupStorage, now: () => Date = () => new Date()) {
    this.#kv = kv;
    this.#now = now;
  }

  #info(): Info | undefined {
    if (this.#kv.get(ENDED)) {
      return undefined;
    }
    return this.#kv.get(INFO) as Info | undefined;
  }
  #members(): Kept[] {
    return (this.#kv.get(MEMBERS) as Kept[] | undefined) ?? [];
  }
  #save(members: Kept[]) {
    this.#kv.put(MEMBERS, members);
  }
  #invites(): Record<string, Invite> {
    return (this.#kv.get(INVITES) as Record<string, Invite> | undefined) ?? {};
  }
  #member(username: string): Kept | undefined {
    return this.#info() ? this.#members().find((kept) => kept.username === username) : undefined;
  }

  /** Starts the group with its first person as administrator; a name is had once, for good. */
  create(name: string, title: string, founder: { username: string; name: string }) {
    if (this.#kv.get(ENDED) || this.#kv.get(INFO)) {
      return 'taken' as const;
    }
    const at = this.#now().toISOString();
    this.#kv.put(INFO, { name, title, createdAt: at } satisfies Info);
    this.#save([{ ...founder, admin: true, shares: true, joinedAt: at }]);
    return undefined;
  }

  /**
   * The group as `username` sees it, if they are in it. `name` is what they are called now: kept
   * here when it changed, so the others see the new one.
   */
  view(username: string, name?: string): GroupView | undefined {
    const info = this.#info();
    const members = this.#members();
    const me = members.find((kept) => kept.username === username);
    if (!info || !me) {
      return undefined;
    }
    if (name && name !== me.name) {
      me.name = name;
      this.#save(members);
    }
    return {
      ...summary(info, members, me),
      createdAt: new Date(info.createdAt),
      people: members.map(
        (kept): GroupMember => ({
          username: kept.username,
          name: kept.name,
          admin: kept.admin,
          joinedAt: new Date(kept.joinedAt),
        }),
      ),
    };
  }

  /** The group in the list of `username`'s groups, if they are in it. */
  summary(username: string, name?: string): GroupSummary | undefined {
    const view = this.view(username, name);
    if (!view) {
      return undefined;
    }
    const { createdAt: _, people: __, ...rest } = view;
    return rest;
  }

  /** Everyone in it, with their names, for someone in it; undefined for anyone else. */
  people(username: string): { username: string; name: string }[] | undefined {
    if (!this.#member(username)) {
      return undefined;
    }
    return this.#members().map((kept) => ({ username: kept.username, name: kept.name }));
  }

  /** Whether `reader` may see what `subject` shares, through this group. */
  sharesWith(reader: string, subject: string): boolean {
    if (reader === subject) {
      return false;
    }
    return this.#member(reader) !== undefined && this.#member(subject)?.shares === true;
  }

  /** Whether both are in it (photos are shown to everyone in a group with you). */
  together(a: string, b: string): boolean {
    return this.#member(a) !== undefined && this.#member(b) !== undefined;
  }

  /** A new invitation link's secret, for an administrator. */
  async invite(by: string): Promise<string | GroupProblem> {
    const me = this.#member(by);
    if (!me) return 'gone';
    if (!me.admin) return 'admin';
    const now = this.#now();
    const secret = `atg_${base64url(crypto.getRandomValues(new Uint8Array(32)))}`;
    const open = Object.entries(this.#invites())
      .filter(([, invite]) => new Date(invite.expiresAt) > now)
      .sort(([, a], [, b]) => a.expiresAt.localeCompare(b.expiresAt))
      .slice(-(MAX_INVITES - 1));
    const expiresAt = new Date(now.getTime() + INVITE_DAYS * 86_400_000).toISOString();
    this.#kv.put(INVITES, Object.fromEntries([...open, [await hash(secret), { expiresAt }]]));
    return secret;
  }

  /** What an invitation leads to, for `username`, while it works (or they are already in). */
  async invitation(secret: string, username: string): Promise<GroupInvitation | undefined> {
    const info = this.#info();
    if (!info) return undefined;
    const members = this.#members();
    if (members.some((kept) => kept.username === username)) {
      return { name: info.name, title: info.title, people: [], member: true };
    }
    if (!(await this.#open(secret))) return undefined;
    return {
      name: info.name,
      title: info.title,
      people: members.map((kept) => kept.name),
      member: false,
    };
  }

  /** Joins with an invitation, which is then used up. */
  async join(
    secret: string,
    person: { username: string; name: string },
    shares: boolean,
  ): Promise<GroupProblem | undefined> {
    if (!INVITE.test(secret)) return 'gone';
    const key = await hash(secret);
    // Nothing waits from here on, so an invitation is used once, even by two people at once.
    if (!this.#info()) return 'gone';
    if (this.#member(person.username)) return undefined;
    const invites = this.#invites();
    const invite = invites[key];
    if (!invite || new Date(invite.expiresAt) <= this.#now()) return 'gone';
    const members = this.#members();
    if (members.length >= MAX_MEMBERS) return 'gone';
    delete invites[key];
    this.#kv.put(INVITES, invites);
    members.push({ ...person, admin: false, shares, joinedAt: this.#now().toISOString() });
    this.#save(members);
    return undefined;
  }

  /** The hash an open invitation is kept under, or undefined. */
  async #open(secret: string): Promise<string | undefined> {
    if (!INVITE.test(secret)) return undefined;
    const key = await hash(secret);
    const invite = this.#invites()[key];
    return invite && new Date(invite.expiresAt) > this.#now() ? key : undefined;
  }

  share(username: string, on: boolean): GroupProblem | undefined {
    const members = this.#members();
    const me = this.#info() ? members.find((kept) => kept.username === username) : undefined;
    if (!me) return 'gone';
    me.shares = on;
    this.#save(members);
    return undefined;
  }

  /**
   * Takes `username` out. The last administrator to go hands the group to whoever has been in it
   * longest, so a group is never left with nobody to invite; the last person to go ends it.
   * Returns true when that ended the group.
   */
  #without(username: string): boolean {
    const members = this.#members().filter((kept) => kept.username !== username);
    if (members.length === 0) {
      this.#end();
      return true;
    }
    const first = members[0];
    if (first && !members.some((kept) => kept.admin)) {
      first.admin = true;
    }
    this.#save(members);
    return false;
  }

  leave(username: string): GroupProblem | undefined {
    if (!this.#member(username)) return 'gone';
    this.#without(username);
    return undefined;
  }

  /** For an administrator: takes someone else out (yourself, you leave). */
  remove(by: string, username: string): GroupProblem | undefined {
    const me = this.#member(by);
    if (!me) return 'gone';
    if (!me.admin) return 'admin';
    if (by === username || !this.#member(username)) return 'gone';
    this.#without(username);
    return undefined;
  }

  makeAdmin(by: string, username: string): GroupProblem | undefined {
    const me = this.#member(by);
    if (!me) return 'gone';
    if (!me.admin) return 'admin';
    const members = this.#members();
    const them = members.find((kept) => kept.username === username);
    if (!them) return 'gone';
    them.admin = true;
    this.#save(members);
    return undefined;
  }

  rename(by: string, title: string): GroupProblem | undefined {
    const me = this.#member(by);
    const info = this.#info();
    if (!me || !info) return 'gone';
    if (!me.admin) return 'admin';
    info.title = title;
    this.#kv.put(INFO, info);
    return undefined;
  }

  /** For an administrator: ends it for everyone. Returns who was in it, so their lists can drop it. */
  end(by: string): { people: string[] } | GroupProblem {
    const me = this.#member(by);
    if (!me) return 'gone';
    if (!me.admin) return 'admin';
    const people = this.#members().map((kept) => kept.username);
    this.#end();
    return { people };
  }

  #end() {
    this.#kv.delete(INFO);
    this.#kv.delete(MEMBERS);
    this.#kv.delete(INVITES);
    this.#kv.put(ENDED, true);
  }
}

function summary(info: Info, members: readonly Kept[], me: Kept): GroupSummary {
  return {
    name: info.name,
    title: info.title,
    members: members.length,
    shares: me.shares,
    admin: me.admin,
  };
}

function base64url(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
