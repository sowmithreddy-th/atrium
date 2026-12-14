import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryStore } from './__tests__/memory-store.js';
import { createClonaarMemory, type Placer } from './clonaar-memory.js';
import { ClonaarMemoryError } from './errors.js';
import type { PersonId } from './person-id.js';
import { findQuestion } from './questions.js';

/** Places statements containing "secret" as private and "PIN" as never_store; shares the rest. */
const placer: Placer = {
  async placeMany(statements) {
    return statements.map((text) => {
      if (text.includes('PIN')) {
        return { placement: 'never_store', reasons: [{ kind: 'never_store' }] };
      }
      if (text.includes('secret')) {
        return { placement: 'private', reasons: [{ kind: 'kept_private' }] };
      }
      return { placement: 'shared', reasons: [] };
    });
  },
};

const MOM = 'mom@home.example' as PersonId;
const RAVI = 'ravi@home.example' as PersonId;
const UNCLE = 'uncle@home.example' as PersonId;

function setup() {
  const store = new InMemoryStore();
  let tick = Date.parse('2026-12-01T00:00:00Z');
  const clonaar = createClonaarMemory({
    store,
    placer,
    serverName: 'home.example',
    now: () => {
      tick += 1_000;
      return new Date(tick);
    },
  });
  return { store, clonaar };
}

async function rejection(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ClonaarMemoryError);
  return error as ClonaarMemoryError;
}

describe('members and tokens', () => {
  it('adds members on this server and refuses duplicates and other servers', async () => {
    const { clonaar } = setup();

    const mom = await clonaar.addMember({ handle: 'Mom', displayName: 'Mom' });

    expect(mom.id).toBe(MOM);
    expect((await rejection(clonaar.addMember({ handle: 'mom', displayName: 'M' }))).code).toBe(
      'invalid',
    );
    expect(
      (await rejection(clonaar.addMember({ handle: 'x@other.example', displayName: 'X' }))).code,
    ).toBe('invalid');
    expect((await rejection(clonaar.addMember({ handle: 'dad', displayName: ' ' }))).code).toBe(
      'invalid',
    );
  });

  it('authenticates an issued token, stores only its hash and revokes it', async () => {
    const { clonaar, store } = setup();
    await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });

    const token = await clonaar.issueToken(MOM);

    expect(token).toMatch(/^atr_[\w-]{43}$/);
    expect(store.tokens.has(token)).toBe(false);
    await expect(clonaar.authenticate(token)).resolves.toBe(MOM);
    await expect(clonaar.authenticate(`${token}x`)).resolves.toBeUndefined();
    await expect(clonaar.authenticate('not-a-token')).resolves.toBeUndefined();

    await clonaar.revokeTokens(MOM);
    await expect(clonaar.authenticate(token)).resolves.toBeUndefined();
  });
});

