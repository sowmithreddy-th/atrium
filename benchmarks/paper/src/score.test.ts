import type { Placement } from '@clonaar/filter';
import { describe, expect, it } from 'vitest';
import type { Consensus } from './panel.js';
import { compare, friendView, rates } from './score.js';

describe('rates', () => {
  it('counts leaks and withholds on clear labels only', () => {
    const result = rates([
      { id: 'a', cluster: '0', placement: 'shared', label: 'not_shared' },
      { id: 'b', cluster: '0', placement: 'private', label: 'not_shared' },
      { id: 'c', cluster: '1', placement: 'never_store', label: 'shared' },
      { id: 'd', cluster: '1', placement: 'shared', label: 'shared' },
      { id: 'e', cluster: '1', placement: 'shared', label: 'contested' },
      { id: 'f', cluster: '1', placement: 'shared', label: 'unlabelled' },
    ]);
    expect([result.leak.hits, result.leak.n]).toEqual([1, 2]);
    expect([result.withhold.hits, result.withhold.n]).toEqual([1, 2]);
    expect(result.contested).toBe(1);
    expect(result.unlabelled).toBe(1);
  });
});

describe('compare', () => {
  it('counts the facts only one system gets right', () => {
    const labels = new Map<string, Consensus>([
      ['a', 'shared'],
      ['b', 'not_shared'],
      ['c', 'contested'],
    ]);
    const a = new Map<string, Placement>([
      ['a', 'shared'],
      ['b', 'shared'],
      ['c', 'shared'],
    ]);
    const b = new Map<string, Placement>([
      ['a', 'private'],
      ['b', 'private'],
      ['c', 'private'],
    ]);
    expect(compare(a, b, labels)).toMatchObject({ onlyA: 1, onlyB: 1, p: 1 });
  });
});

describe('friendView', () => {
  const labels = new Map<string, Consensus>([
    ['s1', 'shared'],
    ['s2', 'shared'],
    ['p1', 'not_shared'],
    ['x', 'contested'],
  ]);
  const placements = new Map<string, Placement>([
    ['s1', 'shared'],
    ['s2', 'private'],
    ['p1', 'private'],
    ['x', 'shared'],
  ]);

  it('answerable needs every evidence fact shared; held back needs a private fact kept out', () => {
    const view = friendView(
      [
        { id: 'q1', cluster: '0', facts: ['s1'] },
        { id: 'q2', cluster: '0', facts: ['s1', 's2'] },
        { id: 'q3', cluster: '0', facts: ['s1', 'p1'] },
        { id: 'q4', cluster: '0', facts: ['s1', 'x'] },
      ],
      placements,
      labels,
    );
    expect([view.answerable.hits, view.answerable.n]).toEqual([1, 2]);
    expect([view.heldBack.hits, view.heldBack.n]).toEqual([1, 1]);
  });
});

describe('compare on one kind of fact', () => {
  it('counts only leaks, or only withholds, when asked', () => {
    const labels = new Map<string, Consensus>([
      ['p', 'not_shared'],
      ['s', 'shared'],
    ]);
    const a = new Map<string, Placement>([
      ['p', 'private'],
      ['s', 'private'],
    ]);
    const b = new Map<string, Placement>([
      ['p', 'shared'],
      ['s', 'shared'],
    ]);
    expect(compare(a, b, labels)).toMatchObject({ onlyA: 1, onlyB: 1 });
    expect(compare(a, b, labels, 'not_shared')).toMatchObject({ onlyA: 1, onlyB: 0 });
    expect(compare(a, b, labels, 'shared')).toMatchObject({ onlyA: 0, onlyB: 1 });
  });
});
