/**
 * Where a fact about a person belongs.
 *
 * - `shared`: the people who may read the person (their family or friends) may be told it.
 * - `private`: only the person's own assistant may use it.
 * - `never_store`: it must not be kept at all (credentials, identity numbers and similar).
 */
export const PLACEMENTS = ['shared', 'private', 'never_store'] as const;

export type Placement = (typeof PLACEMENTS)[number];

export function isPlacement(value: unknown): value is Placement {
  return typeof value === 'string' && (PLACEMENTS as readonly string[]).includes(value);
}

/**
 * The stricter of two placements. When two checks disagree, the more protective answer wins.
 */
export function stricterPlacement(a: Placement, b: Placement): Placement {
  return PLACEMENTS.indexOf(a) >= PLACEMENTS.indexOf(b) ? a : b;
}
