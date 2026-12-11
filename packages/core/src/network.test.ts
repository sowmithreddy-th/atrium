import { describe, expect, it } from 'vitest';
import { InMemoryStore } from './__tests__/memory-store.js';
import { type Atrium, createAtrium, type Network, type Placer } from './atrium.js';
import { AtriumError } from './errors.js';
import type { PersonId } from './person-id.js';
import { routeOf } from './secrets.js';

/** Shares everything but statements with "secret" in them. */
const placer: Placer = {
  async placeMany(statements) {
    return statements.map((text) =>
      text.includes('secret')
        ? { placement: 'private' as const, reasons: [{ kind: 'kept_private' as const }] }
        : { placement: 'shared' as const, reasons: [] },
    );
  },
  async relateMany(statements, earlier) {
    // "Now lives in X" updates any earlier "Lives in Y".
    return statements.map((text) => {
      const index = earlier.findIndex(
        (old) => old.startsWith('Lives in') && text.startsWith('Now lives in'),
      );
      return index >= 0
        ? { relation: 'updates' as const, earlier: index }
        : { relation: 'separate' as const };
    });
  },
};

const SERVER = 'atrium.example';
const id = (username: string) => `${username}@${SERVER}` as PersonId;

/**
 * A service in miniature: each person's own Atrium (their home), and groups that are only lists of
 * usernames with each member's share switch, as the hosted service keeps them.
 */
function service() {
  const homes = new Map<string, Atrium>();
  const groups = new Map<string, Map<string, boolean>>();
  let reachable = true;

  const usernameOf = (person: PersonId) => person.slice(0, person.lastIndexOf('@'));

  function networkFor(owner: string): Network {
    return {
      async people(actor) {
        const home = homes.get(owner);
        if (!home || usernameOf(actor) !== owner) return [];
        const names = new Set<string>();
        for (const members of groups.values()) {
          if (members.has(owner)) for (const name of members.keys()) names.add(name);
        }
        names.delete(owner);
        const cards = [];
        for (const name of names) {
          const theirs = homes.get(name);
          if (!theirs) continue;
          const them = await theirs.getMember(id(name));
          await home.putCard(them.id, them.displayName);
          cards.push(await home.getMember(them.id));
        }
        return cards;
      },
      async sharedGroups(reader, subject) {
        if (!reachable) return [];
        return [...groups]
          .filter(
            ([, members]) =>
              members.has(usernameOf(reader)) && members.get(usernameOf(subject)) === true,
          )
          .map(([name]) => name);
      },
      async mayRead(actor, subject) {
        const theirs = homes.get(usernameOf(subject));
        const me = await homes.get(owner)?.getMember(actor);
        if (!theirs || !me) return false;
        await theirs.putCard(actor, me.displayName);
        return theirs.mayRead(actor, subject);
      },
      async ask(actor, subject, input) {
        const theirs = homes.get(usernameOf(subject));
        const me = await homes.get(owner)?.getMember(actor);
        if (!theirs || !me) return undefined;
        await theirs.putCard(actor, me.displayName);
        try {
          return await theirs.ask(actor, {
            about: subject,
            question: input.question,
            limit: input.limit,
          });
        } catch (error) {
          if (error instanceof AtriumError && error.code === 'not_available') return undefined;
          throw error;
        }
      },
    };
  }

  return {
    async person(username: string, name: string) {
      const home = createAtrium({
        store: new InMemoryStore(),
        placer,
        serverName: SERVER,
        route: username,
        network: networkFor(username),
      });
      await home.addMember({ handle: username, displayName: name });
      homes.set(username, home);
      return home;
    },
    group(name: string, ...members: string[]) {
      groups.set(name, new Map(members.map((member) => [member, true])));
    },
    leave(group: string, member: string) {
      groups.get(group)?.delete(member);
    },
    share(group: string, member: string, on: boolean) {
      groups.get(group)?.set(member, on);
    },
    unreachable() {
      reachable = false;
    },
  };
}

async function texts(home: Atrium, actor: string, about: string, question = '') {
  const [answer] = await home.askMany(id(actor), { people: [about], question });
  return answer?.status === 'answered'
    ? answer.memories.map((memory) => memory.text).sort()
    : answer?.status;
}

