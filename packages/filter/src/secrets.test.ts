import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findSecret, type SecretKind } from './secrets.js';

// The Python filter is tested against the same cases (python/tests/test_filter.py).
const cases = JSON.parse(
  readFileSync(new URL('../test-cases/secrets.json', import.meta.url), 'utf8'),
) as { found: Array<[string, SecretKind]>; left: string[] };

describe('findSecret', () => {
  it.each(cases.found)('finds the secret in %j', (statement, kind) => {
    expect(findSecret(statement)).toBe(kind);
  });

  it.each(cases.left)('leaves %j to the model', (statement) => {
    expect(findSecret(statement)).toBeUndefined();
  });
});
