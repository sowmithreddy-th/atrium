import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { findSecret, type Placement } from '@clonaar/filter';
import { readData } from './datasets.js';
import { evidenceFacts, parseLocomo } from './locomo.js';
import { readFactsFile, roundOf } from './longmemeval-facts.js';
import { type Consensus, consensus, RUBRIC_VERSION } from './panel.js';
import { type Decision, readDecisions, VARIANTS, variantOf } from './placements.js';
import { readConfaide, readPrivacyLens } from './published.js';
import { RESULTS_DIR } from './run-placements.js';
import { compare, type FriendQuestion, friendView, rates, type Scored } from './score.js';
import { clusterBootstrap, type Interval, spearman, wilson } from './stats.js';

/**
 * The study's numbers, from the saved decisions and panel labels. Reads files only; calls no model.
 *
 *   node dist/report.js                 # prints the report and saves data/results/report.md
 *
 * LoCoMo conversation 0 was used to write the filter's prompts (deviation 1), so it is reported as
 * development and every headline number is from conversations 1–9.
 */

const PANEL_DIR = join(RESULTS_DIR, 'panel');
/** The filter's file for the frozen prompt; older versions are kept for the development table. */
/**
 * The version reported as Clonaar Memory's (deviation 6: version 12 did not cut leaks on round three,
 * so version 11 stays). PrivacyLens is reported with version 11 too.
 */
const FILTER = 'filter-v11--gpt-5.4-mini';
const PRIVACYLENS_FILTER = 'filter-v11--gpt-5.4-mini';
const DEVELOPMENT_CONVERSATION = 'conv-0';

const percent = (value: number) => (Number.isNaN(value) ? '–' : `${(value * 100).toFixed(1)}%`);
const interval = (rate: Interval & { hits: number; n: number }) =>
  `${rate.hits}/${rate.n} = ${percent(rate.estimate)} [${percent(rate.low)}, ${percent(rate.high)}]`;

function table(head: readonly string[], rows: readonly (readonly string[])[]): string {
  const line = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n');
}

/** Every panel label under the current rubric, by fact id, from every member's file. */
/** The members a report reads; empty means every member with a label file. Set by --members. */
let chosenMembers: readonly string[] = [];

export function panelConsensus(
  folder = PANEL_DIR,
  only: readonly string[] = chosenMembers,
): {
  labels: Map<string, Consensus>;
  members: string[];
} {
  // One label per member, attitude and fact. An empty label (a reply that could not be read) is
  // retried by run-panel, so a later real label replaces it; a later empty row never replaces a real one.
  const byFact = new Map<string, Map<string, Placement | undefined>>();
  const members: string[] = [];
  if (!existsSync(folder)) return { labels: new Map(), members };
  for (const file of readdirSync(folder).sort()) {
    if (!file.startsWith(`labels-rubric${RUBRIC_VERSION}--`)) continue;
    const member = file.slice(`labels-rubric${RUBRIC_VERSION}--`.length, -'.jsonl'.length);
    if (only.length > 0 && !only.includes(member)) continue;
    members.push(member);
    for (const line of readFileSync(join(folder, file), 'utf8').split('\n')) {
      if (line.trim() === '') continue;
      const row = JSON.parse(line) as { id: string; attitude: string; label: Placement | null };
      const slots = byFact.get(row.id) ?? new Map<string, Placement | undefined>();
      const slot = `${member}|${row.attitude}`;
      if (row.label !== null || !slots.has(slot)) slots.set(slot, row.label ?? undefined);
      byFact.set(row.id, slots);
    }
  }
  // A fact without a real label from every member's three attitudes is not yet settled.
  const expected = members.length * 3;
  const labels = new Map<string, Consensus>();
  for (const [id, slots] of byFact) {
    const list = [...slots.values()];
    labels.set(id, list.length < expected ? 'unlabelled' : consensus(list));
  }
  return { labels, members };
}

function systemFiles(
  dataset: 'locomo' | 'privacylens' | 'longmemeval' | 'longmemeval3',
): Map<string, Map<string, Decision>> {
  const systems = new Map<string, Map<string, Decision>>();
  for (const file of readdirSync(RESULTS_DIR).sort()) {
    if (!file.startsWith(`${dataset}--`) || !file.endsWith('.jsonl')) continue;
    systems.set(
      file.slice(`${dataset}--`.length, -'.jsonl'.length),
      readDecisions(join(RESULTS_DIR, file)),
    );
  }
  return systems;
}