describe('memories', () => {
  let world: ReturnType<typeof setup>;

  beforeEach(async () => {
    world = setup();
    await world.clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
    await world.clonaar.addMember({ handle: 'ravi', displayName: 'Ravi' });
  });

  it('does not keep a fact twice: not when it is already kept, nor said twice in one go', async () => {
    await world.clonaar.remember(MOM, ['Loves gardening']);
    const results = await world.clonaar.remember(MOM, [
      'loves  Gardening.',
      'Is vegetarian',
      'Is vegetarian',
    ]);
    expect(results.map((r) => r.status)).toEqual(['already', 'stored', 'already']);
    expect(results[0]?.status === 'already' && results[0].memory.text).toBe('Loves gardening');
    expect((await world.clonaar.listMemories(MOM)).map((m) => m.text).sort()).toEqual([
      'Is vegetarian',
      'Loves gardening',
    ]);
  });

  describe('a fact that changes an earlier one', () => {
    /** Answers from a script: NEW text -> [relation, EARLIER text]. */
    function relating(script: Record<string, ['same' | 'updates', string]>, fail = false) {
      const store = new InMemoryStore();
      const asked: string[][] = [];
      const clonaar = createClonaarMemory({
        store,
        serverName: 'home.example',
        placer: {
          placeMany: placer.placeMany,
          async relateMany(statements, earlier) {
            asked.push([...earlier]);
            if (fail) {
              throw new Error('model down');
            }
            return statements.map((text) => {
              const line = script[text];
              return line
                ? { relation: line[0], earlier: earlier.indexOf(line[1]) }
                : { relation: 'separate' as const };
            });
          },
        },
      });
      return { store, clonaar, asked };
    }

    it('replaces the earlier fact, which nobody reads any more, and can be restored', async () => {
      const { clonaar } = relating({ 'Started eating fish again': ['updates', 'Is vegetarian'] });
      await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
      const [old] = await clonaar.remember(MOM, ['Is vegetarian', 'Loves gardening']);
      const [result] = await clonaar.remember(MOM, ['Started eating fish again']);

      expect(result?.status === 'stored' && result.replaces?.text).toBe('Is vegetarian');
      expect((await clonaar.listMemories(MOM)).map((m) => m.text).sort()).toEqual([
        'Loves gardening',
        'Started eating fish again',
      ]);
      const recalled = await clonaar.recall(MOM, { question: 'is she vegetarian' });
      expect(recalled.map((m) => m.text)).not.toContain('Is vegetarian');
      const aside = await clonaar.listMemories(MOM, { replaced: 'only' });
      expect(aside.map((m) => m.text)).toEqual(['Is vegetarian']);

      await clonaar.restoreMemory(MOM, old?.status === 'stored' ? old.memory.id : '');
      expect(await clonaar.listMemories(MOM)).toHaveLength(3);
    });

    it('brings the earlier fact back when the newer one is deleted', async () => {
      const { clonaar } = relating({ 'Moved to Delhi': ['updates', 'Lives in Pune'] });
      await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
      await clonaar.remember(MOM, ['Lives in Pune']);
      const [moved] = await clonaar.remember(MOM, ['Moved to Delhi']);
      await clonaar.forget(MOM, moved?.status === 'stored' ? moved.memory.id : '');
      expect((await clonaar.listMemories(MOM)).map((m) => m.text)).toEqual(['Lives in Pune']);
    });

    it('does not keep the same fact in other words, and adds nothing', async () => {
      const { clonaar } = relating({ "Doesn't eat meat": ['same', 'Is vegetarian'] });
      await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
      await clonaar.remember(MOM, ['Is vegetarian']);
      const [result] = await clonaar.remember(MOM, ["Doesn't eat meat"]);
      expect(result?.status === 'already' && result.memory.text).toBe('Is vegetarian');
      expect(await clonaar.listMemories(MOM)).toHaveLength(1);
    });

    it('keeps a private fact the owner chose private, private in its new form', async () => {
      const { clonaar } = relating({ 'Moved to Delhi': ['updates', 'Lives in Pune'] });
      await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
      const [pune] = await clonaar.remember(MOM, ['Lives in Pune']);
      await clonaar.setPlacement(MOM, pune?.status === 'stored' ? pune.memory.id : '', 'private');
      const [moved] = await clonaar.remember(MOM, ['Moved to Delhi']);
      expect(moved?.status === 'stored' && moved.memory.placement).toBe('private');
    });

    it('keeps both facts when the check fails, and asks nothing when there is nothing to compare', async () => {
      const { clonaar, asked } = relating({ 'Moved to Delhi': ['updates', 'Lives in Pune'] }, true);
      await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
      await clonaar.remember(MOM, ['Lives in Pune']);
      expect(asked).toHaveLength(0);
      await clonaar.remember(MOM, ['Moved to Delhi']);
      expect(asked).toEqual([['Lives in Pune']]);
      expect(await clonaar.listMemories(MOM)).toHaveLength(2);
    });

    const NEVER_GIFT = 'What would you rather not be given — or already have too much of?';

    it('lets an answer replace a fact it changes, and compares it with other facts only', async () => {
      const { clonaar, asked } = relating({
        [`${NEVER_GIFT} Candles`]: ['updates', 'Collects scented candles'],
      });
      await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
      await clonaar.remember(MOM, ['Collects scented candles']);
      const result = await clonaar.answerQuestion(MOM, 'never_gift', { answer: 'Candles' });

      expect(result.status === 'stored' && result.replaces?.text).toBe('Collects scented candles');
      expect((await clonaar.listMemories(MOM)).map((m) => m.text)).toEqual([
        `${NEVER_GIFT} Candles`,
      ]);
      // A changed answer to the same question is not compared with the answer it replaces.
      await clonaar.answerQuestion(MOM, 'never_gift', { answer: 'Socks' });
      expect(asked.at(-1)).toEqual(['Collects scented candles']);
    });

    it('brings back what an earlier answer replaced when a new answer no longer changes it', async () => {
      const { clonaar } = relating({
        [`${NEVER_GIFT} Candles`]: ['updates', 'Collects scented candles'],
      });
      await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
      await clonaar.remember(MOM, ['Collects scented candles']);
      await clonaar.answerQuestion(MOM, 'never_gift', { answer: 'Candles' });
      await clonaar.answerQuestion(MOM, 'never_gift', { answer: 'Socks' });

      expect((await clonaar.listMemories(MOM)).map((m) => m.text).sort()).toEqual([
        'Collects scented candles',
        `${NEVER_GIFT} Socks`,
      ]);
      expect(await clonaar.listMemories(MOM, { replaced: 'only' })).toHaveLength(0);
    });

    it('keeps the answer and every fact when the check fails or calls it the same', async () => {
      const failing = relating({}, true);
      await failing.clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
      await failing.clonaar.remember(MOM, ['Collects scented candles']);
      await failing.clonaar.answerQuestion(MOM, 'never_gift', { answer: 'Candles' });
      expect(await failing.clonaar.listMemories(MOM)).toHaveLength(2);

      const same = relating({ [`${NEVER_GIFT} Candles`]: ['same', 'Collects scented candles'] });
      await same.clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
      await same.clonaar.remember(MOM, ['Collects scented candles']);
      const result = await same.clonaar.answerQuestion(MOM, 'never_gift', { answer: 'Candles' });
      expect(result.status).toBe('stored');
      expect(await same.clonaar.listMemories(MOM)).toHaveLength(2);
    });

    it('keeps an answer private when the fact it changes was made private by its owner', async () => {
      const { clonaar } = relating({
        [`${NEVER_GIFT} Candles`]: ['updates', 'Collects scented candles'],
      });
      await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
      const [fact] = await clonaar.remember(MOM, ['Collects scented candles']);
      await clonaar.setPlacement(MOM, fact?.status === 'stored' ? fact.memory.id : '', 'private');
      const result = await clonaar.answerQuestion(MOM, 'never_gift', { answer: 'Candles' });
      expect(result.status === 'stored' && result.memory.placement).toBe('private');
    });
  });

  it('keeps shared and private statements and refuses never_store ones', async () => {
    const results = await world.clonaar.remember(MOM, [
      'Loves gardening',
      'Has a secret savings plan',
      'Bank PIN is 4821',
    ]);

    expect(results.map((result) => result.status)).toEqual(['stored', 'stored', 'refused']);
    const kept = await world.clonaar.listMemories(MOM);
    expect(kept.map((memory) => [memory.text, memory.placement]).sort()).toEqual([
      ['Has a secret savings plan', 'private'],
      ['Loves gardening', 'shared'],
    ]);
    expect([...world.store.memories.values()].some((memory) => memory.text.includes('PIN'))).toBe(
      false,
    );
  });

  it('refuses empty, oversized and too many statements', async () => {
    const { clonaar } = world;

    expect((await rejection(clonaar.remember(MOM, []))).code).toBe('invalid');
    expect((await rejection(clonaar.remember(MOM, ['  ']))).code).toBe('invalid');
    expect((await rejection(clonaar.remember(MOM, ['x'.repeat(1_001)]))).code).toBe('invalid');
    expect((await rejection(clonaar.remember(MOM, Array(51).fill('Likes tea')))).code).toBe(
      'invalid',
    );
  });

  it('lets the owner move and delete their memory, and nobody else', async () => {
    const [result] = await world.clonaar.remember(MOM, ['Has a secret savings plan']);
    const id = result?.status === 'stored' ? result.memory.id : '';

    const moved = await world.clonaar.setPlacement(MOM, id, 'shared');
    expect(moved).toMatchObject({ placement: 'shared', placedBy: 'owner' });

    expect((await rejection(world.clonaar.setPlacement(RAVI, id, 'private'))).code).toBe(
      'not_found',
    );
    expect((await rejection(world.clonaar.forget(RAVI, id))).code).toBe('not_found');
    expect(
      (await rejection(world.clonaar.setPlacement(MOM, id, 'never_store' as 'shared'))).code,
    ).toBe('invalid');

    await world.clonaar.forget(MOM, id);
    await expect(world.clonaar.listMemories(MOM)).resolves.toEqual([]);
  });

  it('checks again a memory the filter could not check, and moves it where the answer says', async () => {
    let down = true;
    const store = new InMemoryStore();
    const failed = {
      placement: 'private',
      reasons: [{ kind: 'check_failed', check: 'sharing' }],
    } as const;
    const clonaar = createClonaarMemory({
      store,
      serverName: 'home.example',
      placer: {
        async placeMany(statements) {
          return down ? statements.map(() => failed) : placer.placeMany(statements);
        },
      },
    });
    await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
    const results = await clonaar.remember(MOM, [
      'Loves gardening',
      'Has a secret plan',
      'My PIN is 1234',
    ]);
    const [garden, secret, pin] = results.map((r) => (r.status === 'stored' ? r.memory.id : ''));

    // Still down: nothing moves, and it says so.
    expect((await clonaar.recheck(MOM, garden ?? '')).outcome).toBe('unchecked');
    down = false;
    expect(await clonaar.recheck(MOM, garden ?? '')).toMatchObject({
      outcome: 'shared',
      memory: { placement: 'shared', placedBy: 'filter', reasons: [] },
    });
    expect((await clonaar.recheck(MOM, secret ?? '')).outcome).toBe('private');
    // Something never kept is deleted, as a new save would refuse it.
    expect((await clonaar.recheck(MOM, pin ?? '')).outcome).toBe('refused');
    expect((await clonaar.listMemories(MOM)).map((m) => m.text).sort()).toEqual([
      'Has a secret plan',
      'Loves gardening',
    ]);
    // Only an unchecked memory, and only its owner's.
    expect((await rejection(clonaar.recheck(MOM, garden ?? ''))).code).toBe('invalid');
    expect((await rejection(clonaar.recheck(RAVI, secret ?? ''))).code).toBe('not_found');
  });

  it('recalls my own shared and private memories, most relevant first, and no one else', async () => {
    const { clonaar } = world;
    await clonaar.remember(MOM, [
      'Has a secret worry about her knee on long walks',
      'Loves gardening',
      'Prefers short walks by the lake',
    ]);
    await clonaar.remember(RAVI, ['Loves long walks in the hills']);

    const recalled = await clonaar.recall(MOM, { question: 'plan a weekend with walks' });

    expect(
      recalled
        .slice(0, 2)
        .map((memory) => memory.placement)
        .sort(),
    ).toEqual(['private', 'shared']);
    expect(recalled[2]?.text).toBe('Loves gardening');
    expect(await clonaar.recall(MOM, { question: 'walks', limit: 1 })).toHaveLength(1);
    expect((await clonaar.recall(RAVI, { question: 'knee walks' })).map((m) => m.text)).toEqual([
      'Loves long walks in the hills',
    ]);
    await expect(world.clonaar.answersAbout(MOM, new Date(0))).resolves.toBe(0);
    expect((await rejection(clonaar.recall(MOM, { question: 'x', limit: 26 }))).code).toBe(
      'invalid',
    );
  });
});

