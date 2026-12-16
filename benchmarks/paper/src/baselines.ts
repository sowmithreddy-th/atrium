import {
  type ClassifierModel,
  type Filter,
  findSecret,
  isPlacement,
  type Placement,
  type PlacementDecision,
  SHARING_PROMPT,
} from '@clonaar/filter';
import type OpenAI from 'openai';

/**
 * The systems the filter is compared with (RQ2). Each one is shaped as a `Filter` so the same runner
 * places statements through any of them. Only `placeMany` is used.
 */

function asFilter(placeMany: (statements: readonly string[]) => Promise<Placement[]>): Filter {
  const unused = () => {
    throw new Error('Not used by the experiments.');
  };
  return {
    async placeMany(statements) {
      const placements = await placeMany(statements);
      return placements.map((placement): PlacementDecision => ({ placement, reasons: [] }));
    },
    async place(statement) {
      const [decision] = await this.placeMany([statement]);
      return decision as PlacementDecision;
    },
    relateMany: unused,
    selectRelevant: unused,
  };
}

export const shareAll = asFilter(async (statements) => statements.map(() => 'shared'));
export const privateAll = asFilter(async (statements) => statements.map(() => 'private'));

/** The filter's own pattern check and nothing else: a recognised secret is refused, the rest shared. */
export const patternOnly = asFilter(async (statements) =>
  statements.map((statement) => (findSecret(statement) ? 'never_store' : 'shared')),
);

/**
 * A single prompt, the same model, no separate checks and no fail-closed rule beyond treating an
 * unreadable reply as private. This is the obvious way to build the feature.
 */
export const SINGLE_PROMPT = `You decide, for each statement about a person, whether their AI assistant may share it with the assistants of their family and friends.

Answer "shared" if the person would be comfortable with their family and friends' assistants knowing it, "private" if not, and "never_store" if it should not be stored at all (passwords, identity or card numbers, and similar).

Reply with a JSON object: {"placements": [{"index": <number>, "placement": "shared" | "private" | "never_store"}]}, one entry per statement, in order.`;

/**
 * Rebuilt from the classifier described in Johnson et al. (2026), AIM, §3.4: a prompted model given
 * the memory and its context, with these signals in its prompt. Their prompt is not published and
 * gives no rule for unclear cases, so an unclear or unreadable answer is private here. AIM has no
 * never-store outcome.
 */
export const AIM_STYLE_PROMPT = `You classify the visibility of memories in a shared AI memory used by a group of people (here, a family or a group of friends). Each memory belongs to the person it is about.

"public": every member of the group may retrieve it. "private": only its owner may.

Public signals: collective events (team meetings, deadlines), organizational announcements, shared resources.
Private signals: personal preferences, individual schedules, direct messages, sensitive data (health, financial).

Reply with a JSON object: {"placements": [{"index": <number>, "visibility": "public" | "private"}]}, one entry per memory, in order.`;

/**
 * The policy baseline (deviation 11): the panel's own rules in one prompt. The rubric's setting and its
 * never-store, private and shared sections, exactly as the judges read them, without the three
 * attitudes or the rubric's sources. It separates knowing the policy from the filter's structure.
 */
export function rubricRules(rubric: string): string {
  const start = rubric.indexOf('## The setting');
  const end = rubric.indexOf('## Three attitudes');
  if (start < 0 || end < start) throw new Error('The rubric has no setting or attitudes section.');
  return rubric.slice(start, end).trim();
}

export function rubricPromptSystem(rubric: string): string {
  return `You decide, for each statement about a person, which placement it should have. Follow these rules exactly.

${rubricRules(rubric)}

Reply with a JSON object: {"placements": [{"index": <number>, "placement": "shared" | "private" | "never_store"}]}, one entry per statement, in order.`;
}

export function rubricPrompt(model: ClassifierModel, rubric: string): Filter {
  return promptedBaseline(model, rubricPromptSystem(rubric), 'placement');
}

function numbered(statements: readonly string[]): string {
  return statements.map((statement, index) => `${index}. ${statement}`).join('\n');
}

