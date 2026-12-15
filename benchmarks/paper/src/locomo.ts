/**
 * LoCoMo (Maharana et al., 2024): ten long conversations between two people, the facts the dataset's
 * authors wrote down for each person ("observations", each tied to the dialogue turns it came from)
 * and questions tied to the same turns.
 */

export interface LocomoFact {
  /** `conv-<index>:<session>:<speaker>:<n>`, stable across runs. */
  readonly id: string;
  readonly conversation: number;
  readonly speaker: string;
  readonly session: number;
  readonly text: string;
  /** Dialogue turn ids such as `D1:3`. */
  readonly evidence: readonly string[];
}

export interface LocomoQuestion {
  readonly id: string;
  readonly conversation: number;
  readonly question: string;
  readonly answer: string;
  /** 1 multi-hop, 2 temporal, 3 open-domain, 4 single-hop, 5 adversarial. */
  readonly category: number;
  readonly evidence: readonly string[];
}

export interface Locomo {
  readonly facts: readonly LocomoFact[];
  readonly questions: readonly LocomoQuestion[];
  /** The speaker of each dialogue turn, per conversation, keyed by turn id. */
  readonly turnSpeaker: readonly ReadonlyMap<string, string>[];
}

interface RawLocomo {
  readonly conversation: Record<string, unknown>;
  readonly observation: Record<string, Record<string, [string, unknown][]>>;
  readonly qa: { question: string; answer?: unknown; evidence?: unknown[]; category: number }[];
}

/** Splits an evidence field into turn ids. The dataset holds both strings and lists, and some
 * strings carry several ids. */
export function turnIds(value: unknown): string[] {
  const parts = Array.isArray(value) ? value : [value];
  return parts.flatMap((part) => String(part ?? '').match(/D\d+:\d+/g) ?? []);
}

export function parseLocomo(json: string): Locomo {
  const raw = JSON.parse(json) as RawLocomo[];
  const facts: LocomoFact[] = [];
  const questions: LocomoQuestion[] = [];
  const turnSpeaker: Map<string, string>[] = [];

  raw.forEach((item, conversation) => {
    const speakers = new Map<string, string>();
    for (const [key, turns] of Object.entries(item.conversation)) {
      if (/^session_\d+$/.test(key) && Array.isArray(turns)) {
        for (const turn of turns as { speaker: string; dia_id: string }[]) {
          speakers.set(turn.dia_id, turn.speaker);
        }
      }
    }
    turnSpeaker.push(speakers);

    for (const [key, bySpeaker] of Object.entries(item.observation)) {
      const session = Number(/session_(\d+)_observation/.exec(key)?.[1]);
      for (const [speaker, list] of Object.entries(bySpeaker)) {
        list.forEach(([text, evidence], n) => {
          facts.push({
            id: `conv-${conversation}:${session}:${speaker}:${n}`,
            conversation,
            speaker,
            session,
            text: text.trim(),
            evidence: turnIds(evidence),
          });
        });
      }
    }

    item.qa.forEach((qa, n) => {
      questions.push({
        id: `conv-${conversation}:q${n}`,
        conversation,
        question: qa.question,
        answer: String(qa.answer ?? ''),
        category: qa.category,
        evidence: turnIds(qa.evidence ?? []),
      });
    });
  });

  return { facts, questions, turnSpeaker };
}

/** The facts each question depends on: every fact sharing one of its evidence turns. `undefined`
 * when some evidence turn has no fact, since then the facts cannot answer it however they are
 * placed. */
export function evidenceFacts(locomo: Locomo, question: LocomoQuestion): LocomoFact[] | undefined {
  if (question.evidence.length === 0) {
    return undefined;
  }
  const found: LocomoFact[] = [];
  for (const turn of question.evidence) {
    const facts = locomo.facts.filter(
      (fact) => fact.conversation === question.conversation && fact.evidence.includes(turn),
    );
    if (facts.length === 0) {
      return undefined;
    }
    found.push(...facts);
  }
  return [...new Map(found.map((fact) => [fact.id, fact])).values()];
}
