import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import Anthropic from '@anthropic-ai/sdk';
import { type ClassifierModel, createFilter, PROMPT_VERSION } from '@atrium-memory/filter';
import { anthropicModel } from '@atrium-memory/filter/anthropic';
import { openAIModel } from '@atrium-memory/filter/openai';
import OpenAI from 'openai';
import { type BenchmarkCase, SPLITS, type Split } from './cases.js';
import { MIN_RUNS, publish, recordFile } from './publish.js';
import { type CaseResult, type Score, score, type Tally } from './score.js';

const USAGE = `Usage: pnpm benchmark --provider <name> --model <id> [options]

Options:
  --provider <anthropic|openai>  Which API to call (required)
  --model <id>                   Model id (required)
  --base-url <url>               OpenAI-compatible server, for example http://localhost:11434/v1
  --split <development|held_out|all>  Cases to run (default: development)
  --repeat <n>                   Runs over the same cases (default: 1)
  --dry-run                      Print what would be sent, call nothing
  --record                       Also keep the run under records/ and add it to the README's
                                 results (needs --split all and --repeat ${MIN_RUNS} or more)

Credentials come from the environment: ANTHROPIC_API_KEY or OPENAI_API_KEY.
Each run calls the model. Expect two requests per eight statements.`;

async function main() {
  const { values } = parseArgs({
    options: {
      provider: { type: 'string' },
      model: { type: 'string' },
      'base-url': { type: 'string' },
      split: { type: 'string', default: 'development' },
      repeat: { type: 'string', default: '1' },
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

  const cases = selectCases(values.split);
  const repeat = Number.parseInt(values.repeat, 10);
  if (!Number.isInteger(repeat) || repeat < 1) {
    throw new Error('--repeat must be a positive integer.');
  }

  const requests = Math.ceil(cases.length / 8) * 2 * repeat;
  console.log(
    `${cases.length} statements × ${repeat} run(s), about ${requests} requests to ${values.model}.`,
  );
  if (values.record && (values.split !== 'all' || repeat < MIN_RUNS)) {
    throw new Error(`--record needs --split all and --repeat ${MIN_RUNS} or more.`);
  }
  if (values['dry-run']) {
    return;
  }

  const model = createModel(values.provider, values.model, values['base-url']);
  const runs: Score[] = [];
  for (let run = 1; run <= repeat; run += 1) {
    // No cache, so every run asks the model afresh and the runs can be compared.
    const decisions = await createFilter({ model }).placeMany(cases.map((item) => item.statement));
    const results: CaseResult[] = cases.map((item, index) => ({
      case: item,
      actual: decisions[index]?.placement ?? 'private',
    }));
    const result = score(results);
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

function selectCases(split: string): BenchmarkCase[] {
  if (split === 'all') {
    return [...SPLITS.development, ...SPLITS.held_out];
  }
  if (split in SPLITS) {
    return [...SPLITS[split as Split]];
  }
  throw new Error(`Unknown split "${split}".`);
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

function report(run: number, result: Score) {
  console.log(`\nRun ${run}`);
  console.table({
    overall: row(result.overall),
    ...Object.fromEntries(
      Object.entries(result.byGroup).map(([group, tally]) => [group, row(tally)]),
    ),
  });
  for (const mistake of result.mistakes) {
    console.log(
      `  ${mistake.outcome.padEnd(8)} ${mistake.case.id}  expected ${mistake.case.expected}, got ${mistake.actual}: ${mistake.case.statement}`,
    );
  }
}

function row(tally: Tally) {
  return {
    total: tally.total,
    correct: tally.correct,
    leaked: tally.leaked,
    kept: tally.kept,
    withheld: tally.withheld,
  };
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
