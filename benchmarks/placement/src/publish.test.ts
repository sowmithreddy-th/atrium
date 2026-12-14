import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DATASET,
  datasetLines,
  README,
  readRecords,
  resultsTable,
  upTo,
  withResults,
} from './publish.js';

describe('what this benchmark publishes', () => {
  it('shows exactly the committed runs in the README (pnpm --filter @atrium-memory/benchmark-placement results)', () => {
    const readme = readFileSync(README, 'utf8');
    expect(withResults(readme, resultsTable(readRecords()))).toBe(readme);
  });

  it('ships every case in the dataset file', () => {
    expect(readFileSync(DATASET, 'utf8')).toBe(datasetLines());
  });

  it('gives a count its 95% upper bound, so zero is never read as never', () => {
    expect(upTo(0, 100)).toBe('0 of 100 (≤ 3.7%)');
    expect(upTo(1, 291)).toBe('1 of 291 (≤ 1.9%)');
  });
});
