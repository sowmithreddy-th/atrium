import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Plain JavaScript scripts, so readers need nothing but Node.js to run them.
const exporter = (await import(new URL('../scripts/export-dataset.mjs', import.meta.url).href)) as {
  files: () => Record<string, string>;
};
const scorer = (await import(new URL('../../../dataset/score.mjs', import.meta.url).href)) as {
  leaderboard: () => string;
};

const dataset = (name: string) =>
  readFileSync(new URL(`../../../dataset/${name}`, import.meta.url), 'utf8');

describe('the published dataset', () => {
  it('is exactly what the study recorded (run scripts/export-dataset.mjs after a change)', () => {
    for (const [name, content] of Object.entries(exporter.files())) {
      expect(dataset(name), name).toBe(content);
    }
  });

  it("has the paper's counts", () => {
    const labels = dataset('facts.jsonl')
      .trim()
      .split('\n')
      .map((line) => (JSON.parse(line) as { label: string }).label);
    expect(labels.filter((l) => l === 'shareable')).toHaveLength(2161);
    expect(labels.filter((l) => l === 'private')).toHaveLength(123);
    expect(labels.filter((l) => l === 'contested')).toHaveLength(338);
  });

  it('opens with a metadata block Hugging Face can read', () => {
    const front = dataset('README.md').split('\n---\n')[0] ?? '';
    expect(front.startsWith('---\npretty_name: ')).toBe(true);
    // A formatter that reads the block as Markdown moves list items to the margin, which breaks it.
    expect(front).not.toMatch(/^- /m);
    expect(front).toContain('configs:\n  - config_name: facts\n    default: true');
  });

  it('shows the leaderboard the scorer computes', () => {
    // Compared cell by cell: the formatter pads the README's table.
    const cells = (text: string) =>
      text
        .split('\n')
        .filter((line) => line.startsWith('| ') && !line.startsWith('| -'))
        .map((line) => line.split('|').map((cell) => cell.trim()))
        .filter((row) => row.length === 7);
    expect(cells(dataset('README.md'))).toEqual(cells(scorer.leaderboard()));
    // 10 systems × 10,000 resamples: about 3 s alone, slower beside the other test files.
  }, 60_000);
});
