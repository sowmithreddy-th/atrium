import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PLANTED_DATASET,
  plantedLines,
  README,
  readRecords,
  resultsTable,
  TRICKY_DATASET,
  trickyLines,
  withResults,
} from './publish.js';

describe('what this benchmark publishes', () => {
  it('shows exactly the committed runs in the README (pnpm --filter @atrium-memory/benchmark-leak results)', () => {
    const readme = readFileSync(README, 'utf8');
    expect(withResults(readme, resultsTable(readRecords()))).toBe(readme);
  });

  it('ships every case in the dataset files', () => {
    expect(readFileSync(TRICKY_DATASET, 'utf8')).toBe(trickyLines());
    expect(readFileSync(PLANTED_DATASET, 'utf8')).toBe(plantedLines());
  });
});
