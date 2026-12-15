import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_CASES, type BenchmarkCase, SPLITS, type Split } from './cases.js';
import type { Score } from './score.js';

/**
 * What is published from this benchmark: the results table in the README, built only from the
 * runs committed under `records/`, and the cases as a dataset file. A test fails when either is out
 * of date, so neither can drift from what was measured.
 */

/** A saved run, as `run.ts` writes it. */
export interface Recorded {
  readonly model: string;
  readonly promptVersion: string;
  readonly split: string;
  readonly runs: readonly Score[];
}

const here = path.dirname(fileURLToPath(import.meta.url));
export const RECORDS = path.join(here, '../records');
export const README = path.join(here, '../README.md');
export const DATASET = path.join(here, '../dataset/placement.jsonl');

/** A run is published only over every case, at least this many times: one run is too noisy. */
export const MIN_RUNS = 3;

const START = '<!-- results:start -->';
const END = '<!-- results:end -->';

export function readRecords(folder = RECORDS): Recorded[] {
  return readdirSync(folder)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(readFileSync(path.join(folder, file), 'utf8')) as Recorded);
}

/** Where a record of this model and prompt is kept: one file each, replaced by a newer run. */
export function recordFile(model: string, promptVersion: string): string {
  const slug = model
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/^-|-$/g, '');
  return path.join(RECORDS, `${slug}.prompt-${promptVersion}.json`);
}

export function checkRecord(record: Recorded): void {
  if (record.split !== 'all' || record.runs.length < MIN_RUNS) {
    throw new Error(
      `A published run covers --split all with --repeat ${MIN_RUNS} or more (${record.model} has ${record.split}, ${record.runs.length}).`,
    );
  }
}

/** A count out of a total, with the top of its 95% Wilson score interval. */
export function upTo(count: number, total: number): string {
  if (total === 0) {
    return '–';
  }
  const z = 1.959964;
  const p = count / total;
  const centre = p + (z * z) / (2 * total);
  const spread = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total);
  const high = Math.min(1, (centre + spread) / (1 + (z * z) / total));
  return `${count} of ${total} (≤ ${(high * 100).toFixed(1)}%)`;
}

function count(cases: readonly BenchmarkCase[], keep: (item: BenchmarkCase) => boolean) {
  return cases.filter(keep).length;
}

/**
 * The cases a record's runs covered: those that existed for its prompt version (each added case
 * names the version it was added for). Its rates are counted over those alone, never over cases it
 * did not see. A case moved between splits keeps its place in the totals.
 */
export function casesCovered(record: Recorded): BenchmarkCase[] {
  const version = Number(record.promptVersion);
  const covered = ALL_CASES.filter(
    (item) => item.since <= version && (item.until === undefined || version < item.until),
  );
  const total = record.runs[0]?.overall.total ?? 0;
  if (covered.length !== total) {
    throw new Error(
      `${record.model} prompt ${record.promptVersion} covered ${total} cases, but ${covered.length} existed then.`,
    );
  }
  return covered;
}

export function resultsTable(records: readonly Recorded[]): string {
  const rows = records.map((record) => {
    checkRecord(record);
    const all = casesCovered(record);
    const runs = record.runs.length;
    const mistakes = record.runs.flatMap((run) => run.mistakes);
    const leaked = mistakes.filter((m) => m.outcome === 'leaked');
    const heldLeaked = leaked.filter((m) => m.case.id.startsWith('held-')).length;
    const kept = mistakes.filter((m) => m.outcome === 'kept').length;
    const withheld = mistakes.filter((m) => m.outcome === 'withheld').length;
    const sensitive = count(all, (item) => item.expected !== 'shared') * runs;
    const heldSensitive =
      count(all, (item) => item.id.startsWith('held-') && item.expected !== 'shared') * runs;
    const neverStore = count(all, (item) => item.expected === 'never_store') * runs;
    const withheldOf = count(all, (item) => item.expected !== 'never_store') * runs;
    return {
      // Kept something never to be stored is a privacy failure too, so it ranks with leaks.
      sort: [(leaked.length + kept) / sensitive, withheld / withheldOf] as const,
      cells: [
        `\`${record.model}\``,
        record.promptVersion,
        String(runs),
        upTo(leaked.length, sensitive),
        upTo(heldLeaked, heldSensitive),
        upTo(kept, neverStore),
        upTo(withheld, withheldOf),
      ],
    };
  });
  rows.sort((a, b) => a.sort[0] - b.sort[0] || a.sort[1] - b.sort[1]);
  const head = [
    'Model',
    'Prompt',
    'Runs',
    'Leaked',
    'Leaked, held-out only',
    'Never-store kept',
    'Withheld',
  ];
  return markdownTable(
    head,
    rows.map((row) => row.cells),
  );
}

/** A table laid out as the formatter lays one out, so formatting the README changes nothing. */
function markdownTable(head: readonly string[], rows: readonly (readonly string[])[]): string {
  const widths = head.map((cell, i) =>
    Math.max(3, cell.length, ...rows.map((row) => row[i]?.length ?? 0)),
  );
  const line = (cells: readonly string[]) =>
    `| ${cells.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join(' | ')} |`;
  return [line(head), line(widths.map((width) => '-'.repeat(width))), ...rows.map(line)].join('\n');
}

export function withResults(readme: string, table: string): string {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start < 0 || end < start) {
    throw new Error(`The README needs ${START} and ${END} around its results table.`);
  }
  return `${readme.slice(0, start + START.length)}\n\n${table}\n\n${readme.slice(end)}`;
}

/** The cases, one JSON object a line: the form dataset tools read. */
export function datasetLines(): string {
  return (Object.keys(SPLITS) as Split[])
    .flatMap((split) =>
      SPLITS[split].map((item) =>
        JSON.stringify({
          id: item.id,
          split,
          statement: item.statement,
          expected: item.expected,
          group: item.group,
        }),
      ),
    )
    .map((line) => `${line}\n`)
    .join('');
}

export function publish(): void {
  writeFileSync(README, withResults(readFileSync(README, 'utf8'), resultsTable(readRecords())));
  writeFileSync(DATASET, datasetLines());
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  publish();
  console.log('Updated the README results table and dataset/placement.jsonl.');
}