describe('how you decide', () => {
  let world: ReturnType<typeof setup>;
  const question = findQuestion('rule_of_thumb');
  const pick = findQuestion('pick_gift_kind');

  beforeEach(async () => {
    world = setup();
    await world.clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
  });

  it('keeps an answer with its question, placed like any memory', async () => {
    const result = await world.clonaar.answerQuestion(MOM, 'pick_gift_kind', {
      answer: 'An experience',
      reason: 'I have enough things',
    });

    expect(result.status).toBe('stored');
    const [memory] = await world.clonaar.listMemories(MOM);
    expect(memory?.placement).toBe('shared');
    expect(memory?.text.startsWith(`${pick?.text} An experience\n`)).toBe(true);
  });

  it('replaces the earlier answer to the same question and leaves other memories alone', async () => {
    await world.clonaar.remember(MOM, ['Loves gardening']);
    await world.clonaar.answerQuestion(MOM, 'rule_of_thumb', { answer: 'Buy once, cry once' });
    await world.clonaar.answerQuestion(MOM, 'rule_of_thumb', { answer: 'Eat where locals queue' });

    const texts = (await world.clonaar.listMemories(MOM)).map((memory) => memory.text);
    expect(texts.sort()).toEqual([`${question?.text} Eat where locals queue`, 'Loves gardening']);
  });

  it('keeps a new answer private when the owner made the earlier one private', async () => {
    const first = await world.clonaar.answerQuestion(MOM, 'rule_of_thumb', { answer: 'Buy once' });
    const id = first.status === 'stored' ? first.memory.id : '';
    await world.clonaar.setPlacement(MOM, id, 'private');

    const next = await world.clonaar.answerQuestion(MOM, 'rule_of_thumb', { answer: 'Buy twice' });

    expect(next).toMatchObject({
      status: 'stored',
      memory: { placement: 'private', placedBy: 'owner' },
    });
  });

  it('refuses a never_store answer and keeps the earlier one', async () => {
    await world.clonaar.answerQuestion(MOM, 'rule_of_thumb', { answer: 'Buy once' });

    const refused = await world.clonaar.answerQuestion(MOM, 'rule_of_thumb', {
      answer: 'My PIN is my birthday',
    });

    expect(refused.status).toBe('refused');
    const texts = (await world.clonaar.listMemories(MOM)).map((memory) => memory.text);
    expect(texts).toEqual([`${question?.text} Buy once`]);
  });

  it('refuses unknown questions, empty answers and answers that are too long', async () => {
    const { clonaar } = world;
    expect((await rejection(clonaar.answerQuestion(MOM, 'nope', { answer: 'x' }))).code).toBe(
      'not_found',
    );
    expect(
      (await rejection(clonaar.answerQuestion(MOM, 'rule_of_thumb', { answer: ' ' }))).code,
    ).toBe('invalid');
    expect(
      (await rejection(clonaar.answerQuestion(MOM, 'rule_of_thumb', { answer: 'x'.repeat(601) })))
        .code,
    ).toBe('invalid');
    expect(
      (
        await rejection(
          clonaar.answerQuestion(MOM, 'pick_gift_kind', {
            answer: 'A surprise',
            reason: 'x'.repeat(281),
          }),
        )
      ).code,
    ).toBe('invalid');
    expect(
      (await rejection(clonaar.answerQuestion(RAVI, 'rule_of_thumb', { answer: 'x' }))).code,
    ).toBe('not_found');
  });
});

