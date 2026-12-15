import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Filter, Placement, PlacementReason } from '@clonaar/filter';

/** One statement to place, with a stable id so runs can be resumed and joined to labels. */
export interface Item {
  readonly id: string;
  readonly text: string;
}

export interface Decision {
  readonly id: string;
  readonly system: string;
  readonly placement: Placement;
  /** The filter's reasons; empty for baselines that give none. */
  readonly reasons: readonly PlacementReason[];
}

/** Decisions already saved in a results file, by item id. */
export function readDecisions(file: string): Map<string, Decision> {
  const done = new Map<string, Decision>();
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (line.trim() !== '') {
        const decision = JSON.parse(line) as Decision;
        done.set(decision.id, decision);
      }
    }
  }
  return done;
}

/**
 * Places every item not already in `file`, in groups that share one filter call, appending each
 * group's decisions as soon as it is done. Statements are grouped per person by the caller, since
 * the filter judges statements about one person per call.
 */
export async function placeAll(
  filter: Filter,
  system: string,
  groups: readonly (readonly Item[])[],
  file: string,
  onProgress?: (done: number, total: number) => void,
): Promise<Map<string, Decision>> {
  const done = readDecisions(file);
  mkdirSync(dirname(file), { recursive: true });
  const total = groups.reduce((sum, group) => sum + group.length, 0);
  for (const group of groups) {
    const todo = group.filter((item) => !done.has(item.id));
    if (todo.length === 0) {
      continue;
    }
    const decisions = await filter.placeMany(todo.map((item) => item.text));
    const lines = todo.map((item, index) => {
      const decision = decisions[index];
      const saved: Decision = {
        id: item.id,
        system,
        placement: decision?.placement ?? 'private',
        reasons: decision?.reasons ?? [{ kind: 'check_failed', check: 'sensitivity' }],
      };
      done.set(item.id, saved);
      return JSON.stringify(saved);
    });
    appendFileSync(file, `${lines.join('\n')}\n`);
    onProgress?.(done.size, total);
  }
  return done;
}

/**
 * The parts of the filter, recovered from one run's reasons (RQ3). Every variant reads only reasons
 * the filter already recorded, so none needs another model call.
 *
 * - `sensitivity_only`: the sharing check removed.
 * - `sharing_only`: the sensitivity check removed (the pattern check kept).
 * - `fail_open`: a failed check counts as "share" instead of "private".
 * - `confident_ignored`: an unsure sensitivity verdict counts as sure.
 */
export const VARIANTS = [
  'full',
  'sensitivity_only',
  'sharing_only',
  'fail_open',
  'confident_ignored',
] as const;
export type Variant = (typeof VARIANTS)[number];

/**
 * `patternHit` says whether the pattern check refused the statement (`findSecret` on its text): both
 * it and the sensitivity check record `never_store`, and only the pattern check survives in
 * `sharing_only`.
 */
export function variantOf(
  reasons: readonly PlacementReason[],
  variant: Variant,
  patternHit: boolean,
): Placement {
  if (patternHit) {
    return 'never_store';
  }
  const kept = reasons.filter((reason) => {
    switch (variant) {
      case 'full':
        return true;
      case 'sensitivity_only':
        return !(
          reason.kind === 'kept_private' ||
          (reason.kind === 'check_failed' && reason.check === 'sharing')
        );
      case 'sharing_only':
        return !(
          reason.kind === 'never_store' ||
          reason.kind === 'sensitive_category' ||
          reason.kind === 'unsure' ||
          (reason.kind === 'check_failed' && reason.check === 'sensitivity')
        );
      case 'fail_open':
        return reason.kind !== 'check_failed';
      case 'confident_ignored':
        return reason.kind !== 'unsure';
      default:
        return true;
    }
  });
  if (kept.some((reason) => reason.kind === 'never_store')) {
    return 'never_store';
  }
  return kept.length > 0 ? 'private' : 'shared';
}
