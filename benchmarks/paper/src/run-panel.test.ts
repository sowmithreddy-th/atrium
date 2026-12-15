import { describe, expect, it } from 'vitest';
import { batchKey } from './run-panel.js';

describe('batchKey', () => {
  it('names a batch by exactly the items it holds', () => {
    expect(batchKey(['a', 'b'])).toBe(batchKey(['a', 'b']));
    // A retry that starts on the same item as an earlier part must not reuse that part's batch.
    expect(batchKey(['a'])).not.toBe(batchKey(['a', 'b']));
    expect(batchKey(['a', 'b'])).not.toBe(batchKey(['b', 'a']));
    expect(batchKey(['a', 'b'])).toMatch(/^[0-9a-f]{12}$/);
  });
});
