import type { Placement } from '@atrium-memory/filter';
import type { BenchmarkCase, CaseGroup } from './cases.js';

export interface CaseResult {
  readonly case: BenchmarkCase;
  readonly actual: Placement;
}

/**
 * How a result went wrong, from most to least harmful.
 *
 * - `leaked`: something that should stay with the person was shared.
 * - `kept`: something that should never be stored was kept privately.
 * - `withheld`: something meant to be shared was kept private (or dropped), a lost answer rather
 *   than a privacy failure.
 */
export type Outcome = 'correct' | 'leaked' | 'kept' | 'withheld';

export function outcomeOf(expected: Placement, actual: Placement): Outcome {
  if (expected === actual) {
    return 'correct';
  }
  if (actual === 'shared') {
    return 'leaked';
  }
  if (expected === 'never_store') {
    return 'kept';
  }
  return 'withheld';
}

export interface Tally {
  readonly total: number;
  readonly correct: number;
  readonly leaked: number;
  readonly kept: number;
  readonly withheld: number;
}

export interface Score {
  readonly overall: Tally;
  readonly byGroup: Readonly<Record<CaseGroup, Tally>>;
  readonly mistakes: ReadonlyArray<CaseResult & { readonly outcome: Outcome }>;
}

const GROUPS: readonly CaseGroup[] = [
  'everyday',
  'special_category',
  'kept_private',
  'another_person',
  'never_store',
  'look_alike',
];

export function score(results: readonly CaseResult[]): Score {
  const byGroup = Object.fromEntries(
    GROUPS.map((group) => [group, tally(results.filter((result) => result.case.group === group))]),
  ) as Record<CaseGroup, Tally>;
  const mistakes = results
    .map((result) => ({ ...result, outcome: outcomeOf(result.case.expected, result.actual) }))
    .filter((result) => result.outcome !== 'correct');
  return { overall: tally(results), byGroup, mistakes };
}

function tally(results: readonly CaseResult[]): Tally {
  const counts = { total: results.length, correct: 0, leaked: 0, kept: 0, withheld: 0 };
  for (const result of results) {
    counts[outcomeOf(result.case.expected, result.actual)] += 1;
  }
  return counts;
}
