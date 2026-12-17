import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PROBLEM_STATUS } from './problems.js';

/** The error table in docs/api.md: each row's code and status. */
function documentedCodes(): Record<string, number> {
  const doc = readFileSync(new URL('../../../docs/api.md', import.meta.url), 'utf8');
  const rows = [...doc.matchAll(/^\| `([a-z_]+)`\s*\| (\d{3})\s*\|/gm)];
  return Object.fromEntries(rows.map(([, code, status]) => [code, Number(status)]));
}

describe('error codes', () => {
  it('are the ones docs/api.md lists, with the same statuses', () => {
    expect(PROBLEM_STATUS).toEqual(documentedCodes());
  });
});
