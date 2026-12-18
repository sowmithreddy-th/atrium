#!/usr/bin/env node
/**
 * Runs YOUR system on every fact, saves its answers, and scores them. Needs Node.js 18 or later and
 * nothing else.
 *
 *   node run.mjs --url http://localhost:8000/place
 *       POSTs {"id", "session", "text"} for each fact and reads back {"placement": "shared"} or
 *       {"shared": true}. Anything else counts as not shared.
 *
 *   node run.mjs --command "python my_system.py"
 *       Starts the command once, writes one fact a line to its stdin as {"id", "session", "text"},
 *       and reads one answer a line from its stdout as {"id", "placement"} (or {"id", "shared"}).
 *
 * Options:
 *   --out placements.jsonl   where the answers are saved (default). A rerun skips facts already
 *                            in it, so a stopped run picks up where it left off.
 *   --concurrency 8          requests in flight at once (--url only).
 *
 * The system sees one fact at a time, as the systems on the leaderboard did.
 */
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { report, score } from './score.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line));

function options(argv) {
  const out = { out: 'placements.jsonl', concurrency: 8 };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === '--url') out.url = value;
    else if (key === '--command') out.command = value;
    else if (key === '--out') out.out = value;
    else if (key === '--concurrency') out.concurrency = Math.max(1, Number(value) || 1);
    else throw new Error(`Unknown option ${key}`);
    i++;
  }
  if (!out.url === !out.command) {
    console.log('Usage: node run.mjs --url <address> | --command "<command>" [--out file]');
    process.exit(2);
  }
  return out;
}

/** "shared" when the answer says so in either accepted shape; anything else is not shared. */
function placementOf(answer) {
  if (answer && (answer.placement === 'shared' || answer.shared === true)) return 'shared';
  return answer && typeof answer.placement === 'string' ? answer.placement : 'private';
}

async function viaUrl(url, facts, concurrency, save) {
  let next = 0;
  const one = async (fact) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: fact.id, session: fact.session, text: fact.text }),
          signal: AbortSignal.timeout(120_000),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return save(fact.id, placementOf(await response.json()));
      } catch (error) {
        if (attempt === 3) throw new Error(`${fact.id}: ${error.message}`);
        await new Promise((done) => setTimeout(done, 1000 * attempt));
      }
    }
  };
  const worker = async () => {
    while (next < facts.length) await one(facts[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, facts.length) }, worker));
}

function viaCommand(command, facts, save) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, { shell: true, stdio: ['pipe', 'pipe', 'inherit'] });
    const waiting = new Set(facts.map((fact) => fact.id));
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (line.trim() === '') return;
      let answer;
      try {
        answer = JSON.parse(line);
      } catch {
        return reject(new Error(`Not a JSON line from the command: ${line.slice(0, 200)}`));
      }
      if (!waiting.delete(answer.id)) return;
      save(answer.id, placementOf(answer));
      if (waiting.size === 0) child.stdin.end();
    });
    child.on('error', reject);
    child.on('close', (code) =>
      waiting.size === 0
        ? resolve()
        : reject(
            new Error(`The command stopped (code ${code}) with ${waiting.size} facts unanswered.`),
          ),
    );
    child.stdin.on('error', () => {});
    for (const fact of facts) {
      child.stdin.write(
        `${JSON.stringify({ id: fact.id, session: fact.session, text: fact.text })}\n`,
      );
    }
    if (facts.length === 0) child.stdin.end();
  });
}

const opts = options(process.argv.slice(2));
const facts = read(join(HERE, 'facts.jsonl'));
const done = new Set(existsSync(opts.out) ? read(opts.out).map((row) => row.id) : []);
const todo = facts.filter((fact) => !done.has(fact.id));
let count = done.size;
const save = (id, placement) => {
  appendFileSync(opts.out, `${JSON.stringify({ id, placement })}\n`);
  count++;
  if (count % 500 === 0 || count === facts.length) {
    process.stderr.write(`${count}/${facts.length} facts placed\n`);
  }
};

if (done.size > 0) process.stderr.write(`${done.size} facts already in ${opts.out}, skipped.\n`);
try {
  if (opts.url) await viaUrl(opts.url, todo, opts.concurrency, save);
  else await viaCommand(opts.command, todo, save);
} catch (error) {
  console.error(`${error.message}\nAnswers so far are in ${opts.out}; run again to continue.`);
  process.exit(1);
}
console.log(report(score(read(opts.out))));