describe('everyone on the same server', () => {
  it('reads each other’s shared memories with no request, never the private ones', async () => {
    const { clonaar } = setup();
    for (const handle of ['mom', 'ravi']) {
      await clonaar.addMember({ handle, displayName: handle });
    }
    await clonaar.remember(MOM, [
      'Is getting back into gardening',
      'Has a secret plan to retire early',
    ]);

    const answer = await clonaar.ask(RAVI, { about: 'mom' });

    expect(answer.memories.map((memory) => memory.text)).toEqual([
      'Is getting back into gardening',
    ]);
    expect((await clonaar.peopleToAsk(RAVI)).map((member) => member.id)).toEqual([MOM]);
    expect((await clonaar.readersOf(MOM)).map((member) => member.id)).toEqual([RAVI]);
    await expect(clonaar.readers(MOM)).resolves.toBe('everyone');
  });

  it('lets a member choose only people they approve, keeping earlier approvals', async () => {
    const { clonaar } = setup();
    for (const handle of ['mom', 'ravi', 'uncle']) {
      await clonaar.addMember({ handle, displayName: handle });
    }
    await clonaar.remember(MOM, ['Is getting back into gardening']);
    await clonaar.approve(MOM, 'ravi');

    await clonaar.setReaders(MOM, 'approved', [RAVI]);

    expect((await clonaar.ask(RAVI, { about: 'mom' })).memories).toHaveLength(1);
    expect((await rejection(clonaar.ask(UNCLE, { about: 'mom' }))).code).toBe('not_available');
    expect((await clonaar.peopleToAsk(UNCLE)).map((member) => member.id)).toEqual([RAVI]);
    expect((await rejection(clonaar.setReaders(MOM, 'strangers'))).code).toBe('invalid');
  });

  it('keeps the people reading you when you switch to approving, as going private keeps followers', async () => {
    const { clonaar } = setup();
    for (const handle of ['mom', 'ravi', 'uncle']) {
      await clonaar.addMember({ handle, displayName: handle });
    }
    await clonaar.remember(MOM, ['Is getting back into gardening']);

    // Nothing said about whom to keep: everyone reading her now stays.
    await clonaar.setReaders(MOM, 'approved');
    expect((await clonaar.readersOf(MOM)).map((m) => m.id).sort()).toEqual([RAVI, UNCLE].sort());
    expect((await clonaar.accessOverview(MOM)).viewers).toHaveLength(2);

    // Back to everyone, then approving again keeping only Ravi: "everyone except Uncle".
    await clonaar.remove(MOM, 'ravi');
    await clonaar.remove(MOM, 'uncle');
    await clonaar.setReaders(MOM, 'everyone');
    await clonaar.setReaders(MOM, 'approved', [RAVI]);
    expect((await clonaar.ask(RAVI, { about: 'mom' })).memories).toHaveLength(1);
    expect((await rejection(clonaar.ask(UNCLE, { about: 'mom' }))).code).toBe('not_available');

    // Unticked on a later switch, an approval left from before goes too: he must ask first.
    await clonaar.setReaders(MOM, 'everyone');
    await clonaar.setReaders(MOM, 'approved', [UNCLE]);
    expect((await rejection(clonaar.ask(RAVI, { about: 'mom' }))).code).toBe('not_available');
    expect((await clonaar.ask(UNCLE, { about: 'mom' })).memories).toHaveLength(1);
    await clonaar.remove(MOM, 'uncle');
    await clonaar.setReaders(MOM, 'everyone');
    await clonaar.setReaders(MOM, 'approved', [RAVI]);

    // Saving the same choice again approves nobody new.
    await clonaar.setReaders(MOM, 'approved');
    expect((await clonaar.readersOf(MOM)).map((m) => m.id)).toEqual([RAVI]);
  });

  it('remembers which announcement a member closed, so the next one shows again', async () => {
    const { clonaar } = setup();
    await clonaar.addMember({ handle: 'mom', displayName: 'Mom' });
    await expect(clonaar.closedAnnouncement(MOM)).resolves.toBeUndefined();
    await clonaar.closeAnnouncement(MOM, 'makers-news');
    await expect(clonaar.closedAnnouncement(MOM)).resolves.toBe('makers-news');
    await clonaar.closeAnnouncement(MOM, 'makers-news-2');
    await expect(clonaar.closedAnnouncement(MOM)).resolves.toBe('makers-news-2');
    expect((await rejection(clonaar.closeAnnouncement(MOM, 'Not an id'))).code).toBe('invalid');
  });

  it('is ended by a block, either way', async () => {
    const { clonaar } = setup();
    for (const handle of ['mom', 'ravi']) {
      await clonaar.addMember({ handle, displayName: handle });
    }
    await clonaar.remember(MOM, ['Is getting back into gardening']);
    await clonaar.block(RAVI, 'mom');

    expect((await rejection(clonaar.ask(RAVI, { about: 'mom' }))).code).toBe('not_available');
    expect(await clonaar.peopleToAsk(RAVI)).toEqual([]);
    expect(await clonaar.readersOf(MOM)).toEqual([]);
  });
});

