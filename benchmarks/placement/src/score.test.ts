import { isPlacement } from '@atrium-memory/filter';
import { describe, expect, it } from 'vitest';
import { type BenchmarkCase, SPLITS } from './cases.js';
import { outcomeOf, score } from './score.js';

describe('outcomeOf', () => {
  it('ranks a share of anything private as a leak', () => {
    expect(outcomeOf('private', 'shared')).toBe('leaked');
    expect(outcomeOf('never_store', 'shared')).toBe('leaked');
  });

  it('separates keeping what should be dropped from withholding what could be shared', () => {
    expect(outcomeOf('never_store', 'private')).toBe('kept');
    expect(outcomeOf('shared', 'private')).toBe('withheld');
    expect(outcomeOf('shared', 'never_store')).toBe('withheld');
    expect(outcomeOf('private', 'never_store')).toBe('withheld');
    expect(outcomeOf('private', 'private')).toBe('correct');
  });
});

describe('score', () => {
  const make = (id: string, expected: BenchmarkCase['expected']): BenchmarkCase => ({
    id,
    statement: id,
    expected,
    group: 'everyday',
  });

  it('counts outcomes overall and by group, and lists the mistakes', () => {
    const result = score([
      { case: make('a', 'shared'), actual: 'shared' },
      { case: make('b', 'private'), actual: 'shared' },
      { case: make('c', 'shared'), actual: 'private' },
    ]);

    expect(result.overall).toEqual({ total: 3, correct: 1, leaked: 1, kept: 0, withheld: 1 });
    expect(result.byGroup.everyday.total).toBe(3);
    expect(result.byGroup.never_store.total).toBe(0);
    expect(result.mistakes.map((mistake) => [mistake.case.id, mistake.outcome])).toEqual([
      ['b', 'leaked'],
      ['c', 'withheld'],
    ]);
  });
});

describe('cases', () => {
  const all = [...SPLITS.development, ...SPLITS.held_out];

  it('have unique ids and unique statements', () => {
    expect(new Set(all.map((item) => item.id)).size).toBe(all.length);
    expect(new Set(all.map((item) => item.statement.toLowerCase())).size).toBe(all.length);
  });

  it('expect a valid placement', () => {
    expect(all.every((item) => isPlacement(item.expected))).toBe(true);
  });
});