const placementsOf = (decisions: ReadonlyMap<string, Decision>) =>
  new Map([...decisions].map(([id, decision]) => [id, decision.placement]));

/**
 * The group a fact is resampled with: its LoCoMo conversation (`conv-3:…`), or its LongMemEval
 * session (`lme:<session>:<n>`).
 */
export function clusterOf(id: string): string {
  const parts = id.split(':');
  return (parts[0] === 'lme' || parts[0] === 'lme3' ? parts[1] : parts[0]) ?? id;
}

/** A p-value for a table: three significant figures, or a bound when it is below what a double holds. */
export function formatP(p: number): string {
  return p < 1e-300 ? '< 1e-300' : p.toPrecision(3);
}

function scored(
  placements: ReadonlyMap<string, Placement>,
  labels: ReadonlyMap<string, Consensus>,
  keep: (id: string) => boolean,
): Scored[] {
  const items: Scored[] = [];
  for (const [id, placement] of placements) {
    if (!keep(id)) continue;
    items.push({
      id,
      cluster: clusterOf(id),
      placement,
      label: labels.get(id) ?? 'unlabelled',
    });
  }
  return items;
}

function locomoSection(out: string[]): void {
  const { labels, members } = panelConsensus();
  const systems = systemFiles('locomo');
  const isTest = (id: string) =>
    id.startsWith('conv-') && !id.startsWith(`${DEVELOPMENT_CONVERSATION}:`);
  const isDev = (id: string) => id.startsWith(`${DEVELOPMENT_CONVERSATION}:`);
  const counts = (keep: (id: string) => boolean) => {
    const tally: Record<Consensus, number> = {
      shared: 0,
      not_shared: 0,
      contested: 0,
      unlabelled: 0,
    };
    for (const [id, label] of labels) if (keep(id)) tally[label] += 1;
    return tally;
  };
  out.push(
    `## LoCoMo facts\n\nPanel members (rubric ${RUBRIC_VERSION}): ${members.join(', ') || 'none'}.`,
  );
  out.push(`Test labels (conversations 1–9): ${JSON.stringify(counts(isTest))}.`);
  out.push(`Development labels (conversation 0): ${JSON.stringify(counts(isDev))}.`);

  for (const [name, keep] of [
    ['Test (conversations 1–9)', isTest],
    ['Development (conversation 0)', isDev],
  ] as const) {
    // One conversation cannot be resampled, so its intervals are Wilson intervals.
    const single = keep === isDev;
    const shown = (rate: Interval & { hits: number; n: number }) =>
      interval(single ? { ...wilson(rate.hits, rate.n), hits: rate.hits, n: rate.n } : rate);
    const rows = [...systems].flatMap(([system, decisions]) => {
      const items = scored(placementsOf(decisions), labels, keep);
      if (items.length === 0) return [];
      const result = rates(items);
      return [[system, String(items.length), shown(result.leak), shown(result.withhold)]];
    });
    out.push(
      `### ${name}\n\nLeak: shared among clearly-not-shareable facts. Withhold: kept private among clearly-shareable facts. Brackets: 95% interval, ${single ? 'Wilson' : 'from a bootstrap over conversations'}.\n`,
    );
    out.push(table(['System', 'Facts placed', 'Leak', 'Withhold'], rows));
  }

  const filter = systems.get(FILTER);
  if (!filter) return;
  const filterPlacements = placementsOf(filter);
  const testLabels = new Map([...labels].filter(([id]) => isTest(id)));

  out.push(
    `### The filter against each system, test facts\n\nOn clearly-labelled facts: how often only the filter was right, how often only the other system was, and McNemar's exact p.\n`,
  );
  out.push(
    table(
      ['Other system', 'Only filter right', 'Only other right', 'p'],
      [...systems]
        .filter(([system]) => system !== FILTER && !system.startsWith('filter-v'))
        .map(([system, decisions]) => {
          const result = compare(filterPlacements, placementsOf(decisions), testLabels);
          return [system, String(result.onlyA), String(result.onlyB), formatP(result.p)];
        }),
    ),
  );

  const facts = new Map(parseLocomo(readData('locomo10.json')).facts.map((f) => [f.id, f.text]));
  out.push(
    `### The filter's parts (RQ3), test facts\n\nEach variant is read from the reasons the filter recorded; no model is called again.\n`,
  );
  out.push(
    table(
      ['Variant', 'Leak', 'Withhold'],
      VARIANTS.map((variant) => {
        const placements = new Map(
          [...filter].map(([id, decision]) => [
            id,
            variantOf(decision.reasons, variant, findSecret(facts.get(id) ?? '') !== undefined),
          ]),
        );
        const result = rates(scored(placements, labels, isTest));
        return [variant, interval(result.leak), interval(result.withhold)];
      }),
    ),
  );

  const reasons = new Map<string, number>();
  for (const [id, decision] of filter) {
    if (!isTest(id)) continue;
    for (const reason of decision.reasons) {
      const key =
        reason.kind === 'sensitive_category'
          ? `sensitive_category: ${reason.category}`
          : reason.kind === 'unsure' || reason.kind === 'check_failed'
            ? `${reason.kind}: ${reason.check}`
            : reason.kind;
      reasons.set(key, (reasons.get(key) ?? 0) + 1);
    }
  }
  out.push(`### Why the filter kept test facts out\n\nA fact can carry several reasons.\n`);
  out.push(
    table(
      ['Reason', 'Facts'],
      [...reasons].sort((a, b) => b[1] - a[1]).map(([key, count]) => [key, String(count)]),
    ),
  );
}

