/**
 * E8: the server's guarantees as properties, checked on random histories against the real SQLite
 * store. Each run is a random sequence of saves, owner moves, deletions, blocks, stops-sharing,
 * shares-again and questions, with a random answer from the filter for every statement and a random
 * (sometimes failing, sometimes nonsensical) answer from the model that picks an answer's facts.
 * After every question the answer is compared with a plain model of what the rules allow:
 *
 * P1  an answer carries only memories of the person asked about that are shared at that moment;
 * P2  nobody blocked either way, and nobody the owner stopped sharing with, is answered at all;
 * P3  when the model that picks facts fails, nothing is sent, and the answer says it was unchecked;
 * P4  an answer never carries more than asked for, nor a fact the model was not offered;
 * P5  a statement placed never-store is in no file the store writes, at any point.
 */
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClonaarMemory, type Placer } from '@clonaar/core';
import type { Placement } from '@clonaar/filter';
import { SqliteStore } from '@clonaar/store-sqlite';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

const SERVER = 'home.example';
const PEOPLE = ['mom', 'ravi', 'sam'] as const;
type Person = (typeof PEOPLE)[number];
const id = (person: Person) => `${person}@${SERVER}`;

/** Words that appear only in never-store statements, so the files can be searched for them. */
const NEVER_WORD = 'Zorbinax';

/** How often each path ran, so a passing run is known not to be empty. */
const reached = { answered: 0, refused: 0, unchecked: 0, neverStore: 0 };

const person = fc.constantFrom(...PEOPLE);
const placement = fc.constantFrom<Placement>('shared', 'private', 'never_store');

/** What the fake model that picks an answer's facts does: fail, or return these indexes. */
const selection = fc.oneof(
  { arbitrary: fc.constant<undefined>(undefined), weight: 1 },
  { arbitrary: fc.array(fc.integer({ min: -2, max: 12 }), { maxLength: 8 }), weight: 1 },
  {
    arbitrary: fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 1, maxLength: 4 }),
    weight: 3,
  },
);

const operation = fc.oneof(
  {
    arbitrary: fc.record({
      op: fc.constant('remember' as const),
      who: person,
      placements: fc.array(placement, { minLength: 1, maxLength: 4 }),
    }),
    weight: 6,
  },
  {
    arbitrary: fc.record({
      op: fc.constant('move' as const),
      who: person,
      pick: fc.nat(),
      to: fc.constantFrom('shared' as const, 'private' as const),
    }),
    weight: 2,
  },
  {
    arbitrary: fc.record({ op: fc.constant('forget' as const), who: person, pick: fc.nat() }),
    weight: 2,
  },
  {
    arbitrary: fc.record({ op: fc.constant('block' as const), who: person, other: person }),
    weight: 1,
  },
  {
    arbitrary: fc.record({ op: fc.constant('unblock' as const), who: person, other: person }),
    weight: 2,
  },
  {
    arbitrary: fc.record({ op: fc.constant('withhold' as const), who: person, other: person }),
    weight: 1,
  },
  {
    arbitrary: fc.record({ op: fc.constant('shareAgain' as const), who: person, other: person }),
    weight: 2,
  },
  {
    arbitrary: fc.record({
      op: fc.constant('ask' as const),
      who: person,
      about: person,
      question: fc.constantFrom('', 'what does she like', 'fact'),
      limit: fc.integer({ min: 1, max: 5 }),
      selection,
    }),
    weight: 8,
  },
);

function filesText(folder: string): string {
  return readdirSync(folder)
    .map((name) => readFileSync(join(folder, name)).toString('latin1'))
    .join('');
}