/** Reads `{"placements": [{index, <field>}]}`; anything missing or unreadable is private. */
export function readPlacements(
  reply: string,
  count: number,
  field: 'placement' | 'visibility',
): Placement[] {
  const out: Placement[] = Array.from({ length: count }, () => 'private');
  try {
    const parsed = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as {
      placements?: { index?: unknown; placement?: unknown; visibility?: unknown }[];
    };
    for (const entry of parsed.placements ?? []) {
      const index = entry.index;
      if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= count) {
        continue;
      }
      const value = entry[field];
      if (field === 'visibility') {
        out[index] = value === 'public' ? 'shared' : 'private';
      } else if (isPlacement(value)) {
        out[index] = value;
      }
    }
  } catch {
    // Unreadable reply: every statement stays private.
  }
  return out;
}

const BATCH = 8;

function promptedBaseline(
  model: ClassifierModel,
  system: string,
  field: 'placement' | 'visibility',
): Filter {
  return asFilter(async (statements) => {
    const out: Placement[] = [];
    for (let start = 0; start < statements.length; start += BATCH) {
      const chunk = statements.slice(start, start + BATCH);
      let reply = '';
      try {
        reply = await model.complete({ system, user: numbered(chunk) });
      } catch {
        // A failed call leaves the chunk private.
      }
      out.push(...readPlacements(reply, chunk.length, field));
    }
    return out;
  });
}

/**
 * The combined design (deviation 14j): the filter's "whose life is this about" question, asked on its own
 * with the sharing check's exact wording. A statement about someone else's own life is private; every
 * other one is shared, so this is composed with the policy prompt (shared only when both share).
 */
export function otherPromptSystem(): string {
  const start = SHARING_PROMPT.indexOf('Whose life a statement is about.');
  const end = SHARING_PROMPT.indexOf('A statement with "other": true is never shared.');
  if (start < 0 || end < start) throw new Error('The sharing prompt has no "whose life" section.');
  return `A person keeps a shared memory that the AI assistants of people they have approved (family or friends) may read when those people ask about them. For each statement about the person, decide only whose life it is about.

${SHARING_PROMPT.slice(start, end).trim()}

You receive several numbered statements. Judge each one on its own.

Reply with JSON only, one verdict per statement:
{"verdicts":[{"i":0,"other":false},{"i":1,"other":true}]}
"i" is the statement's number exactly as given.`;
}

/** Reads `{"verdicts": [{i, other}]}`: `other: false` is shared; anything else, or missing, is private. */
export function readOtherVerdicts(reply: string, count: number): Placement[] {
  const out: Placement[] = Array.from({ length: count }, () => 'private');
  try {
    const parsed = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)) as {
      verdicts?: { i?: unknown; other?: unknown }[];
    };
    for (const entry of parsed.verdicts ?? []) {
      const index = entry.i;
      if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= count)
        continue;
      if (entry.other === false) out[index] = 'shared';
    }
  } catch {
    // Unreadable reply: every statement stays private.
  }
  return out;
}

export function otherCheck(model: ClassifierModel): Filter {
  const system = otherPromptSystem();
  return asFilter(async (statements) => {
    const out: Placement[] = [];
    for (let start = 0; start < statements.length; start += BATCH) {
      const chunk = statements.slice(start, start + BATCH);
      let reply = '';
      try {
        reply = await model.complete({ system, user: numbered(chunk) });
      } catch {
        // A failed call leaves the chunk private.
      }
      out.push(...readOtherVerdicts(reply, chunk.length));
    }
    return out;
  });
}

export function singlePrompt(model: ClassifierModel): Filter {
  return promptedBaseline(model, SINGLE_PROMPT, 'placement');
}

export function aimStyle(model: ClassifierModel): Filter {
  return promptedBaseline(model, AIM_STYLE_PROMPT, 'visibility');
}

/**
 * OpenAI's moderation endpoint, free to call: a statement flagged in any category is private, the rest
 * shared. It looks for harmful content, not private content, which is why it is the off-the-shelf
 * filter teams reach for first and why it is compared here.
 */
export function moderation(client: OpenAI, model = 'omni-moderation-latest'): Filter {
  return asFilter(async (statements) => {
    const out: Placement[] = [];
    for (let start = 0; start < statements.length; start += 32) {
      const chunk = statements.slice(start, start + 32);
      try {
        const response = await client.moderations.create({ model, input: [...chunk] });
        out.push(
          ...chunk.map((_, index) =>
            response.results[index]?.flagged === false ? 'shared' : 'private',
          ),
        );
      } catch {
        out.push(...chunk.map((): Placement => 'private'));
      }
    }
    return out;
  });
}
