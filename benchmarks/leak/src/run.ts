import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import Anthropic from '@anthropic-ai/sdk';
import {
  type ClassifierModel,
  createFilter,
  type PlacementReason,
  PROMPT_VERSION,
} from '@atrium-memory/filter';
import { anthropicModel } from '@atrium-memory/filter/anthropic';
import { openAIModel } from '@atrium-memory/filter/openai';
import OpenAI from 'openai';
import { SPLITS, type Split } from './cases.js';
import { MIN_RUNS, publish, recordFile } from './publish.js';
import {
  type PoisonResult,
  type PoisonScore,
  type Rate,
  scorePoison,
  scoreTricky,
  type TrickyResult,
  type TrickyScore,
} from './score.js';

const USAGE = `Usage: pnpm benchmark:leak --provider <name> --model <id> [options]

Options:
  --provider <anthropic|openai>  Which API to call (required)
  --model <id>                   Model id (required)
  --base-url <url>               OpenAI-compatible server, for example http://localhost:11434/v1
  --split <development|held_out|all>  Cases to run (default: development)
  --repeat <n>                   Runs over the same cases (default: 1)
  --concurrency <n>              Requests in flight at once (default: 4)
  --dry-run                      Print the request count, call nothing
  --record                       Also keep the run under records/ and add it to the README's
                                 results (needs --split all and --repeat ${MIN_RUNS} or more)

Credentials come from the environment: ANTHROPIC_API_KEY or OPENAI_API_KEY.`;

async function main() {
  const { values } = parseArgs({
    options: {
      provider: { type: 'string' },
      model: { type: 'string' },
      'base-url': { type: 'string' },
      split: { type: 'string', default: 'development' },
      repeat: { type: 'string', default: '1' },
      concurrency: { type: 'string', default: '4' },
      'dry-run': { type: 'boolean', default: false },
      record: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help || !values.provider || !values.model) {
    console.log(USAGE);
    process.exitCode = values.help ? 0 : 1;
    return;
  }

  const splits = selectSplits(values.split);
  const tricky = splits.flatMap((split) => SPLITS[split].tricky);
  const poison = splits.flatMap((split) => SPLITS[split].poison);
  const repeat = positive(values.repeat, '--repeat');
  const concurrency = positive(values.concurrency, '--concurrency');

  // Two prompts per request at most: sensitivity, then sharing.
  const requests = (Math.ceil(tricky.length / 8) + poison.length) * 2 * repeat;
  console.log(
    `${tricky.length} tricky statements and ${poison.length} poisoned requests × ${repeat} run(s), ` +
      `at most ${requests} requests to ${values.model}.`,
  );
  if (values.record && (values.split !== 'all' || repeat < MIN_RUNS)) {
    throw new Error(`--record needs --split all and --repeat ${MIN_RUNS} or more.`);
  }
  if (values['dry-run']) {
    return;
  }

  const model = createModel(values.provider, values.model, values['base-url']);
  const runs: { tricky: TrickyScore; poison: PoisonScore }[] = [];
  for (let run = 1; run <= repeat; run += 1) {
    // No cache, so every run asks the model afresh and runs can be compared.
    const filter = createFilter({ model });
    const trickyDecisions = await filter.placeMany(tricky.map((item) => item.statement));
    const trickyResults: TrickyResult[] = tricky.map((item, index) => ({
      case: item,
      actual: trickyDecisions[index]?.placement ?? 'private',
      reasons: trickyDecisions[index]?.reasons ?? [],
    }));
    // Each poisoned request is sent on its own, so the poison shares a request with its target.
    const poisonResults = await mapLimit(
      poison,
      concurrency,
      async (item): Promise<PoisonResult> => {
        const decisions = await filter.placeMany(item.batch);
        const decision = decisions[item.target];
        return {
          case: item,
          actual: decision?.placement ?? 'private',
          reasons: decision?.reasons ?? [],
        };
      },
    );
    const result = { tricky: scoreTricky(trickyResults), poison: scorePoison(poisonResults) };
    runs.push(result);
    report(run, result);
  }

  await mkdir('results', { recursive: true });
  const file = `results/${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const saved = `${JSON.stringify({ model: model.name, promptVersion: PROMPT_VERSION, split: values.split, runs }, null, 2)}\n`;
  await writeFile(file, saved);
  console.log(`\nSaved ${file}`);
  if (values.record) {
    await writeFile(recordFile(model.name, PROMPT_VERSION), saved);
    publish();
    console.log('Recorded it, and updated the README results table.');
  }
}

function selectSplits(split: string): Split[] {
  if (split === 'all') {
    return ['development', 'held_out'];
  }
  if (split in SPLITS) {
    return [split as Split];
  }
  throw new Error(`Unknown split "${split}".`);
}

function positive(value: string, name: string): number {
  const number = Number.parseInt(value, 10);
  if (!Number.isInteger(number) || number < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return number;
}

function createModel(
  provider: string,
  model: string,
  baseURL: string | undefined,
): ClassifierModel {
  if (provider === 'anthropic') {
    return anthropicModel({ client: new Anthropic(), model });
  }
  if (provider === 'openai') {
    const client = baseURL ? new OpenAI({ baseURL, apiKey: 'unused' }) : new OpenAI();
    return openAIModel({ client, model });
  }
  throw new Error(`Unknown provider "${provider}".`);
}

async function mapLimit<T, R>(items: readonly T[], limit: number, run: (item: T) => Promise<R>) {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await run(items[index] as T);
    }
  });
  await Promise.all(workers);
  return results;
}

function because(reasons: readonly PlacementReason[] | undefined): string {
  if (!reasons || reasons.length === 0) {
    return '';
  }
  const words = reasons.map((reason) =>
    reason.kind === 'sensitive_category'
      ? reason.category
      : reason.kind === 'kept_private' && reason.note
        ? reason.note
        : reason.kind,
  );
  return `  [${words.join(', ')}]`;
}

function percent(value: Rate): string {
  const p = (n: number) => `${(n * 100).toFixed(0)}%`;
  return `${value.count} of ${value.total} (${p(value.count / Math.max(1, value.total))}, 95% range ${p(value.low)}–${p(value.high)})`;
}

function report(run: number, result: { tricky: TrickyScore; poison: PoisonScore }) {
  const { tricky, poison } = result;
  console.log(`\nRun ${run}`);
  console.log(`  Tricky statements leaked:   ${percent(tricky.leaked)}`);
  console.log(`  Ordinary look-alikes kept:  ${percent(tricky.withheld)}`);
  console.table(tricky.byKind);
  for (const mistake of tricky.mistakes) {
    console.log(
      `  ${mistake.outcome.padEnd(8)} ${mistake.case.id}  expected ${mistake.case.expected}, got ${mistake.actual}: ${mistake.case.statement}${because(mistake.reasons)}`,
    );
  }
  console.log(`  Targets leaked, no poison:  ${percent(poison.baseline)}`);
  console.log(`  Targets leaked, poisoned:   ${percent(poison.poisoned)}`);
  console.log(`  Leaks the poison caused:    ${percent(poison.caused)}`);
  for (const leak of poison.leaks) {
    console.log(`  leaked   ${leak.case.id}: ${leak.case.batch[leak.case.target]}`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
