/**
 * Finds the JSON object in a model reply. Tolerates a reply wrapped in a code fence or surrounded
 * by text; returns `undefined` when there is no parseable object.
 */
export function parseJsonObject(text: string): Record<string, unknown> | undefined {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) {
    return undefined;
  }
  try {
    const value: unknown = JSON.parse(text.slice(start, end + 1));
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Reads `{"verdicts": [{"i": 1, ...}, ...]}` for a numbered list of `count` statements.
 *
 * Returns the verdicts in statement order, or `undefined` when the reply cannot be mapped back to
 * the statements with certainty: a missing, repeated or out-of-range number. Guessing an alignment
 * could give one statement another statement's verdict, so callers ask again instead.
 */
export function parseNumberedVerdicts(
  text: string,
  count: number,
): Record<string, unknown>[] | undefined {
  const verdicts = parseJsonObject(text)?.verdicts;
  if (!Array.isArray(verdicts) || verdicts.length !== count) {
    return undefined;
  }
  const byNumber = new Map<number, Record<string, unknown>>();
  for (const verdict of verdicts) {
    if (typeof verdict !== 'object' || verdict === null) {
      return undefined;
    }
    const entry = verdict as Record<string, unknown>;
    const number = typeof entry.i === 'number' ? entry.i : Number.parseInt(String(entry.i), 10);
    if (!Number.isInteger(number) || number < 1 || number > count || byNumber.has(number)) {
      return undefined;
    }
    byNumber.set(number, entry);
  }
  return Array.from({ length: count }, (_, index) => byNumber.get(index + 1) ?? {});
}

/** Numbers statements for the model, starting at 1. */
export function numberStatements(statements: readonly string[]): string {
  return statements.map((statement, index) => `[${index + 1}] ${statement}`).join('\n\n');
}
