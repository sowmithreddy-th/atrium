import { describe, expect, it } from 'vitest';
import { MemoryVerdictCache, verdictKey } from './cache.js';

describe('MemoryVerdictCache', () => {
  it('drops the least recently used entry when full', async () => {
    const cache = new MemoryVerdictCache(2);
    await cache.set('a', 1);
    await cache.set('b', 2);
    await cache.get('a');
    await cache.set('c', 3);

    expect(await cache.get('a')).toBe(1);
    expect(await cache.get('b')).toBeUndefined();
    expect(await cache.get('c')).toBe(3);
    expect(cache.size).toBe(2);
  });

  it('refuses a size below one', () => {
    expect(() => new MemoryVerdictCache(0)).toThrow(RangeError);
  });
});

describe('verdictKey', () => {
  it('ignores case, spacing and trailing punctuation', async () => {
    expect(await verdictKey('sharing', '1', 'Likes  Jazz.')).toBe(
      await verdictKey('sharing', '1', 'likes jazz'),
    );
  });

  it('is the same SHA-256 key it has always been, so cached verdicts stay usable', async () => {
    const { createHash } = await import('node:crypto');
    const digest = createHash('sha256').update('likes jazz').digest('hex').slice(0, 40);

    expect(await verdictKey('sharing', '11', 'Likes jazz!')).toBe(
      `clonaar:filter:sharing:v11:${digest}`,
    );
  });

  it('separates checks, prompt versions and wording', async () => {
    const key = await verdictKey('sharing', '1', 'Likes jazz');

    expect(await verdictKey('sensitivity', '1', 'Likes jazz')).not.toBe(key);
    expect(await verdictKey('sharing', '2', 'Likes jazz')).not.toBe(key);
    expect(await verdictKey('sharing', '1', 'Dislikes jazz')).not.toBe(key);
  });
});
