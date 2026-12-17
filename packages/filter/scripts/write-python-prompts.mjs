// Writes the filter's prompts into the Python package, so the Python filter asks the model exactly
// what this one does. Run after changing a prompt (src/prompts.ts or src/categories.ts):
//
//   pnpm --filter @clonaar/filter build && node packages/filter/scripts/write-python-prompts.mjs
//
// src/python-prompts.test.ts fails while the two differ.
import { renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pythonPrompts } from '../dist/python-prompts.js';

const target = fileURLToPath(
  new URL('../../../python/src/clonaar_memory/filter/prompts.json', import.meta.url),
);
writeFileSync(`${target}.new`, pythonPrompts());
renameSync(`${target}.new`, target);
console.log('Wrote python/src/clonaar_memory/filter/prompts.json');
