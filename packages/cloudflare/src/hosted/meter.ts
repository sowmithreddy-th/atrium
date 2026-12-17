import { ClonaarMemoryError, type Placer } from '@clonaar/core';

/** Where a person's count is kept: their home's own storage (`ctx.storage.kv`). */
export interface Tally {
  get(key: string): unknown;
  put(key: string, value: unknown): void;
}

/** `2026-12`: the month a count belongs to, in UTC, so it starts again on the 1st. */
export function monthOf(date: Date): string {
  return date.toISOString().slice(0, 7);
}

/** "1 January": the day the count starts again. */
export function nextMonthStart(date: Date): string {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  return start.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

/** Questions a person's home answers with the model each month, unless the service sets it. */
export const DEFAULT_MONTHLY_QUESTIONS = 1_000;

/**
 * The model the service pays for, with fair-use limits per person, each counted on its own:
 * - at most `limit` facts sorted a month. Past it, a save is refused with a sentence saying when
 *   saving starts again (the assistant shows it), and a changed fact is kept beside the old one
 *   instead of replacing it;
 * - at most `questions` questions read with the model a month. Past it, asking goes on, with the
 *   facts that share the most words with the question instead.
 * A question never uses up saving, so asking about people cannot stop someone saving their own facts.
 */
export function meteredPlacer(
  placer: Placer,
  options: {
    tally: Tally;
    limit: number;
    questions?: number | undefined;
    service: string;
    now?: () => Date;
  },
): Placer {
  const { tally, limit, service, now = () => new Date() } = options;
  const questionLimit = options.questions ?? DEFAULT_MONTHLY_QUESTIONS;
  const questionKey = () => `questions:${monthOf(now())}`;
  const questionsAsked = () => Number(tally.get(questionKey())) || 0;
  const key = () => `usage:${monthOf(now())}`;
  const used = () => Number(tally.get(key())) || 0;
  const over = () => used() >= limit;
  const metered: Placer = {
    async placeMany(statements) {
      if (over()) {
        throw new ClonaarMemoryError(
          'rate_limited',
          `You have saved ${limit} facts this month, the most ${service} sorts for each person for free. Saving starts again on ${nextMonthStart(now())}.`,
        );
      }
      // Counted before the model is asked, so two saves at once cannot both slip under the limit.
      tally.put(key(), used() + statements.length);
      return placer.placeMany(statements);
    },
  };
  const relate = placer.relateMany?.bind(placer);
  if (relate) {
    metered.relateMany = async (statements, earlier) =>
      over()
        ? statements.map(() => ({ relation: 'separate' as const }))
        : relate(statements, earlier);
  }
  const select = placer.selectRelevant?.bind(placer);
  if (select) {
    metered.selectRelevant = async (question, facts, max) => {
      if (questionsAsked() >= questionLimit) {
        // The facts come ranked by the words they share with the question: the best of them.
        return facts.slice(0, max).map((_, index) => index);
      }
      tally.put(questionKey(), questionsAsked() + 1);
      return select(question, facts, max);
    };
  }
  return metered;
}
