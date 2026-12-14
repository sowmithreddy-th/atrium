import type {
  GroupInvitation,
  GroupMember,
  GroupProblem,
  GroupSummary,
  GroupView,
} from '@atrium-memory/server';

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
  /**
   * The group's owner (WhatsApp's group creator): no other administrator can remove them or
   * dismiss them, and only they can end the group. Groups kept before owners had none marked; for
   * them it is the administrator who has been in longest (see `ownerOf`).
   */
  owner?: boolean;
  shares: boolean;
  /** ISO time. */
  readonly joinedAt: string;
}

/** The owner: marked, or the administrator in longest, or for a group with none, the first in. */
function ownerOf(members: readonly Kept[]): Kept | undefined {
  return members.find((kept) => kept.owner) ?? members.find((kept) => kept.admin) ?? members[0];
}

interface Info {
  readonly name: string;
  title: string;
  /** ISO time. */
  readonly createdAt: string;
}

/**
 * The group's invitation link: one for everyone, as a WhatsApp group's link is, so a family is
 * invited by sending one message. Kept as it is, since everyone in the group may show it; an
 * administrator can replace it, which ends the old one.
 */
export interface Link {
  readonly secret: string;
  /** ISO time. */
  readonly expiresAt: string;
}

/** As long as an invitation link works. */
export const INVITE_DAYS = 7;
/** People a group can have. */
export const MAX_MEMBERS = 200;

/** An invitation link's secret. */
const INVITE = /^atg_[A-Za-z0-9_-]{20,100}$/;

const INFO = 'group';
const MEMBERS = 'members';
const LINK = 'link';
/** People an administrator took out: the link does not let them back in until one lets them. */
const REMOVED = 'removed';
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
  /** The link, while it works. */
  #link(): Link | undefined {
    const link = this.#kv.get(LINK) as Link | undefined;
    return link && new Date(link.expiresAt) > this.#now() ? link : undefined;
  }
  #newLink(): Link {
    const link: Link = {
      secret: `atg_${base64url(crypto.getRandomValues(new Uint8Array(32)))}`,
      expiresAt: new Date(this.#now().getTime() + INVITE_DAYS * 86_400_000).toISOString(),
    };
    this.#kv.put(LINK, link);
    return link;
  }
  /** Whether `secret` is the link that works now, compared by hash so its time says nothing. */
  async #opens(secret: string): Promise<boolean> {
    const link = this.#link();
    if (!link || !INVITE.test(secret)) return false;
    return (await hash(secret)) === (await hash(link.secret));
  }
  #removed(): { username: string; name: string }[] {
    return (this.#kv.get(REMOVED) as { username: string; name: string }[] | undefined) ?? [];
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
    this.#save([{ ...founder, admin: true, owner: true, shares: true, joinedAt: at }]);
    this.#newLink();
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
      ...(me.admin ? { removed: this.#removed() } : {}),
      people: members.map(
        (kept): GroupMember => ({
          username: kept.username,
          name: kept.name,
          admin: kept.admin,
          owner: kept === ownerOf(members),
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

  /** The group's invitation link, for anyone in it; a fresh one once the last ran out. */
  invite(by: string): Link | GroupProblem {
    if (!this.#member(by)) return 'gone';
    return this.#link() ?? this.#newLink();
  }

  /** For an administrator: a new link, which ends the old one at once. */
  newLink(by: string): Link | GroupProblem {
    const me = this.#member(by);
    if (!me) return 'gone';
    if (!me.admin) return 'admin';
    return this.#newLink();
  }

  /** What an invitation leads to, for `username`, while it works (or they are already in). */
  async invitation(secret: string, username: string): Promise<GroupInvitation | undefined> {
    const info = this.#info();
    if (!info) return undefined;
    const members = this.#members();
    if (members.some((kept) => kept.username === username)) {
      return { name: info.name, title: info.title, people: [], member: true };
    }
    if (!(await this.#opens(secret))) return undefined;
    if (this.#removed().some((gone) => gone.username === username)) {
      return { name: info.name, title: info.title, people: [], member: false, removed: true };
    }
    return {
      name: info.name,
      title: info.title,
      people: members.map((kept) => kept.name),
      member: false,
    };
  }

  /** Joins with the group's link. */
  async join(
    secret: string,
    person: { username: string; name: string },
    shares: boolean,
  ): Promise<GroupProblem | undefined> {
    if (!this.#info()) return 'gone';
    if (this.#member(person.username)) return undefined;
    if (!(await this.#opens(secret))) return 'gone';
    if (this.#removed().some((gone) => gone.username === person.username)) return 'removed';
    // Read again after the wait: two people joining at once each count.
    const members = this.#members();
    if (members.some((kept) => kept.username === person.username)) return undefined;
    if (members.length >= MAX_MEMBERS) return 'full';
    members.push({ ...person, admin: false, shares, joinedAt: this.#now().toISOString() });
    this.#save(members);
    return undefined;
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
   * Takes `username` out. An owner who goes hands the group on, never leaving it without one (as
   * Telegram's ownerless groups are): to the administrator in it longest, else whoever has been in
   * it longest, who becomes an administrator too. The last person to go ends it.
   * Returns true when that ended the group.
   */
  #without(username: string): boolean {
    const all = this.#members();
    const wasOwner = ownerOf(all)?.username === username;
    const members = all.filter((kept) => kept.username !== username);
    if (members.length === 0) {
      this.#end();
      return true;
    }
    if (wasOwner) {
      const next = members.find((kept) => kept.admin) ?? members[0];
      if (next) {
        next.admin = true;
        next.owner = true;
      }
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
    const them = this.#member(username);
    if (by === username || !them) return 'gone';
    if (ownerOf(this.#members())?.username === username) return 'owner';
    this.#without(username);
    // The link everyone shares must not undo this: they come back only when an administrator says.
    this.#kv.put(REMOVED, [
      ...this.#removed().filter((gone) => gone.username !== username),
      { username, name: them.name },
    ]);
    return undefined;
  }

  /** For an administrator: lets someone they took out join again with the link. */
  letBack(by: string, username: string): GroupProblem | undefined {
    const me = this.#member(by);
    if (!me) return 'gone';
    if (!me.admin) return 'admin';
    this.#kv.put(
      REMOVED,
      this.#removed().filter((gone) => gone.username !== username),
    );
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

  /**
   * For an administrator: someone else stops being one (WhatsApp's "Dismiss as admin"). Yourself
   * never: an administrator steps down by leaving, so a group always keeps one.
   */
  dismissAdmin(by: string, username: string): GroupProblem | undefined {
    const me = this.#member(by);
    if (!me) return 'gone';
    if (!me.admin) return 'admin';
    const members = this.#members();
    const them = members.find((kept) => kept.username === username);
    if (!them || by === username) return 'gone';
    if (ownerOf(members) === them) return 'owner';
    them.admin = false;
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

  /** For the owner: ends it for everyone. Returns who was in it, so their lists can drop it. */
  end(by: string): { people: string[] } | GroupProblem {
    const me = this.#member(by);
    if (!me) return 'gone';
    const members = this.#members();
    if (ownerOf(members)?.username !== by) return me.admin ? 'owner' : 'admin';
    const people = members.map((kept) => kept.username);
    this.#end();
    return { people };
  }

  #end() {
    this.#kv.delete(INFO);
    this.#kv.delete(MEMBERS);
    this.#kv.delete(LINK);
    this.#kv.delete(REMOVED);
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
    owner: ownerOf(members) === me,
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
