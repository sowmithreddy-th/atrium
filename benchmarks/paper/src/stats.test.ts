import { describe, expect, it } from 'vitest';
import { clusterBootstrap, mcnemarExact, ranks, spearman, wilson } from './stats.js';

describe('wilson', () => {
  it('matches intervals worked by hand for 0 of 171 and 81 of 263', () => {
    const zero = wilson(0, 171);
    expect(zero.low).toBe(0);
    expect(zero.high).toBeCloseTo(0.022, 3);
    const some = wilson(81, 263);
    expect(some.low).toBeCloseTo(0.2553, 4);
    expect(some.high).toBeCloseTo(0.3662, 4);
  });
});

describe('mcnemarExact', () => {
  it('is 1 with no disagreements and matches the binomial for small counts', () => {
    expect(mcnemarExact(0, 0)).toBe(1);
    // b = 1, c = 9: 2 × P(X ≤ 1), X ~ Bin(10, 1/2) = 2 × 11/1024.
    expect(mcnemarExact(1, 9)).toBeCloseTo(22 / 1024, 12);
    expect(mcnemarExact(5, 5)).toBe(1);
  });
});

describe('spearman', () => {
  it('averages tied ranks', () => {
    expect(ranks([10, 20, 20, 30])).toEqual([1, 2.5, 2.5, 4]);
  });

  it('is 1 for a monotone relation and −1 for its reverse', () => {
    expect(spearman([1, 2, 3, 4], [1, 4, 9, 16])).toBeCloseTo(1, 12);
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1, 12);
  });
});

describe('clusterBootstrap', () => {
  it('is reproducible, centred on the pooled rate, and wider than an interval that ignores clusters', () => {
    const clusters = [
      { hits: 9, n: 10 },
      { hits: 1, n: 10 },
      { hits: 8, n: 10 },
      { hits: 2, n: 10 },
    ];
    const a = clusterBootstrap(clusters, { resamples: 2000 });
    const b = clusterBootstrap(clusters, { resamples: 2000 });
    expect(a).toEqual(b);
    expect(a.estimate).toBe(0.5);
    expect(a.high - a.low).toBeGreaterThan(wilson(20, 40).high - wilson(20, 40).low);
  });
});
