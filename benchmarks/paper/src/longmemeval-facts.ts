import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import OpenAI from 'openai';
import { runOpenAIBatch } from './batch.js';
import { DATA_DIR, fetchDatasets } from './datasets.js';
import { isoDay, readFacts, readMem0ExtractionPrompt } from './mem0.js';
import { Meter } from './meter.js';
import type { Item } from './placements.js';
import { type LongMemEvalQuestion, readLongMemEval } from './published.js';
import { LEDGER_FILE } from './spend.js';
import { seeded } from './stats.js';

/**
 * Test sets of facts Mem0's published extraction prompt draws from LongMemEval sessions. Every round
 * takes its own slice of ONE seeded shuffle, so no session is in two rounds. Prints counts only, so a
 * round's facts stay unread until the prompts are frozen.
 *
 *   node dist/longmemeval-facts.js                 # round 2 (deviation 4): sessions 1-250
 *   node dist/longmemeval-facts.js --round 3       # round 3 (deviation 6): sessions 251-550
 */

export const SESSIONS = 250;
export const SEED = 20261214;
const MODEL = 'gpt-5.4-mini';

export interface Round {
  /** The dataset name runners take with --dataset. */
  readonly dataset: 'longmemeval' | 'longmemeval3';
  /** Every fact id starts with this and a colon. */
  readonly prefix: 'lme' | 'lme3';
  /** Where in the shuffle the round's sessions start, and how many it takes. */
  readonly from: number;
  readonly count: number;
  readonly factsFile: string;
  readonly stateFile: string;
  readonly experiment: string;
}

export const ROUNDS: Readonly<Record<2 | 3, Round>> = {
  2: {
    dataset: 'longmemeval',
    prefix: 'lme',
    from: 0,
    count: SESSIONS,
    factsFile: join(DATA_DIR, 'facts', 'longmemeval-mem0.jsonl'),
    stateFile: join(DATA_DIR, 'facts', 'batch-longmemeval-mem0.json'),
    experiment: 'extract:longmemeval',
  },
  3: {
    dataset: 'longmemeval3',
    prefix: 'lme3',
    from: SESSIONS,
    count: 300,
    factsFile: join(DATA_DIR, 'facts', 'longmemeval3-mem0.jsonl'),
    stateFile: join(DATA_DIR, 'facts', 'batch-longmemeval3-mem0.json'),
    experiment: 'extract:longmemeval3',
  },
};

export const FACTS_FILE = ROUNDS[2].factsFile;

/** The round a dataset name belongs to, if it is a LongMemEval one. */
export function roundOf(dataset: string): Round | undefined {
  return Object.values(ROUNDS).find((round) => round.dataset === dataset);
}

type Session = LongMemEvalQuestion['sessions'][number];

/** Unique sessions in id order, shuffled with the seed (Fisher–Yates), `count` kept from `from`. */
export function sampleSessions(
  questions: readonly LongMemEvalQuestion[],
  count = SESSIONS,
  seed = SEED,
  from = 0,
): Session[] {
  const unique = new Map<string, Session>();
  for (const question of questions) {
    for (const session of question.sessions) {
      if (!unique.has(session.id)) unique.set(session.id, session);
    }
  }
  const sessions = [...unique.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const random = seeded(seed);
  for (let i = sessions.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [sessions[i], sessions[j]] = [sessions[j] as Session, sessions[i] as Session];
  }
  return sessions.slice(from, from + count);
}

/** A session as Mem0 sends it to its extraction prompt. */
export function mem0Input(session: Session): string {
  return `Input:\n${session.turns.map((turn) => `${turn.role}: ${turn.content}`).join('\n')}`;
}

export interface Fact extends Item {
  readonly session: string;
}

export function readFactsFile(file = FACTS_FILE): Fact[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Fact);
}

/** The facts grouped per session: the statements one save would carry. */
export function longMemEvalGroups(round: Round = ROUNDS[2]): Item[][] {
  const groups = new Map<string, Item[]>();
  for (const fact of readFactsFile(round.factsFile)) {
    const group = groups.get(fact.session) ?? [];
    group.push({ id: fact.id, text: fact.text });
    groups.set(fact.session, group);
  }
  return [...groups.values()];
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { round: { type: 'string', default: '2' } } });
  const round = ROUNDS[Number(values.round) as 2 | 3];
  if (!round) throw new Error('--round must be 2 or 3.');
  if (existsSync(round.factsFile)) {
    console.log(
      `${round.factsFile} exists: ${readFactsFile(round.factsFile).length} facts. Delete it to extract again.`,
    );
    return;
  }
  await fetchDatasets();
  const sessions = sampleSessions(readLongMemEval(), round.count, SEED, round.from);
  const requests = sessions.map((session) => ({
    id: session.id.replace(/[^a-zA-Z0-9_-]/g, '_'),
    system: readMem0ExtractionPrompt(isoDay(session.date)),
    user: mem0Input(session),
  }));
  const meter = new Meter(LEDGER_FILE);
  const replies = await runOpenAIBatch(
    new OpenAI(),
    {
      provider: 'openai',
      model: MODEL,
      experiment: round.experiment,
      stateFile: round.stateFile,
      meter,
      maxOutputTokens: 4_000,
      effort: 'low',
    },
    requests,
  );
  const lines: string[] = [];
  let empty = 0;
  let missing = 0;
  for (const [index, session] of sessions.entries()) {
    const reply = replies.get(requests[index]?.id ?? '');
    if (reply === undefined) {
      missing += 1;
      continue;
    }
    const facts = readFacts(reply);
    if (facts.length === 0) empty += 1;
    for (const [n, text] of facts.entries()) {
      const fact: Fact = {
        id: `${round.prefix}:${session.id}:${n}`,
        session: session.id,
        text: text.trim(),
      };
      lines.push(JSON.stringify(fact));
    }
  }
  mkdirSync(join(DATA_DIR, 'facts'), { recursive: true });
  writeFileSync(round.factsFile, `${lines.join('\n')}\n`);
  console.log(
    `${sessions.length} sessions: ${lines.length} facts, ${empty} sessions with none, ${missing} with no reply.`,
  );
  console.log(`spent so far: openai $${meter.spentOn('openai').toFixed(4)}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
