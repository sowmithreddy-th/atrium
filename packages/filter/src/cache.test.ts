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
  it('ignores case, spacing and trailing punctuation', () => {
    expect(verdictKey('sharing', '1', 'Likes  Jazz.')).toBe(
      verdictKey('sharing', '1', 'likes jazz'),
    );
  });

  it('separates checks, prompt versions and wording', () => {
    const key = verdictKey('sharing', '1', 'Likes jazz');

    expect(verdictKey('sensitivity', '1', 'Likes jazz')).not.toBe(key);
    expect(verdictKey('sharing', '2', 'Likes jazz')).not.toBe(key);
    expect(verdictKey('sharing', '1', 'Dislikes jazz')).not.toBe(key);
  });
});
