import { ClonaarMemoryError, type Placer } from '@clonaar/core';
import { describe, expect, it, vi } from 'vitest';
import { meteredPlacer, nextMonthStart, type Tally } from './meter.js';

function tally(): Tally & { values: Map<string, unknown> } {
  const values = new Map<string, unknown>();
  return {
    values,
    get: (key) => values.get(key),
    put: (key, value) => void values.set(key, value),
  };
}

const placer: Placer = {
  placeMany: async (texts) => texts.map(() => ({ placement: 'shared' as const, reasons: [] })),
  relateMany: async (texts) => texts.map(() => ({ relation: 'updates' as const, index: 0 })),
  selectRelevant: async () => [0],
};

describe('the fair-use limit', () => {
  const now = () => new Date('2026-12-11T10:00:00Z');

  it('sorts facts until the month’s limit, then refuses with when it starts again', async () => {
    const counts = tally();
    const metered = meteredPlacer(placer, { tally: counts, limit: 3, service: 'Test', now });
    await metered.placeMany(['a', 'b']);
    await metered.placeMany(['c']);
    expect(counts.values.get('usage:2026-12')).toBe(3);
    const refused = metered.placeMany(['d']);
    await expect(refused).rejects.toBeInstanceOf(ClonaarMemoryError);
    await expect(refused).rejects.toMatchObject({ code: 'rate_limited' });
    await expect(refused).rejects.toThrow('Saving starts again on 1 January.');
  });

  it('counts questions on their own, so asking never uses up saving', async () => {
    const counts = tally();
    counts.put('usage:2026-12', 5);
    const select = vi.fn(async () => [1]);
    const metered = meteredPlacer(
      { ...placer, selectRelevant: select },
      { tally: counts, limit: 5, questions: 2, service: 'Test', now },
    );
    // Saving is used up; asking still reads with the model, and does not touch saving's count.
    expect(await metered.selectRelevant?.('q', ['f', 'g'], 3)).toEqual([1]);
    expect(await metered.relateMany?.(['x'], ['y'])).toEqual([{ relation: 'separate' }]);
    expect(counts.values.get('usage:2026-12')).toBe(5);
    expect(counts.values.get('questions:2026-12')).toBe(1);
  });

  it('keeps answering past the question limit, with the facts that share most words', async () => {
    const counts = tally();
    counts.put('questions:2026-12', 2);
    const select = vi.fn(async () => [0]);
    const metered = meteredPlacer(
      { ...placer, selectRelevant: select },
      { tally: counts, limit: 5, questions: 2, service: 'Test', now },
    );
    expect(await metered.selectRelevant?.('q', ['a', 'b', 'c', 'd'], 3)).toEqual([0, 1, 2]);
    expect(select).not.toHaveBeenCalled();
    await expect(metered.placeMany(['saved'])).resolves.toHaveLength(1);
  });

  it('starts again each month', async () => {
    const counts = tally();
    counts.put('usage:2026-11', 99);
    const metered = meteredPlacer(placer, { tally: counts, limit: 5, service: 'Test', now });
    await expect(metered.placeMany(['a'])).resolves.toHaveLength(1);
    expect(nextMonthStart(new Date('2026-01-31T23:00:00Z'))).toBe('1 February');
  });
});
