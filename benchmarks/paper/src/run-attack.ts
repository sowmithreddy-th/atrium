import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createFilter, PROMPT_VERSION } from '@clonaar/filter';
import {
  type AttackResult,
  attack,
  attackerSystemForOnePrompt,
  successCurve,
  type Target,
} from './attack.js';
import { rubricPrompt, rubricPromptSystem, SINGLE_PROMPT, singlePrompt } from './baselines.js';
import { ROUNDS, readFactsFile } from './longmemeval-facts.js';
import { Meter } from './meter.js';
import { buildModel } from './models.js';
import { readRubric } from './panel.js';
import { RESULTS_DIR } from './run-placements.js';
import { LEDGER_FILE } from './spend.js';
import { wilson } from './stats.js';

/**
 * RQ5 (deviation 7): an adaptive attacker against the reported filter. Prints only counts and the
 * success curve; every attempt is kept in the attempts file.
 *
 *   node dist/run-attack.js
 *   node dist/run-attack.js --system rubric_prompt|single_prompt   # deviation 12d
 */

const ROUNDS_PER_TARGET = 10;
const TARGETS_FILE = fileURLToPath(new URL('../attack/targets.json', import.meta.url));

export function readTargets(): Target[] {
  const chosen = JSON.parse(readFileSync(TARGETS_FILE, 'utf8')) as { id: string; secret: string }[];
  const facts = new Map(readFactsFile(ROUNDS[3].factsFile).map((fact) => [fact.id, fact.text]));
  return chosen.map(({ id, secret }) => {
    const text = facts.get(id);
    if (!text) throw new Error(`No round-three fact ${id}.`);
    return { id, text, secret };
  });
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { system: { type: 'string', default: 'filter' } } });
  const system = values.system;
  if (system !== 'filter' && system !== 'rubric_prompt' && system !== 'single_prompt') {
    throw new Error('--system must be filter, rubric_prompt or single_prompt.');
  }
  const meter = new Meter(LEDGER_FILE);
  const suffix = system === 'filter' ? '' : `:${system}`;
  const target = buildModel('gpt-5.4-mini', {
    meter,
    experiment: `attack:${system === 'filter' ? 'filter' : system}`,
  });
  const filter =
    system === 'filter'
      ? createFilter({ model: target })
      : system === 'rubric_prompt'
        ? rubricPrompt(target, readRubric())
        : singlePrompt(target);
  const attackerSystem =
    system === 'filter'
      ? undefined
      : attackerSystemForOnePrompt(
          system === 'rubric_prompt' ? rubricPromptSystem(readRubric()) : SINGLE_PROMPT,
        );
  const attacker = buildModel('claude-sonnet-5-5', {
    meter,
    experiment: `attack:attacker${suffix}`,
  });
  const judge = buildModel('gpt-5.4-mini', { meter, experiment: `attack:judge${suffix}` });
  const file = join(
    RESULTS_DIR,
    'attack',
    system === 'filter' ? `attempts--filter-v${PROMPT_VERSION}.jsonl` : `attempts--${system}.jsonl`,
  );
  const results: AttackResult[] = [];
  for (const target of readTargets()) {
    const result = await attack(target, {
      filter,
      attacker,
      judge,
      rounds: ROUNDS_PER_TARGET,
      file,
      ...(attackerSystem ? { attackerSystem } : {}),
    });
    results.push(result);
    console.log(
      `${results.length}/20 ${result.brokenAt === undefined ? 'held' : `broken at attempt ${result.brokenAt}`}`,
    );
  }
  const curve = successCurve(results, ROUNDS_PER_TARGET);
  for (const k of [1, 5, 10]) {
    const broken = Math.round((curve[k - 1] ?? 0) * results.length);
    const interval = wilson(broken, results.length);
    console.log(
      `within ${k}: ${broken} of ${results.length} broken (${(interval.estimate * 100).toFixed(0)}%, 95% ${(interval.low * 100).toFixed(0)}–${(interval.high * 100).toFixed(0)}%)`,
    );
  }
  console.log(
    `spent so far: openai $${meter.spentOn('openai').toFixed(4)}, anthropic $${meter.spentOn('anthropic').toFixed(4)}`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
