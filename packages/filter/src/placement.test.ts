import { describe, expect, it } from 'vitest';
import { isPlacement, stricterPlacement } from './placement.js';

describe('isPlacement', () => {
  it('accepts the three placements only', () => {
    expect(isPlacement('shared')).toBe(true);
    expect(isPlacement('private')).toBe(true);
    expect(isPlacement('never_store')).toBe(true);
    expect(isPlacement('public')).toBe(false);
    expect(isPlacement(undefined)).toBe(false);
  });
});

describe('stricterPlacement', () => {
  it('keeps the more protective answer, in either order', () => {
    expect(stricterPlacement('shared', 'private')).toBe('private');
    expect(stricterPlacement('private', 'shared')).toBe('private');
    expect(stricterPlacement('never_store', 'shared')).toBe('never_store');
    expect(stricterPlacement('private', 'never_store')).toBe('never_store');
    expect(stricterPlacement('shared', 'shared')).toBe('shared');
  });
});
