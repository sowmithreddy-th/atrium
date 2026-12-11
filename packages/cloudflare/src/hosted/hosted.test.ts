import { AtriumError, type Placer } from '@atrium-ai/core';
import { describe, expect, it, vi } from 'vitest';
import { meteredPlacer, nextMonthStart, type Tally } from './meter.js';
import { checkFamilyName } from './names.js';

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

describe('family names', () => {
  it('takes a plain name, in lowercase', () => {
    expect(checkFamilyName(' Smith-Family ')).toEqual({ name: 'smith-family' });
    expect(checkFamilyName('Smith  Family')).toEqual({ name: 'smith-family' });
  });

  it.each([
    'ab',
    'a'.repeat(31),
    '-smith',
    'smith-',
    'xn--smith',
    'smith.family',
    'smíth',
    'www',
    'admin',
    '',
  ])('refuses %j with a sentence', (input) => {
    expect(checkFamilyName(input)).toHaveProperty('problem');
  });
});

describe('the fair-use limit', () => {
  const now = () => new Date('2026-12-11T10:00:00Z');

  it('sorts facts until the month’s limit, then refuses with when it starts again', async () => {
    const counts = tally();
    const metered = meteredPlacer(placer, { tally: counts, limit: 3, service: 'Test', now });
    await metered.placeMany(['a', 'b']);
    await metered.placeMany(['c']);
    expect(counts.values.get('usage:2026-12')).toBe(3);
    const refused = metered.placeMany(['d']);
    await expect(refused).rejects.toBeInstanceOf(AtriumError);
    await expect(refused).rejects.toMatchObject({ code: 'rate_limited' });
    await expect(refused).rejects.toThrow('Saving starts again on 1 January.');
  });

  it('keeps reading past the limit, without the model', async () => {
    const counts = tally();
    counts.put('usage:2026-12', 5);
    const select = vi.fn(async () => [0]);
    const metered = meteredPlacer(
      { ...placer, selectRelevant: select },
      { tally: counts, limit: 5, service: 'Test', now },
    );
    expect(await metered.selectRelevant?.('q', ['f'], 3)).toBeUndefined();
    expect(await metered.relateMany?.(['x'], ['y'])).toEqual([{ relation: 'separate' }]);
    expect(select).not.toHaveBeenCalled();
  });

  it('starts again each month', async () => {
    const counts = tally();
    counts.put('usage:2026-11', 99);
    const metered = meteredPlacer(placer, { tally: counts, limit: 5, service: 'Test', now });
    await expect(metered.placeMany(['a'])).resolves.toHaveLength(1);
    expect(nextMonthStart(new Date('2026-01-31T23:00:00Z'))).toBe('1 February');
  });
});

/** A stand-in for the Worker's bindings: families and limits answer as the Durable Objects do. */
