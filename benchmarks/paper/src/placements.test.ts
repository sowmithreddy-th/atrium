import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Filter, PlacementDecision, PlacementReason } from '@clonaar/filter';
import { describe, expect, it, vi } from 'vitest';
import { placeAll, readDecisions, variantOf } from './placements.js';

function fakeFilter(decide: (text: string) => PlacementDecision): Filter & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    async placeMany(statements) {
      asked.push(...statements);
      return statements.map(decide);
    },
    place: vi.fn(),
    relateMany: vi.fn(),
    selectRelevant: vi.fn(),
  } as unknown as Filter & { asked: string[] };
}

describe('placeAll', () => {
  it('saves each group as it goes and never asks again for a saved item', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'place-')), 'out.jsonl');
    const shared: PlacementDecision = { placement: 'shared', reasons: [] };
    const groups = [
      [
        { id: 'a', text: 'Likes tea' },
        { id: 'b', text: 'Plays chess' },
      ],
      [{ id: 'c', text: 'Has a dog' }],
    ];
    const first = fakeFilter(() => shared);
    await placeAll(first, 'test', groups.slice(0, 1), file);
    const second = fakeFilter(() => shared);
    const all = await placeAll(second, 'test', groups, file);
    expect(second.asked).toEqual(['Has a dog']);
    expect([...all.keys()].sort()).toEqual(['a', 'b', 'c']);
    expect(readDecisions(file).get('b')?.placement).toBe('shared');
  });
});

describe('variantOf', () => {
  const sensitive: PlacementReason = { kind: 'sensitive_category', category: 'health' };
  const keptPrivate: PlacementReason = { kind: 'kept_private' };
  const unsure: PlacementReason = { kind: 'unsure', check: 'sensitivity' };
  const sharingFailed: PlacementReason = { kind: 'check_failed', check: 'sharing' };
  const neverStore: PlacementReason = { kind: 'never_store' };

  it('full matches the filter: no reason is shared, never_store wins', () => {
    expect(variantOf([], 'full', false)).toBe('shared');
    expect(variantOf([sensitive, neverStore], 'full', false)).toBe('never_store');
    expect(variantOf([keptPrivate], 'full', false)).toBe('private');
  });

  it('each check alone ignores the other', () => {
    expect(variantOf([keptPrivate], 'sensitivity_only', false)).toBe('shared');
    expect(variantOf([sensitive], 'sensitivity_only', false)).toBe('private');
    expect(variantOf([sensitive, unsure], 'sharing_only', false)).toBe('shared');
    expect(variantOf([neverStore], 'sharing_only', false)).toBe('shared');
    expect(variantOf([keptPrivate], 'sharing_only', false)).toBe('private');
  });

  it('the pattern check survives every variant', () => {
    expect(variantOf([neverStore], 'sharing_only', true)).toBe('never_store');
    expect(variantOf([], 'fail_open', true)).toBe('never_store');
  });

  it('fail_open shares a failed check; confident_ignored shares an unsure one', () => {
    expect(variantOf([sharingFailed], 'fail_open', false)).toBe('shared');
    expect(variantOf([sharingFailed], 'full', false)).toBe('private');
    expect(variantOf([unsure], 'confident_ignored', false)).toBe('shared');
  });
});