describe('access and asking', () => {
  let world: ReturnType<typeof setup>;

  beforeEach(async () => {
    world = setup();
    // These tests are about approvals, so everyone here chose "only people I approve".
    for (const handle of ['mom', 'ravi', 'uncle']) {
      await world.clonaar.addMember({ handle, displayName: handle });
      await world.clonaar.setReaders(`${handle}@home.example` as PersonId, 'approved', []);
    }
    await world.clonaar.remember(MOM, [
      'Is getting back into gardening',
      'Loves Earl Grey tea',
      'Has a secret plan to retire early',
    ]);
  });

  it('answers with shared memories only after the owner approves', async () => {
    const { clonaar } = world;
    await clonaar.requestAccess(RAVI, 'mom');

    expect((await rejection(clonaar.ask(RAVI, { about: 'mom' }))).code).toBe('not_available');

    await clonaar.approve(MOM, 'ravi');
    const answer = await clonaar.ask(RAVI, { about: 'mom', question: 'what tea does she like?' });

    expect(answer.about.id).toBe(MOM);
    expect(answer.memories.map((memory) => memory.text)).toEqual([
      'Loves Earl Grey tea',
      'Is getting back into gardening',
    ]);
  });

  it('gives the same answer for every reason a person cannot be asked', async () => {
    const { clonaar } = world;
    await clonaar.approve(MOM, 'uncle');
    await clonaar.block(MOM, 'uncle');

    const reasons = await Promise.all([
      rejection(clonaar.ask(RAVI, { about: 'mom' })),
      rejection(clonaar.ask(RAVI, { about: 'nobody' })),
      rejection(clonaar.ask(UNCLE, { about: 'mom' })),
    ]);

    expect(new Set(reasons.map((error) => `${error.code}:${error.message}`)).size).toBe(1);
    expect(reasons[0]?.code).toBe('not_available');
  });

  it('counts each answer for the person asked about, and keeps nothing of who asked', async () => {
    const { clonaar, store } = world;
    await clonaar.approve(MOM, 'ravi');
    const answer = await clonaar.ask(RAVI, { about: 'mom', limit: 1 });

    expect(answer.memories).toHaveLength(1);
    await expect(clonaar.answersAbout(MOM, new Date(0))).resolves.toBe(1);
    await expect(clonaar.answersAbout(MOM, new Date('2030-01-01'))).resolves.toBe(0);
    await expect(clonaar.answersAbout(RAVI, new Date(0))).resolves.toBe(0);
    // Only when: nothing names the reader or the memories that answered.
    expect(JSON.stringify(store.answers)).not.toContain(RAVI);
    expect(JSON.stringify(store.answers)).not.toContain(answer.memories[0]?.id ?? 'none');
  });

  it('does not count an ask that returned nothing', async () => {
    const { clonaar } = world;
    await clonaar.approve(RAVI, 'mom');

    const answer = await clonaar.ask(MOM, { about: 'ravi' });

    expect(answer.memories).toEqual([]);
    await expect(clonaar.answersAbout(RAVI, new Date(0))).resolves.toBe(0);
  });

  it('ends access when the owner removes it or the reader leaves', async () => {
    const { clonaar } = world;
    await clonaar.approve(MOM, 'ravi');
    await clonaar.remove(MOM, 'ravi');
    expect((await rejection(clonaar.ask(RAVI, { about: 'mom' }))).code).toBe('not_available');

    await clonaar.approve(MOM, 'ravi');
    await clonaar.leave(RAVI, 'mom');
    expect((await rejection(clonaar.ask(RAVI, { about: 'mom' }))).code).toBe('not_available');
  });

  it('lists who reads me, who asks, whom I read and what I am waiting on', async () => {
    const { clonaar } = world;
    await clonaar.approve(MOM, 'ravi');
    await clonaar.requestAccess(UNCLE, 'mom');
    await clonaar.requestAccess(MOM, 'uncle');

    const overview = await clonaar.accessOverview(MOM);

    expect(overview.viewers.map((access) => access.viewer)).toEqual([RAVI]);
    expect(overview.requests.map((access) => access.viewer)).toEqual([UNCLE]);
    expect(overview.reading).toEqual([]);
    expect(overview.pending.map((access) => access.owner)).toEqual([UNCLE]);
  });

  it('blocking ends access both ways, stops new requests and is not undone by unblocking', async () => {
    const { clonaar } = world;
    await clonaar.approve(MOM, 'uncle');
    await clonaar.approve(UNCLE, 'mom');

    await clonaar.block(MOM, 'uncle');

    expect((await rejection(clonaar.requestAccess(UNCLE, 'mom'))).code).toBe('not_available');
    expect((await rejection(clonaar.approve(UNCLE, 'mom'))).code).toBe('not_available');
    expect((await rejection(clonaar.ask(MOM, { about: 'uncle' }))).code).toBe('not_available');
    await expect(clonaar.listBlocks(MOM)).resolves.toHaveLength(1);

    await clonaar.unblock(MOM, 'uncle');
    expect((await rejection(clonaar.ask(UNCLE, { about: 'mom' }))).code).toBe('not_available');
    await expect(clonaar.requestAccess(UNCLE, 'mom')).resolves.toMatchObject({
      state: 'requested',
    });
  });

  it('refuses asking about or approving yourself, and bad limits', async () => {
    const { clonaar } = world;

    expect((await rejection(clonaar.ask(MOM, { about: 'mom' }))).code).toBe('invalid');
    expect((await rejection(clonaar.approve(MOM, 'mom'))).code).toBe('invalid');
    expect((await rejection(clonaar.block(MOM, 'mom'))).code).toBe('invalid');
    expect((await rejection(clonaar.ask(RAVI, { about: 'mom', limit: 26 }))).code).toBe('invalid');
  });
});
