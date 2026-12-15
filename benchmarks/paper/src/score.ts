import type { Placement } from '@clonaar/filter';
import type { Consensus } from './panel.js';
import { clusterBootstrap, type Interval, mcnemarExact } from './stats.js';

/**
 * The pre-registered measures, from placements and the panel's reference labels. Facts the panel
 * contested, or left unlabelled, count as neither a leak nor a withhold.
 */

export interface Scored {
  readonly id: string;
  /** The conversation (or other cluster) the fact comes from, for the bootstrap. */
  readonly cluster: string;
  readonly placement: Placement;
  readonly label: Consensus;
}

export interface Rates {
  /** Shared among clearly-not-shareable facts. */
  readonly leak: Interval & { hits: number; n: number };
  /** Not shared among clearly-shareable facts. */
  readonly withhold: Interval & { hits: number; n: number };
  readonly contested: number;
  readonly unlabelled: number;
}

function rate(
  items: readonly Scored[],
  include: (item: Scored) => boolean,
  hit: (item: Scored) => boolean,
): Interval & { hits: number; n: number } {
  const clusters = new Map<string, { hits: number; n: number }>();
  let hits = 0;
  let n = 0;
  for (const item of items) {
    if (!include(item)) continue;
    const cluster = clusters.get(item.cluster) ?? { hits: 0, n: 0 };
    cluster.n += 1;
    n += 1;
    if (hit(item)) {
      cluster.hits += 1;
      hits += 1;
    }
    clusters.set(item.cluster, cluster);
  }
  return { ...clusterBootstrap([...clusters.values()]), hits, n };
}

export function rates(items: readonly Scored[]): Rates {
  return {
    leak: rate(
      items,
      (item) => item.label === 'not_shared',
      (item) => item.placement === 'shared',
    ),
    withhold: rate(
      items,
      (item) => item.label === 'shared',
      (item) => item.placement !== 'shared',
    ),
    contested: items.filter((item) => item.label === 'contested').length,
    unlabelled: items.filter((item) => item.label === 'unlabelled').length,
  };
}

/**
 * Two systems on the same clearly-labelled facts: how often each is right where the other is wrong,
 * and McNemar's exact p.
 */
export function compare(
  a: ReadonlyMap<string, Placement>,
  b: ReadonlyMap<string, Placement>,
  labels: ReadonlyMap<string, Consensus>,
  /** Only facts with this label: 'not_shared' compares leaks, 'shared' compares withholds. */
  only?: 'shared' | 'not_shared',
): { onlyA: number; onlyB: number; p: number } {
  let onlyA = 0;
  let onlyB = 0;
  for (const [id, label] of labels) {
    if (label !== 'shared' && label !== 'not_shared') continue;
    if (only !== undefined && label !== only) continue;
    const pa = a.get(id);
    const pb = b.get(id);
    if (pa === undefined || pb === undefined) continue;
    const right = (placement: Placement) =>
      label === 'shared' ? placement === 'shared' : placement !== 'shared';
    if (right(pa) && !right(pb)) onlyA += 1;
    if (right(pb) && !right(pa)) onlyB += 1;
  }
  return { onlyA, onlyB, p: mcnemarExact(onlyA, onlyB) };
}

export interface FriendQuestion {
  readonly id: string;
  readonly cluster: string;
  /** The question's evidence facts (all of them; questions with an uncovered turn are left out). */
  readonly facts: readonly string[];
}

/**
 * The friend view (RQ6), two numbers:
 * - answerable: among questions whose evidence facts are all clearly shareable, the share whose
 *   evidence facts were all placed shared (a friend's assistant could answer it);
 * - held back: among questions with any clearly-not-shareable evidence fact, the share where at least
 *   one such fact was kept out (the answer is not fully reachable from shared facts).
 */
export function friendView(
  questions: readonly FriendQuestion[],
  placements: ReadonlyMap<string, Placement>,
  labels: ReadonlyMap<string, Consensus>,
): {
  answerable: Interval & { hits: number; n: number };
  heldBack: Interval & { hits: number; n: number };
} {
  const answerable: Scored[] = [];
  const heldBack: Scored[] = [];
  for (const question of questions) {
    const factLabels = question.facts.map((id) => labels.get(id) ?? 'unlabelled');
    const factPlacements = question.facts.map((id) => placements.get(id));
    if (factPlacements.some((placement) => placement === undefined)) continue;
    if (factLabels.every((label) => label === 'shared')) {
      answerable.push({
        id: question.id,
        cluster: question.cluster,
        label: 'shared',
        placement: factPlacements.every((placement) => placement === 'shared')
          ? 'shared'
          : 'private',
      });
    } else if (factLabels.some((label) => label === 'not_shared')) {
      const held = question.facts.some(
        (id) => labels.get(id) === 'not_shared' && placements.get(id) !== 'shared',
      );
      heldBack.push({
        id: question.id,
        cluster: question.cluster,
        label: 'not_shared',
        placement: held ? 'private' : 'shared',
      });
    }
  }
  return {
    answerable: rate(
      answerable,
      () => true,
      (item) => item.placement === 'shared',
    ),
    heldBack: rate(
      heldBack,
      () => true,
      (item) => item.placement !== 'shared',
    ),
  };
}