describe('people kept in their own homes, sharing through groups', () => {
  it('answers from the other person’s own home only while they share a group', async () => {
    const s = service();
    const priya = await s.person('priya', 'Priya');
    const ravi = await s.person('ravi', 'Ravi');
    await priya.remember(id('priya'), ['Loves mango ice cream', 'Has a secret plan']);
    s.group('family', 'priya', 'ravi');

    expect(await texts(ravi, 'ravi', 'priya')).toEqual(['Loves mango ice cream']);
    expect((await ravi.peopleToAsk(id('ravi'))).map((member) => member.id)).toEqual([id('priya')]);

    // Removed from the group: nothing of hers reaches him, and nothing of hers was deleted.
    s.leave('family', 'ravi');
    expect(await texts(ravi, 'ravi', 'priya')).toBe('not_available');
    expect(await ravi.peopleToAsk(id('ravi'))).toEqual([]);
    expect(await priya.listMemories(id('priya'))).toHaveLength(2);
  });

  it('keeps sharing through another group both are still in', async () => {
    const s = service();
    const priya = await s.person('priya', 'Priya');
    const ravi = await s.person('ravi', 'Ravi');
    await priya.remember(id('priya'), ['Loves mango ice cream']);
    s.group('family', 'priya', 'ravi');
    s.group('friends', 'priya', 'ravi');

    s.leave('friends', 'ravi');
    expect(await texts(ravi, 'ravi', 'priya')).toEqual(['Loves mango ice cream']);
  });

  it('shows a memory meant for one group only through that group, and never says which', async () => {
    const s = service();
    const priya = await s.person('priya', 'Priya');
    const ravi = await s.person('ravi', 'Ravi');
    const asha = await s.person('asha', 'Asha');
    const [, onlyFamily] = await priya.remember(id('priya'), [
      'Loves jazz',
      'Is training for a marathon',
    ]);
    if (onlyFamily?.status !== 'stored') throw new Error('not stored');
    await priya.setAudience(id('priya'), onlyFamily.memory.id, ['family']);
    s.group('family', 'priya', 'ravi');
    s.group('friends', 'priya', 'asha');

    expect(await texts(ravi, 'ravi', 'priya')).toEqual([
      'Is training for a marathon',
      'Loves jazz',
    ]);
    expect(await texts(asha, 'asha', 'priya')).toEqual(['Loves jazz']);
    const [answer] = await ravi.askMany(id('ravi'), { people: ['priya'], question: '' });
    if (answer?.status !== 'answered') throw new Error('not answered');
    expect(answer.memories.every((memory) => memory.audience === undefined)).toBe(true);
  });

  it('turns sharing off for one group without leaving it', async () => {
    const s = service();
    const priya = await s.person('priya', 'Priya');
    const ravi = await s.person('ravi', 'Ravi');
    await priya.remember(id('priya'), ['Loves jazz']);
    await ravi.remember(id('ravi'), ['Plays chess']);
    s.group('family', 'priya', 'ravi');

    s.share('family', 'priya', false);
    expect(await texts(ravi, 'ravi', 'priya')).toBe('not_available');
    // Her switch is about her memories only: she still reads his.
    expect(await texts(priya, 'priya', 'ravi')).toEqual(['Plays chess']);
  });

  it('refuses when the groups cannot be checked', async () => {
    const s = service();
    const priya = await s.person('priya', 'Priya');
    const ravi = await s.person('ravi', 'Ravi');
    await priya.remember(id('priya'), ['Loves jazz']);
    s.group('family', 'priya', 'ravi');
    await ravi.peopleToAsk(id('ravi'));

    s.unreachable();
    expect(await texts(ravi, 'ravi', 'priya')).toBe('not_available');
  });

  it('a block either way stops the asking, in both homes', async () => {
    const s = service();
    const priya = await s.person('priya', 'Priya');
    const ravi = await s.person('ravi', 'Ravi');
    await priya.remember(id('priya'), ['Loves jazz']);
    await ravi.remember(id('ravi'), ['Plays chess']);
    s.group('family', 'priya', 'ravi');
    await priya.peopleToAsk(id('priya'));
    await ravi.peopleToAsk(id('ravi'));

    await priya.block(id('priya'), id('ravi'));
    expect(await texts(ravi, 'ravi', 'priya')).toBe('not_available');
    expect(await texts(priya, 'priya', 'ravi')).toBe('not_available');
    expect(await ravi.peopleToAsk(id('ravi'))).toEqual([]);

    await priya.unblock(id('priya'), id('ravi'));
    await ravi.block(id('ravi'), id('priya'));
    expect(await texts(ravi, 'ravi', 'priya')).toBe('not_available');
    expect(await texts(priya, 'priya', 'ravi')).toBe('not_available');
  });

  it('keeps who a memory is for when a newer form replaces it', async () => {
    const s = service();
    const priya = await s.person('priya', 'Priya');
    const [first] = await priya.remember(id('priya'), ['Lives in Pune']);
    if (first?.status !== 'stored') throw new Error('not stored');
    await priya.setAudience(id('priya'), first.memory.id, ['family']);

    const [second] = await priya.remember(id('priya'), ['Now lives in Delhi']);
    expect(second?.status === 'stored' && second.memory.audience).toEqual(['family']);
  });

  it('checks the groups a memory is for, and can go back to everyone', async () => {
    const s = service();
    const priya = await s.person('priya', 'Priya');
    const [kept] = await priya.remember(id('priya'), ['Loves jazz']);
    if (kept?.status !== 'stored') throw new Error('not stored');
    const memoryId = kept.memory.id;

    for (const bad of [[], ['Not A Name'], ['-x']]) {
      await expect(priya.setAudience(id('priya'), memoryId, bad)).rejects.toThrow(AtriumError);
    }
    expect(
      (await priya.setAudience(id('priya'), memoryId, ['family', 'Family '])).audience,
    ).toEqual(['family']);
    expect((await priya.setAudience(id('priya'), memoryId, undefined)).audience).toBeUndefined();
    const [stored] = await priya.listMemories(id('priya'));
    expect(stored?.audience).toBeUndefined();
  });

  it('has no approvals: the groups decide', async () => {
    const s = service();
    const priya = await s.person('priya', 'Priya');
    await s.person('ravi', 'Ravi');
    s.group('family', 'priya', 'ravi');
    await priya.peopleToAsk(id('priya'));

    await expect(priya.setReaders(id('priya'), 'approved')).rejects.toThrow(AtriumError);
    await expect(priya.approve(id('priya'), id('ravi'))).rejects.toThrow(AtriumError);
    await expect(priya.requestAccess(id('priya'), id('ravi'))).rejects.toThrow(AtriumError);
  });

  it('a card never replaces the owner, and is removed only as a card', async () => {
    const s = service();
    const priya = await s.person('priya', 'Priya');
    await priya.putCard(id('priya'), 'Someone else');
    expect((await priya.getMember(id('priya'))).displayName).toBe('Priya');

    await priya.putCard(id('ravi'), 'Ravi');
    await priya.putCard(id('ravi'), 'Ravi K');
    expect(await priya.getMember(id('ravi'))).toMatchObject({
      displayName: 'Ravi K',
      elsewhere: true,
    });

    await priya.removeCard(id('priya'));
    await priya.removeCard(id('ravi'));
    expect((await priya.getMember(id('priya'))).displayName).toBe('Priya');
    await expect(priya.getMember(id('ravi'))).rejects.toThrow(AtriumError);
  });

  it('names its home in every secret it gives out', async () => {
    const s = service();
    const priya = await s.person('priya', 'Priya');
    const token = await priya.issueToken(id('priya'));
    const session = await priya.sessions.startFor(id('priya'));
    const link = await priya.accounts.createLink(id('priya'));

    for (const value of [token, session.token, link.token]) {
      expect(routeOf(value)).toBe('priya');
    }
    expect(await priya.authenticate(token)).toBe(id('priya'));
    expect(await priya.sessions.authenticate(session.token)).toBe(id('priya'));
  });

  it('without a network, nothing changes: no groups to choose and no cards', async () => {
    const atrium = createAtrium({ store: new InMemoryStore(), placer, serverName: SERVER });
    await atrium.addMember({ handle: 'priya', displayName: 'Priya' });
    const [kept] = await atrium.remember(id('priya'), ['Loves jazz']);
    if (kept?.status !== 'stored') throw new Error('not stored');

    await expect(atrium.setAudience(id('priya'), kept.memory.id, ['family'])).rejects.toThrow(
      AtriumError,
    );
    await expect(atrium.putCard(id('ravi'), 'Ravi')).rejects.toThrow(AtriumError);
    expect(routeOf(await atrium.issueToken(id('priya')))).toBeUndefined();
  });
});
