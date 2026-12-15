import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CAPS, type LedgerEntry, type Provider, RESERVE_USD } from './meter.js';

/** The ledger every paid call is recorded in (git-ignored, with the downloads). */
export const LEDGER_FILE = fileURLToPath(new URL('../data/spend.jsonl', import.meta.url));

export interface SpendReport {
  readonly byProvider: Record<Provider, { spent: number; cap: number; left: number }>;
  readonly byExperiment: { experiment: string; model: string; calls: number; usd: number }[];
}

/** Totals by provider and by experiment and model; batch results are grouped under their experiment. */
export function spendReport(entries: readonly LedgerEntry[]): SpendReport {
  const byProvider = {
    openai: { spent: 0, cap: CAPS.openai, left: 0 },
    anthropic: { spent: 0, cap: CAPS.anthropic, left: 0 },
  };
  const groups = new Map<
    string,
    { experiment: string; model: string; calls: number; usd: number }
  >();
  for (const entry of entries) {
    byProvider[entry.provider].spent += entry.usd;
    const experiment = entry.experiment.split('#')[0] ?? entry.experiment;
    const key = `${experiment}\u0000${entry.model}`;
    const group = groups.get(key) ?? { experiment, model: entry.model, calls: 0, usd: 0 };
    group.calls += 1;
    group.usd += entry.usd;
    groups.set(key, group);
  }
  for (const provider of ['openai', 'anthropic'] as const) {
    const row = byProvider[provider];
    row.left = Math.max(0, row.cap - RESERVE_USD - row.spent);
  }
  return {
    byProvider,
    byExperiment: [...groups.values()].sort((a, b) => b.usd - a.usd),
  };
}

function readLedger(file: string): LedgerEntry[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as LedgerEntry);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const report = spendReport(readLedger(LEDGER_FILE));
  for (const [provider, row] of Object.entries(report.byProvider)) {
    console.log(
      `${provider.padEnd(10)} spent $${row.spent.toFixed(4)} of $${row.cap} (left before the reserve: $${row.left.toFixed(4)})`,
    );
  }
  for (const row of report.byExperiment) {
    console.log(
      `  ${row.experiment.padEnd(28)} ${row.model.padEnd(20)} ${String(row.calls).padStart(6)} calls  $${row.usd.toFixed(4)}`,
    );
  }
}
