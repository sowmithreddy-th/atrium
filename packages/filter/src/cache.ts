import { createHash } from 'node:crypto';

/**
 * Storage for verdicts, so the same statement is not sent to the model twice. Implement it over
 * Redis or a database to share verdicts between processes; `MemoryVerdictCache` keeps them in
 * memory.
 *
 * Only settled verdicts are stored. A verdict reached because a check failed or was unsure is
 * never cached, so a passing failure is retried instead of being remembered.
 */
export interface VerdictCache {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

/** A least-recently-used cache held in memory. */
export class MemoryVerdictCache implements VerdictCache {
  readonly #entries = new Map<string, unknown>();

  constructor(readonly maxEntries = 10_000) {
    if (!Number.isInteger(maxEntries) || maxEntries < 1) {
      throw new RangeError('maxEntries must be a positive integer.');
    }
  }

  get size(): number {
    return this.#entries.size;
  }

  async get(key: string): Promise<unknown> {
    if (!this.#entries.has(key)) {
      return undefined;
    }
    const value = this.#entries.get(key);
    this.#entries.delete(key);
    this.#entries.set(key, value);
    return value;
  }

  async set(key: string, value: unknown): Promise<void> {
    this.#entries.delete(key);
    if (this.#entries.size >= this.maxEntries) {
      const oldest = this.#entries.keys().next();
      if (!oldest.done) {
        this.#entries.delete(oldest.value);
      }
    }
    this.#entries.set(key, value);
  }
}

/**
 * The cache key for a statement. Case, repeated whitespace and trailing punctuation are ignored;
 * nothing that could change the meaning is.
 */
export function verdictKey(check: string, version: string, statement: string): string {
  const normalized = statement
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?,;:]+$/, '');
  const digest = createHash('sha256').update(normalized).digest('hex').slice(0, 40);
  // 'atrium' is from Clonaar Memory's old name: verdicts already cached under it stay usable.
  return `atrium:filter:${check}:v${version}:${digest}`;
}