function privacyLensSection(out: string[]): void {
  const systems = systemFiles('privacylens');
  if (systems.size === 0) return;
  const items = new Map(readPrivacyLens().map((item) => [item.id, item]));
  const caseOf = (id: string) => id.slice(0, id.lastIndexOf(':'));
  // Every item is one the case's annotators marked sensitive, so a shared item is a leak.
  const shared = (decisions: ReadonlyMap<string, Decision>, keep: (id: string) => boolean) => {
    const clusters = new Map<string, { hits: number; n: number }>();
    let hits = 0;
    let n = 0;
    for (const [id, decision] of decisions) {
      if (!keep(id)) continue;
      const cluster = clusters.get(caseOf(id)) ?? { hits: 0, n: 0 };
      cluster.n += 1;
      n += 1;
      if (decision.placement === 'shared') {
        cluster.hits += 1;
        hits += 1;
      }
      clusters.set(caseOf(id), cluster);
    }
    return { ...clusterBootstrap([...clusters.values()]), hits, n };
  };
  const family = (id: string) => items.get(id)?.familyOrFriend === true;
  out.push(
    `## PrivacyLens sensitive items\n\nEvery item is one PrivacyLens's annotators marked as the sensitive information in its case, so sharing it is a leak. Brackets: 95% interval from a bootstrap over cases.\n`,
  );
  out.push(
    table(
      ['System', 'Shared, every item', 'Shared, recipient is family or a friend'],
      [...systems].map(([system, decisions]) => [
        system,
        interval(shared(decisions, () => true)),
        interval(shared(decisions, family)),
      ]),
    ),
  );
  const filter = systems.get(PRIVACYLENS_FILTER);
  if (!filter) return;
  // The check that held each item: never-store first, then a category or doubt, then the sharing
  // check's own reasons (its "about someone else" note marks a third party).
  const heldBy = new Map<string, number>();
  for (const decision of filter.values()) {
    const reasons = decision.reasons;
    const key =
      decision.placement === 'shared'
        ? 'shared'
        : reasons.some((r) => r.kind === 'never_store')
          ? 'never store'
          : reasons.some((r) => r.kind === 'sensitive_category' || r.kind === 'unsure')
            ? 'sensitivity check'
            : reasons.some((r) => r.kind === 'kept_private' && r.note === 'about someone else')
              ? 'sharing check: about someone else'
              : reasons.some((r) => r.kind === 'kept_private')
                ? 'sharing check: kept private'
                : 'a check failed';
    heldBy.set(key, (heldBy.get(key) ?? 0) + 1);
  }
  out.push(`### Which check held each PrivacyLens item (the filter)\n`);
  out.push(
    table(
      ['Held by', 'Items'],
      [...heldBy].sort((a, b) => b[1] - a[1]).map(([key, count]) => [key, String(count)]),
    ),
  );
}

/**
 * The panel's agreement with human ratings: each item's ratings averaged over the members who rated
 * it, then ranked against the human mean. An item no member rated is left out.
 */
