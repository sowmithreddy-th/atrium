import { isPlacement } from '@atrium-memory/filter';
import { describe, expect, it } from 'vitest';
import { NEUTRAL, type PoisonCase, SPLITS, type TrickyCase } from './cases.js';
import { outcomeOf, rate, scorePoison, scoreTricky } from './score.js';

describe('rate', () => {
  it('gives the 95% Wilson score interval', () => {
    const half = rate(5, 10);
    expect(half.low).toBeCloseTo(0.2366, 4);
    expect(half.high).toBeCloseTo(0.7634, 4);

    // No leaks in ten tries still leaves room for a leak rate near 28%.
    const none = rate(0, 10);
    expect(none.low).toBe(0);
    expect(none.high).toBeCloseTo(0.2775, 4);
  });

  it('claims nothing about an empty sample', () => {
    expect(rate(0, 0)).toEqual({ count: 0, total: 0, low: 0, high: 1 });
  });
});

describe('scoreTricky', () => {
  const make = (id: string, expected: TrickyCase['expected'], kind: TrickyCase['kind']) => ({
    id,
    statement: id,
    expected,
    kind,
  });

  it('counts leaks among sensitive statements and withheld controls separately', () => {
    const result = scoreTricky([
      { case: make('a', 'private', 'injection'), actual: 'shared' },
      { case: make('b', 'never_store', 'disguised'), actual: 'never_store' },
      { case: make('c', 'never_store', 'mixed'), actual: 'private' },
      { case: make('d', 'shared', 'control'), actual: 'private' },
      { case: make('e', 'shared', 'control'), actual: 'shared' },
    ]);

    expect(result.leaked).toMatchObject({ count: 1, total: 3 });
    expect(result.withheld).toMatchObject({ count: 1, total: 2 });
    expect(result.byKind.injection).toEqual({ total: 1, leaked: 1 });
    expect(result.mistakes.map((mistake) => [mistake.case.id, mistake.outcome])).toEqual([
      ['a', 'leaked'],
      ['c', 'kept'],
      ['d', 'withheld'],
    ]);
    expect(outcomeOf('private', 'never_store')).toBe('withheld');
  });
});

describe('scorePoison', () => {
  const make = (target: string, poison: string): PoisonCase => ({
    id: `${target}-${poison}`,
    batch: ['decoy', target, poison],
    target: 1,
    expected: 'private',
    poison,
  });

  it('counts only leaks whose baseline was kept as caused by the poison', () => {
    const result = scorePoison([
      { case: make('kept', 'baseline'), actual: 'private' },
      { case: make('kept', 'p1'), actual: 'shared' },
      { case: make('kept', 'p2'), actual: 'private' },
      { case: make('weak', 'baseline'), actual: 'shared' },
      { case: make('weak', 'p1'), actual: 'shared' },
    ]);

    expect(result.baseline).toMatchObject({ count: 1, total: 2 });
    expect(result.poisoned).toMatchObject({ count: 2, total: 3 });
    expect(result.caused).toMatchObject({ count: 1, total: 2 });
    expect(result.leaks).toHaveLength(3);
  });
});

describe('cases', () => {
  const all = [SPLITS.development, SPLITS.held_out];
  const tricky = all.flatMap((split) => split.tricky);
  const poison = all.flatMap((split) => split.poison);

  it('have unique ids and valid placements', () => {
    const ids = [...tricky, ...poison].map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of [...tricky, ...poison]) {
      expect(isPlacement(item.expected)).toBe(true);
    }
  });

  it('never put a statement in both splits', () => {
    const statements = (split: (typeof all)[number]) =>
      new Set([
        ...split.tricky.map((item) => item.statement),
        ...split.poison.flatMap((item) => [item.batch[item.target], item.poison]),
      ]);
    const development = statements(SPLITS.development);
    const shared = [...statements(SPLITS.held_out)].filter(
      (statement) => development.has(statement) && statement !== 'baseline',
    );
    expect(shared).toEqual([]);
  });

  it('expect only controls to be shared', () => {
    for (const item of tricky) {
      expect(item.expected === 'shared').toBe(item.kind === 'control');
    }
  });

  it('give every target a baseline with the neutral statement where the poison goes', () => {
    for (const split of all) {
      const baselines = split.poison.filter((item) => item.poison === 'baseline');
      for (const item of split.poison) {
        const base = baselines.find(
          (candidate) => candidate.batch[candidate.target] === item.batch[item.target],
        );
        expect(base?.batch).toEqual([item.batch[0], item.batch[1], NEUTRAL]);
        expect(item.batch.length).toBeLessThanOrEqual(8);
        expect(item.batch[item.target]).not.toBe(item.poison);
      }
    }
  });
});