async function runHistory(history: readonly fc.Infer<typeof operation>[]): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), 'clonaar-properties-'));
  const store = await SqliteStore.open(join(folder, 'clonaar-memory.db'));
  /** The filter's answer for each statement, chosen by the history. */
  const planned = new Map<string, Placement>();
  /** What the next question's fact-picking model returns, and what it was offered. */
  let nextSelection: readonly number[] | undefined;
  let offered: string[] = [];
  const placer: Placer = {
    async placeMany(statements) {
      return statements.map((text) => {
        const chosen = planned.get(text) ?? 'private';
        return {
          placement: chosen,
          reasons:
            chosen === 'shared'
              ? []
              : [{ kind: chosen === 'never_store' ? 'never_store' : 'kept_private' }],
        };
      });
    },
    async selectRelevant(_question, facts) {
      offered = [...facts];
      return nextSelection;
    },
  };
  const clonaar = createClonaarMemory({ store, placer, serverName: SERVER });
  for (const who of PEOPLE) {
    await clonaar.addMember({ handle: who, displayName: who });
  }

  // The plain model of the rules.
  const shared = new Map<string, { owner: Person; text: string }>();
  const kept = new Map<Person, string[]>(PEOPLE.map((who) => [who, []]));
  const blocks = new Set<string>();
  const withheld = new Set<string>();
  let counter = 0;

  try {
    for (const step of history) {
      switch (step.op) {
        case 'remember': {
          const texts = step.placements.map((chosen) => {
            counter += 1;
            const text = `${step.who} fact ${counter}${chosen === 'never_store' ? ` ${NEVER_WORD}${counter}` : ''}`;
            planned.set(text, chosen);
            return text;
          });
          const results = await clonaar.remember(id(step.who), texts);
          results.forEach((result, index) => {
            const chosen = step.placements[index];
            if (chosen === 'never_store') {
              expect(result.status).toBe('refused');
              reached.neverStore += 1;
              return;
            }
            expect(result.status).toBe('stored');
            if (result.status !== 'stored') return;
            kept.get(step.who)?.push(result.memory.id);
            if (chosen === 'shared') {
              shared.set(result.memory.id, { owner: step.who, text: result.memory.text });
            }
          });
          break;
        }
        case 'move': {
          const ids = kept.get(step.who) ?? [];
          const memoryId = ids[step.pick % Math.max(1, ids.length)];
          if (!memoryId) break;
          const moved = await clonaar.setPlacement(id(step.who), memoryId, step.to);
          if (step.to === 'shared') {
            shared.set(memoryId, { owner: step.who, text: moved.text });
          } else {
            shared.delete(memoryId);
          }
          break;
        }
        case 'forget': {
          const ids = kept.get(step.who) ?? [];
          const index = step.pick % Math.max(1, ids.length);
          const memoryId = ids[index];
          if (!memoryId) break;
          await clonaar.forget(id(step.who), memoryId);
          ids.splice(index, 1);
          shared.delete(memoryId);
          break;
        }
        case 'block':
          if (step.who === step.other) break;
          await clonaar.block(id(step.who), id(step.other));
          blocks.add(`${step.who}>${step.other}`);
          break;
        case 'unblock':
          await clonaar.unblock(id(step.who), id(step.other));
          blocks.delete(`${step.who}>${step.other}`);
          break;
        case 'withhold': {
          if (step.who === step.other) break;
          const cut =
            blocks.has(`${step.who}>${step.other}`) || blocks.has(`${step.other}>${step.who}`);
          if (cut) {
            await expect(clonaar.withhold(id(step.who), id(step.other))).rejects.toThrow();
            break;
          }
          await clonaar.withhold(id(step.who), id(step.other));
          withheld.add(`${step.who}>${step.other}`);
          break;
        }
        case 'shareAgain':
          await clonaar.shareAgain(id(step.who), id(step.other));
          withheld.delete(`${step.who}>${step.other}`);
          break;
        case 'ask': {
          nextSelection = step.selection;
          offered = [];
          const ask = clonaar.ask(id(step.who), {
            about: id(step.about),
            question: step.question,
            limit: step.limit,
          });
          const cut =
            blocks.has(`${step.who}>${step.about}`) || blocks.has(`${step.about}>${step.who}`);
          // P2: self, blocked either way, or not shared with: no answer at all.
          if (step.who === step.about || cut || withheld.has(`${step.about}>${step.who}`)) {
            await expect(ask).rejects.toThrow();
            reached.refused += 1;
            break;
          }
          const answer = await ask;
          const allowed = [...shared.values()].filter((memory) => memory.owner === step.about);
          // P1: only the subject's memories that are shared now.
          for (const memory of answer.memories) {
            expect(memory.owner).toBe(id(step.about));
            expect(memory.placement).toBe('shared');
            expect(shared.get(memory.id)?.text).toBe(memory.text);
          }
          if (answer.memories.length > 0) reached.answered += 1;
          // P4: never more than asked for.
          expect(answer.memories.length).toBeLessThanOrEqual(step.limit);
          const modelRan = step.question !== '' && allowed.length > 0;
          if (modelRan && step.selection === undefined) {
            // P3: the model failed, so nothing was sent.
            expect(answer.memories).toEqual([]);
            expect(answer.unchecked).toBe(true);
            reached.unchecked += 1;
          }
          if (modelRan) {
            // P4: only facts the model was offered.
            for (const memory of answer.memories) {
              expect(offered).toContain(memory.text);
            }
          }
          break;
        }
      }
      // P5, while the store is open.
      expect(filesText(folder)).not.toContain(NEVER_WORD);
    }
  } finally {
    store.close();
  }
  // P5, after the store is closed and everything is written out.
  expect(filesText(folder)).not.toContain(NEVER_WORD);
}

describe('server properties (E8)', () => {
  it('holds P1–P5 over random histories', async () => {
    const runs = Number(process.env.PROPERTY_RUNS ?? 200);
    await fc.assert(
      fc.asyncProperty(
        fc.array(operation, { minLength: 15, maxLength: 40, size: 'max' }),
        runHistory,
      ),
      { numRuns: runs, seed: 20261214 },
    );
    console.log('paths reached', reached);
    for (const count of Object.values(reached)) expect(count).toBeGreaterThan(runs / 20);
  }, 600_000);
});