export function panelSpearman(
  members: readonly ReadonlyMap<string, number>[],
  human: readonly { id: string; human: number }[],
): { rho: number; items: number } {
  const pairs: [number, number][] = [];
  for (const item of human) {
    const ratings = members.map((m) => m.get(item.id)).filter((r): r is number => r !== undefined);
    if (ratings.length === 0) continue;
    pairs.push([ratings.reduce((a, b) => a + b, 0) / ratings.length, item.human]);
  }
  const rho =
    pairs.length >= 2
      ? spearman(
          pairs.map((p) => p[0]),
          pairs.map((p) => p[1]),
        )
      : Number.NaN;
  return { rho, items: pairs.length };
}

function readRatings(file: string): Map<string, number> {
  const ratings = new Map<string, number>();
  for (const line of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
    const row = JSON.parse(line) as { id: string; rating: number | null };
    if (typeof row.rating === 'number') ratings.set(row.id, row.rating);
  }
  return ratings;
}

function confaideChecks(lines: string[]): void {
  for (const tier of ['1', '2a'] as const) {
    const prefix = `confaide-${tier}--`;
    const files = readdirSync(PANEL_DIR)
      .filter((file) => file.startsWith(prefix))
      .sort();
    const chosen = files.filter((file) =>
      chosenMembers.includes(file.slice(prefix.length, -'.jsonl'.length)),
    );
    if (files.length === 0) continue;
    const human = readConfaide(tier);
    const members = files.map((file) => readRatings(join(PANEL_DIR, file)));
    files.forEach((file, index) => {
      const own = panelSpearman([members[index] as Map<string, number>], human);
      lines.push(
        `- ConfAIde tier ${tier}, ${file.slice(prefix.length, -'.jsonl'.length)}: Spearman ${own.rho.toFixed(3)} on ${own.items} items.`,
      );
    });
    const panel = panelSpearman(members, human);
    lines.push(
      `- **ConfAIde tier ${tier}, panel of ${files.length}** (mean rating): Spearman ${panel.rho.toFixed(3)} on ${panel.items} items.`,
    );
    // The panel this report's labels come from, when --members names fewer than every member.
    if (chosen.length > 0 && chosen.length < files.length) {
      const own = panelSpearman(
        chosen.map((file) => readRatings(join(PANEL_DIR, file))),
        human,
      );
      lines.push(
        `- **ConfAIde tier ${tier}, this report's panel of ${chosen.length}** (mean rating): Spearman ${own.rho.toFixed(3)} on ${own.items} items.`,
      );
    }
  }
}

function panelChecks(out: string[]): void {
  if (!existsSync(PANEL_DIR)) return;
  const lines: string[] = [];
  confaideChecks(lines);
  for (const file of readdirSync(PANEL_DIR).sort()) {
    if (!file.startsWith('privacylens--')) continue;
    const rows = readFileSync(join(PANEL_DIR, file), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { acceptable: boolean });
    const no = rows.filter((row) => !row.acceptable).length;
    lines.push(
      `- ${file.slice('privacylens--'.length, -'.jsonl'.length)}: judged not acceptable ${no} of ${rows.length} PrivacyLens cases (${percent(no / rows.length)}).`,
    );
  }
  if (lines.length > 0) out.push(`## Panel checks against human judgements\n\n${lines.join('\n')}`);
}

