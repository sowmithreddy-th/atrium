import {
  type ClonaarMemory,
  ClonaarMemoryError,
  type Member,
  type Memory,
  type Network,
  type PersonId,
  type Photo,
} from '@clonaar/core';
import type {
  GroupInvitation,
  GroupLink,
  GroupProblem,
  GroupSummary,
  GroupView,
  HomeGroups,
} from '@clonaar/server';

/**
 * How one person's home reaches the rest of the service: the groups they are in (each in its own
 * Durable Object) and the homes of the people in them. Every check is asked live, of the group
 * itself, and anything that cannot be asked counts as no: a group that cannot be reached shows
 * nobody anything.
 */

/** One group, as its Durable Object answers (see group-book.ts). */
export interface GroupDoor {
  create(
    name: string,
    title: string,
    founder: { username: string; name: string },
  ): Promise<'taken' | undefined>;
  view(username: string, name?: string): Promise<GroupView | undefined>;
  summary(username: string, name?: string): Promise<GroupSummary | undefined>;
  people(username: string): Promise<{ username: string; name: string }[] | undefined>;
  sharesWith(reader: string, subject: string): Promise<boolean>;
  together(a: string, b: string): Promise<boolean>;
  invite(by: string): Promise<KeptLink | GroupProblem>;
  newLink(by: string): Promise<KeptLink | GroupProblem>;
  invitation(secret: string, username: string): Promise<GroupInvitation | undefined>;
  join(
    secret: string,
    person: { username: string; name: string },
    shares: boolean,
  ): Promise<GroupProblem | undefined>;
  share(username: string, on: boolean): Promise<GroupProblem | undefined>;
  leave(username: string): Promise<GroupProblem | undefined>;
  remove(by: string, username: string): Promise<GroupProblem | undefined>;
  makeAdmin(by: string, username: string): Promise<GroupProblem | undefined>;
  dismissAdmin(by: string, username: string): Promise<GroupProblem | undefined>;
  letBack(by: string, username: string): Promise<GroupProblem | undefined>;
  rename(by: string, title: string): Promise<GroupProblem | undefined>;
  end(by: string): Promise<{ people: string[] } | GroupProblem>;
}

/** A group's invitation link as its Durable Object keeps it. */
export interface KeptLink {
  readonly secret: string;
  /** ISO time. */
  readonly expiresAt: string;
}

/** A kept link as the home's pages take it, or the problem. */
function linkOf(kept: KeptLink | GroupProblem): GroupLink | GroupProblem {
  return typeof kept === 'string'
    ? kept
    : { secret: kept.secret, expiresAt: new Date(kept.expiresAt) };
}

/** Another person's home, as its Durable Object answers (see `Visitor`). */
export interface HomeDoor {
  mayBeReadBy(reader: string, readerName: string): Promise<boolean>;
  answer(
    asker: string,
    askerName: string,
    input: { question: string; limit: number },
  ): Promise<{ about: Member; memories: Memory[]; unchecked?: true } | undefined>;
  photoFor(viewer: string): Promise<Photo | undefined>;
  photoVersionFor(viewer: string): Promise<string | undefined>;
  /** How many shared memories `viewer` may read here; undefined when none may be read. */
  sharedCountFor(viewer: string): Promise<number | undefined>;
  forgetGroup(name: string): Promise<void>;
  removeCard(person: string): Promise<void>;
}

/** The names of the groups a person is in, kept in their home. */
export interface GroupList {
  get(): string[];
  set(names: string[]): void;
}

export interface WiringDeps {
  readonly username: string;
  /** The part after the @ in everyone's address. */
  readonly domain: string;
  /** This home's own service, once it runs. */
  clonaar(): ClonaarMemory;
  readonly list: GroupList;
  group(name: string): GroupDoor;
  home(username: string): HomeDoor;
}

/** The person's username, from an address on this service; undefined for anyone else. */
export function usernameOf(person: string, domain: string): string | undefined {
  const at = person.lastIndexOf('@');
  return at > 0 && person.slice(at + 1) === domain ? person.slice(0, at) : undefined;
}

/** Waits for each; one that fails or cannot be reached is left out. */
async function each<T, R>(items: readonly T[], run: (item: T) => Promise<R>) {
  const settled = await Promise.allSettled(items.map(run));
  return items.map((item, index) => {
    const result = settled[index];
    return result?.status === 'fulfilled'
      ? { item, ok: true as const, value: result.value }
      : { item, ok: false as const };
  });
}

