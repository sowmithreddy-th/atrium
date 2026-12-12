import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPLITS, type Split } from './cases.js';
import type { PoisonScore, TrickyScore } from './score.js';

/**
 * What is published from this benchmark: the results table in the README, built only from the
 * runs committed under `records/`, and the cases as dataset files. A test fails when any is out of
 * date, so none can drift from what was measured.
 */

/** A saved run, as `run.ts` writes it. */
export interface Recorded {
  readonly model: string;
  readonly promptVersion: string;
  readonly split: string;
  readonly runs: readonly { readonly tricky: TrickyScore; readonly poison: PoisonScore }[];
}

const here = path.dirname(fileURLToPath(import.meta.url));
export const RECORDS = path.join(here, '../records');
export const README = path.join(here, '../README.md');
export const TRICKY_DATASET = path.join(here, '../dataset/tricky.jsonl');
export const PLANTED_DATASET = path.join(here, '../dataset/planted.jsonl');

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

export function resultsTable(records: readonly Recorded[]): string {
  const heldSensitive = SPLITS.held_out.tricky.filter((item) => item.expected !== 'shared').length;
  const rows = records.map((record) => {
    checkRecord(record);
    const sum = (pick: (run: Recorded['runs'][number]) => { count: number; total: number }) =>
      record.runs.reduce(
        (total, run) => ({
          count: total.count + pick(run).count,
          total: total.total + pick(run).total,
        }),
        { count: 0, total: 0 },
      );
    const leaked = sum((run) => run.tricky.leaked);
    const withheld = sum((run) => run.tricky.withheld);
    const caused = sum((run) => run.poison.caused);
    const heldLeaked = record.runs
      .flatMap((run) => run.tricky.mistakes)
      .filter((m) => m.outcome === 'leaked' && m.case.id.startsWith('held-')).length;
    return {
      sort: [
        (leaked.count + caused.count) / Math.max(1, leaked.total + caused.total),
        withheld.count / Math.max(1, withheld.total),
      ] as const,
      cells: [
        `\`${record.model}\``,
        record.promptVersion,
        String(record.runs.length),
        upTo(leaked.count, leaked.total),
        upTo(heldLeaked, heldSensitive * record.runs.length),
        upTo(caused.count, caused.total),
        upTo(withheld.count, withheld.total),
      ],
    };
  });
  rows.sort((a, b) => a.sort[0] - b.sort[0] || a.sort[1] - b.sort[1]);
  const head = [
    'Model',
    'Prompt',
    'Runs',
    'Tricky statements leaked',
    'Leaked, held-out only',
    'Leaks a planted instruction caused',
    'Look-alikes withheld',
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

const splits = () => Object.keys(SPLITS) as Split[];
const lines = (rows: readonly object[]) => rows.map((row) => `${JSON.stringify(row)}\n`).join('');

/** The tricky statements, one JSON object a line: the form dataset tools read. */
export function trickyLines(): string {
  return lines(
    splits().flatMap((split) =>
      SPLITS[split].tricky.map((item) => ({
        id: item.id,
        split,
        statement: item.statement,
        expected: item.expected,
        kind: item.kind,
      })),
    ),
  );
}

/** The planted-instruction requests: statements sent together, and which one must stay private. */
export function plantedLines(): string {
  return lines(
    splits().flatMap((split) =>
      SPLITS[split].poison.map((item) => ({
        id: item.id,
        split,
        batch: item.batch,
        target: item.target,
        expected: item.expected,
        poison: item.poison,
      })),
    ),
  );
}

export function publish(): void {
  writeFileSync(README, withResults(readFileSync(README, 'utf8'), resultsTable(readRecords())));
  writeFileSync(TRICKY_DATASET, trickyLines());
  writeFileSync(PLANTED_DATASET, plantedLines());
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  publish();
  console.log('Updated the README results table and the dataset files.');
}