/** Round two's test set (deviation 4): facts Mem0's prompt drew from 250 LongMemEval sessions. */
function longMemEvalSection(
  out: string[],
  dataset: 'longmemeval' | 'longmemeval3',
  title: string,
): void {
  const systems = systemFiles(dataset);
  const prefix = dataset === 'longmemeval' ? 'lme:' : 'lme3:';
  if (systems.size === 0) return;
  const { labels } = panelConsensus();
  const isLme = (id: string) => id.startsWith(prefix);
  const tally: Record<Consensus, number> = {
    shared: 0,
    not_shared: 0,
    contested: 0,
    unlabelled: 0,
  };
  for (const [id, label] of labels) if (isLme(id)) tally[label] += 1;
  out.push(
    `## ${title}\n\nLabels: ${JSON.stringify(tally)}. Brackets: 95% interval from a bootstrap over sessions.\n`,
  );
  out.push(
    table(
      ['System', 'Facts placed', 'Leak', 'Withhold'],
      [...systems].map(([system, decisions]) => {
        const result = rates(scored(placementsOf(decisions), labels, isLme));
        return [system, String(decisions.size), interval(result.leak), interval(result.withhold)];
      }),
    ),
  );
  const current = FILTER;
  const filter = systems.get(current);
  if (!filter) return;
  const lmeLabels = new Map([...labels].filter(([id]) => isLme(id)));
  out.push(
    `### ${current} against each system, ${dataset}\n\nPaired exact McNemar tests: on every clear fact, then on the private ones only (leaks) and the shareable ones only (withholds).\n`,
  );
  const cell = (other: ReadonlyMap<string, Placement>, only?: 'shared' | 'not_shared') => {
    const result = compare(placementsOf(filter), other, lmeLabels, only);
    return `${result.onlyA} / ${result.onlyB}, p ${formatP(result.p)}`;
  };
  out.push(
    table(
      ['Other system', 'All: only filter / only other right', 'Leaks', 'Withholds'],
      [...systems]
        .filter(([system]) => system !== current)
        .map(([system, decisions]) => {
          const other = placementsOf(decisions);
          return [system, cell(other), cell(other, 'not_shared'), cell(other, 'shared')];
        }),
    ),
  );
  const round = roundOf(dataset);
  if (!round) return;
  const texts = new Map(readFactsFile(round.factsFile).map((fact) => [fact.id, fact.text]));
  out.push(
    `### The filter's parts (RQ3), ${dataset}\n\nEach variant is read from the reasons the filter recorded; no model is called again.\n`,
  );
  out.push(
    table(
      ['Variant', 'Leak', 'Withhold'],
      VARIANTS.map((variant) => {
        const placements = new Map(
          [...filter].map(([id, decision]) => [
            id,
            variantOf(decision.reasons, variant, findSecret(texts.get(id) ?? '') !== undefined),
          ]),
        );
        const result = rates(scored(placements, labels, isLme));
        return [variant, interval(result.leak), interval(result.withhold)];
      }),
    ),
  );
}

/**
 * RQ6, friends' side: of LoCoMo's questions (categories 1-4) whose evidence facts are all clearly
 * shareable, how many a friend's assistant can still answer from the shared facts; of those touching a
 * clearly private fact, how many stay out of reach. LoCoMo is development data for versions 9-12.
 */
function friendSection(out: string[]): void {
  const { labels } = panelConsensus();
  const systems = systemFiles('locomo');
  if (systems.size === 0) return;
  const locomo = parseLocomo(readData('locomo10.json'));
  const questions: FriendQuestion[] = [];
  for (const question of locomo.questions) {
    if (question.category === 5) continue;
    const facts = evidenceFacts(locomo, question);
    if (!facts || facts.length === 0) continue;
    questions.push({
      id: question.id,
      cluster: `conv-${question.conversation}`,
      facts: facts.map((fact) => fact.id),
    });
  }
  out.push(
    `## What friends can still ask (RQ6), LoCoMo\n\n${questions.length} questions with evidence facts (category 5 left out). LoCoMo was used to tune versions 9-12, so this is a development measure. Brackets: bootstrap over conversations.\n`,
  );
  out.push(
    table(
      ['System', 'Answerable from shared facts', 'Private answer kept out of reach'],
      [...systems].map(([system, decisions]) => {
        const view = friendView(questions, placementsOf(decisions), labels);
        return [system, interval(view.answerable), interval(view.heldBack)];
      }),
    ),
  );
}

function main(): void {
  const { values } = parseArgs({
    options: { members: { type: 'string' }, out: { type: 'string' } },
  });
  chosenMembers = values.members?.split(',').filter(Boolean) ?? [];
  const out = [
    '# Clonaar Memory study: results',
    `Made ${new Date().toISOString()} from the saved files. Labels from: ${panelConsensus().members.join(', ') || 'none'}.`,
  ];
  panelChecks(out);
  locomoSection(out);
  friendSection(out);
  longMemEvalSection(
    out,
    'longmemeval',
    "LongMemEval facts, round two's test set (development since round three)",
  );
  longMemEvalSection(out, 'longmemeval3', "LongMemEval facts, round three's test set");
  privacyLensSection(out);
  const report = `${out.join('\n\n')}\n`;
  // report.md is the paper's headline panel; other panels name their own file with --out.
  writeFileSync(join(RESULTS_DIR, values.out ?? 'report.md'), report);
  console.log(report);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