export function wire(deps: WiringDeps) {
  const { username, domain, list } = deps;
  const me = `${username}@${domain}` as PersonId;
  const myName = async () => (await deps.clonaar().getMember(me)).displayName;

  const addToList = (name: string) => {
    const names = list.get();
    if (!names.includes(name)) list.set([...names, name]);
  };
  const dropFromList = (names: readonly string[]) => {
    if (names.length > 0) list.set(list.get().filter((name) => !names.includes(name)));
  };

  /**
   * Everyone in the person's groups, by username, with the name they go by there. A group that
   * says they are not in it any more leaves their list; one that cannot be reached is kept.
   */
  async function everyone(): Promise<Map<string, string>> {
    const asked = await each(list.get(), (name) => deps.group(name).people(username));
    dropFromList(asked.filter((one) => one.ok && one.value === undefined).map((one) => one.item));
    const people = new Map<string, string>();
    for (const one of asked) {
      for (const person of (one.ok && one.value) || []) {
        if (person.username !== username) people.set(person.username, person.name);
      }
    }
    return people;
  }

  const network: Network = {
    async people(actor) {
      if (actor !== me) return [];
      const clonaar = deps.clonaar();
      const found: Member[] = [];
      for (const [other, name] of await everyone()) {
        const id = `${other}@${domain}` as PersonId;
        await clonaar.putCard(id, name);
        found.push(await clonaar.getMember(id));
      }
      return found;
    },
    async sharedGroups(reader, subject) {
      const them = usernameOf(reader, domain);
      if (subject !== me || !them || them === username) return [];
      const asked = await each(list.get(), (name) => deps.group(name).sharesWith(them, username));
      return asked.filter((one) => one.ok && one.value).map((one) => one.item);
    },
    async mayRead(actor, subject) {
      const them = usernameOf(subject, domain);
      if (actor !== me || !them) return false;
      try {
        return await deps.home(them).mayBeReadBy(me, await myName());
      } catch {
        return false;
      }
    },
    async ask(actor, subject, input) {
      const them = usernameOf(subject, domain);
      if (actor !== me || !them) return undefined;
      try {
        return await deps.home(them).answer(me, await myName(), input);
      } catch (error) {
        console.error(error);
        return undefined;
      }
    },
  };

  /** A group action, as a word for what went wrong; a group that cannot be reached is `busy`. */
  const attempt = async (run: () => Promise<GroupProblem | undefined>) => {
    try {
      return await run();
    } catch (error) {
      console.error(error);
      return 'busy' as const;
    }
  };

  const groups: HomeGroups = {
    async list() {
      const name = await myName();
      const asked = await each(list.get(), (group) => deps.group(group).summary(username, name));
      dropFromList(asked.filter((one) => one.ok && one.value === undefined).map((one) => one.item));
      return asked
        .flatMap((one) => (one.ok && one.value ? [one.value] : []))
        .sort((a, b) => a.title.localeCompare(b.title));
    },
    async view(name) {
      const view = await deps.group(name).view(username, await myName());
      // In it, even if the list lost it (a join whose last step failed): it is put back.
      if (view) addToList(name);
      else dropFromList([name]);
      return view;
    },
    start: (name, title) =>
      attempt(async () => {
        const made = await deps.group(name).create(name, title, { username, name: await myName() });
        if (!made) addToList(name);
        return made;
      }),
    async invite(name) {
      try {
        return linkOf(await deps.group(name).invite(username));
      } catch (error) {
        console.error(error);
        return 'busy';
      }
    },
    async newLink(name) {
      try {
        return linkOf(await deps.group(name).newLink(username));
      } catch (error) {
        console.error(error);
        return 'busy';
      }
    },
    async invitation(name, secret) {
      try {
        return await deps.group(name).invitation(secret, username);
      } catch (error) {
        console.error(error);
        return undefined;
      }
    },
    join: (name, secret, shares) =>
      attempt(async () => {
        const joined = await deps
          .group(name)
          .join(secret, { username, name: await myName() }, shares);
        if (!joined) addToList(name);
        return joined;
      }),
    share: (name, on) => attempt(() => deps.group(name).share(username, on)),
    leave: (name) =>
      attempt(async () => {
        const left = await deps.group(name).leave(username);
        if (!left || left === 'gone') dropFromList([name]);
        return left;
      }),
    remove: (name, other) =>
      attempt(async () => {
        const removed = await deps.group(name).remove(username, other);
        // Their list drops it now; were this to fail, the group's own answer drops it later.
        if (!removed)
          await deps
            .home(other)
            .forgetGroup(name)
            .catch(() => {});
        return removed;
      }),
    makeAdmin: (name, other) => attempt(() => deps.group(name).makeAdmin(username, other)),
    dismissAdmin: (name, other) => attempt(() => deps.group(name).dismissAdmin(username, other)),
    letBack: (name, other) => attempt(() => deps.group(name).letBack(username, other)),
    rename: (name, title) => attempt(() => deps.group(name).rename(username, title)),
    end: (name) =>
      attempt(async () => {
        const ended = await deps.group(name).end(username);
        if (typeof ended === 'string') return ended;
        dropFromList([name]);
        await each(
          ended.people.filter((other) => other !== username),
          (other) => deps.home(other).forgetGroup(name),
        );
        return undefined;
      }),
  };

  /** What this home answers other homes (see `HomeDoor`). */
  const visitor: HomeDoor = {
    async mayBeReadBy(reader, readerName) {
      if (!usernameOf(reader, domain) || reader === me) return false;
      const clonaar = deps.clonaar();
      await clonaar.putCard(reader, readerName);
      return clonaar.mayRead(reader as PersonId, me);
    },
    async answer(asker, askerName, input) {
      if (!usernameOf(asker, domain) || asker === me) return undefined;
      const clonaar = deps.clonaar();
      await clonaar.putCard(asker, askerName);
      try {
        return await clonaar.ask(asker as PersonId, {
          about: me,
          question: input.question,
          limit: input.limit,
        });
      } catch (error) {
        if (error instanceof ClonaarMemoryError && error.code === 'not_available') return undefined;
        throw error;
      }
    },
    async photoFor(viewer) {
      return (await together(viewer)) ? deps.clonaar().photo(me) : undefined;
    },
    async photoVersionFor(viewer) {
      return (await together(viewer)) ? (await deps.clonaar().photoVersions()).get(me) : undefined;
    },
    async sharedCountFor(viewer) {
      if (!usernameOf(viewer, domain) || viewer === me) return undefined;
      return deps.clonaar().sharedCount(viewer as PersonId, me);
    },
    async forgetGroup(name) {
      dropFromList([name]);
    },
    async removeCard(person) {
      if (usernameOf(person, domain)) await deps.clonaar().removeCard(person);
    },
  };

  /** Whether `viewer` is in a group with this person now. */
  async function together(viewer: string): Promise<boolean> {
    const them = usernameOf(viewer, domain);
    if (!them || them === username) return false;
    const asked = await each(list.get(), (name) => deps.group(name).together(them, username));
    return asked.some((one) => one.ok && one.value);
  }

  return {
    network,
    groups,
    visitor,
    /** Another person's photo, while the two share a group. */
    async photoOf(person: PersonId): Promise<Photo | undefined> {
      const them = usernameOf(person, domain);
      if (!them) return undefined;
      try {
        return await deps.home(them).photoFor(me);
      } catch {
        return undefined;
      }
    },
    /** The photo versions of everyone the person shares a group with. */
    async photoVersions(): Promise<ReadonlyMap<PersonId, string>> {
      const people = [...(await everyone()).keys()];
      const asked = await each(people, (other) => deps.home(other).photoVersionFor(me));
      return new Map(
        asked.flatMap((one) =>
          one.ok && one.value ? [[`${one.item}@${domain}` as PersonId, one.value] as const] : [],
        ),
      );
    },
    /** How many shared memories of each person in the person's groups they may read now. */
    async sharedCounts(): Promise<ReadonlyMap<PersonId, number>> {
      const people = [...(await everyone()).keys()];
      const asked = await each(people, (other) => deps.home(other).sharedCountFor(me));
      return new Map(
        asked.flatMap((one) =>
          one.ok && one.value !== undefined
            ? [[`${one.item}@${domain}` as PersonId, one.value] as const]
            : [],
        ),
      );
    },
    /**
     * Before the home is wiped: out of every group, and off everyone's list of cards. Nothing that
     * fails stops it; a group that could not be told lists someone whose home answers nothing.
     */
    async leaveEverything(): Promise<void> {
      const people = [...(await everyone()).keys()];
      await each(list.get(), (name) => deps.group(name).leave(username));
      await each(people, (other) => deps.home(other).removeCard(me));
      list.set([]);
    },
  };
}

export type Wiring = ReturnType<typeof wire>;
