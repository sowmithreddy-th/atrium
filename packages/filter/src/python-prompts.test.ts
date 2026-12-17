import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { pythonPrompts } from './python-prompts.js';

it('gives the Python filter the same prompts as this one', () => {
  const python = readFileSync(
    new URL('../../../python/src/clonaar_memory/filter/prompts.json', import.meta.url),
    'utf8',
  );
  // If this fails, run: pnpm --filter @clonaar/filter build && node packages/filter/scripts/write-python-prompts.mjs
  expect(python).toBe(pythonPrompts());
});
