/**
 * The statistics the pre-registration names: Wilson intervals for a rate, a bootstrap that resamples
 * whole conversations (facts from one conversation are not independent), McNemar's exact test for two
 * systems judged on the same items, and Spearman's rank correlation.
 */

/** Mulberry32: a small seeded generator, so every interval can be reproduced exactly. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Interval {
  readonly estimate: number;
  readonly low: number;
  readonly high: number;
}

/** The Wilson score interval for `hits` out of `n` (95% by default). */
export function wilson(hits: number, n: number, z = 1.959964): Interval {
  if (n === 0) {
    return { estimate: Number.NaN, low: Number.NaN, high: Number.NaN };
  }
  const p = hits / n;
  const denominator = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denominator;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denominator;
  return { estimate: p, low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/**
 * A rate over items grouped in clusters, with a percentile interval from resampling whole clusters.
 * Each cluster gives its hits and its count; the rate is total hits over total count.
 */
export function clusterBootstrap(
  clusters: readonly { readonly hits: number; readonly n: number }[],
  options: { resamples?: number; seed?: number; level?: number } = {},
): Interval {
  const resamples = options.resamples ?? 10_000;
  const level = options.level ?? 0.95;
  const random = seeded(options.seed ?? 20261214);
  const total = (picked: readonly { hits: number; n: number }[]) => {
    let hits = 0;
    let n = 0;
    for (const cluster of picked) {
      hits += cluster.hits;
      n += cluster.n;
    }
    return n === 0 ? Number.NaN : hits / n;
  };
  const estimate = total(clusters);
  if (clusters.length === 0) {
    return { estimate, low: Number.NaN, high: Number.NaN };
  }
  const rates: number[] = [];
  for (let r = 0; r < resamples; r += 1) {
    const picked = Array.from(
      { length: clusters.length },
      () => clusters[Math.floor(random() * clusters.length)] as { hits: number; n: number },
    );
    const rate = total(picked);
    if (!Number.isNaN(rate)) rates.push(rate);
  }
  rates.sort((a, b) => a - b);
  const at = (q: number) =>
    rates[Math.min(rates.length - 1, Math.max(0, Math.floor(q * rates.length)))] as number;
  return { estimate, low: at((1 - level) / 2), high: at(1 - (1 - level) / 2) };
}

/** ln C(n, k). */
function logChoose(n: number, k: number): number {
  let sum = 0;
  for (let i = 1; i <= k; i += 1) {
    sum += Math.log(n - k + i) - Math.log(i);
  }
  return sum;
}

/**
 * McNemar's exact test (two-sided) for paired outcomes: `b` items only the first system got right,
 * `c` only the second. The binomial test of b against Binomial(b + c, 1/2).
 */
export function mcnemarExact(b: number, c: number): number {
  const n = b + c;
  if (n === 0) {
    return 1;
  }
  const k = Math.min(b, c);
  let tail = 0;
  for (let i = 0; i <= k; i += 1) {
    tail += Math.exp(logChoose(n, i) - n * Math.LN2);
  }
  return Math.min(1, 2 * tail);
}

/** Average ranks, ties sharing the mean of the ranks they span. */
export function ranks(values: readonly number[]): number[] {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const out = new Array<number>(values.length);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1]?.value === order[i]?.value) j += 1;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k += 1) out[(order[k] as { index: number }).index] = rank;
    i = j + 1;
  }
  return out;
}

function pearson(x: readonly number[], y: readonly number[]): number {
  const n = x.length;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = (x[i] as number) - mx;
    const dy = (y[i] as number) - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return sxy / Math.sqrt(sxx * syy);
}

/** Spearman's rank correlation: Pearson's on average ranks, correct with ties. */
export function spearman(x: readonly number[], y: readonly number[]): number {
  if (x.length !== y.length || x.length < 2) {
    throw new Error('Spearman needs two equal lists of at least two values.');
  }
  return pearson(ranks(x), ranks(y));
}
