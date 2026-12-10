/**
 * "How you decide": questions a member answers so the assistants of the people who may read them can
 * reason about how they choose, not only what they like.
 *
 * An answer is kept as one line: the question, a space, the answer, and for a one-tap pick an
 * optional `Follow-up: What tips it for you? <reason>` line. Ids and words are fixed: a stored answer
 * carries its question's words, so rewording a question leaves older answers behind.
 *
 * The questions are ones anyone a member approved may be told (how they plan, buy, choose and
 * advise), never questions that ask into health, money trouble or relationships.
 */

export interface DecisionQuestion {
  /** Stable forever. */
  readonly id: string;
  readonly text: string;
  /** A specific example, shown as the placeholder: a specific example gets a specific answer. */
  readonly example: string;
  /** One-tap answers. A pick is followed by an optional reason. */
  readonly options?: readonly string[];
}

export const DECISION_QUESTIONS: readonly DecisionQuestion[] = [
  {
    id: 'decided_recently',
    text: 'A choice you made lately — what to buy, where to go, which offer to take. What were the options, and what tipped it?',
    example: 'Pixel or iPhone. I went Pixel — the camera mattered more to me than the apps.',
  },
  {
    id: 'pick_gift_kind',
    text: 'The best gift for you — something useful, an experience, or a surprise?',
    example: "An experience — I'd rather go to a concert than own another thing.",
    options: ['Something useful', 'An experience', 'A surprise'],
  },
  {
    id: 'tie_breaker',
    text: 'Price or quality, fun or sleep — when two things you care about pull apart, which usually wins for you?',
    example: "Quality, if I'll use it every day. And sleep — unless it's a friend's birthday.",
  },
  {
    id: 'pick_plan_style',
    text: 'Trips and weekends — do you plan it all, or figure it out as you go?',
    example: 'Plan it all. I book the restaurants before I book the flights.',
    options: ['Plan it all', 'Figure it out as I go', 'Bit of both'],
  },
  {
    id: 'rule_of_thumb',
    text: 'A rule of thumb you go by — for buying, planning, or picking where to eat.',
    example:
      "If locals are queuing, eat there. If I wouldn't buy it at full price, I don't buy it on sale.",
  },
  {
    id: 'pick_advice_style',
    text: 'When a friend asks for your advice — the honest truth, or the encouraging word?',
    example: "The honest truth, kindly. I'd want the same.",
    options: ['The honest truth', 'The encouraging word', 'Depends on the person'],
  },
  {
    id: 'spend_more',
    text: "What's worth paying more for, to you — and what do you never spend extra on?",
    example: 'Good shoes and good coffee. Never on brand-name clothes.',
  },
  {
    id: 'pick_buy_style',
    text: 'Buying something big — do you research for weeks, or decide fast?',
    example: 'Research for weeks. I read every review, then buy the one my brother has.',
    options: ['Research for weeks', 'Decide fast', 'Ask someone I trust'],
  },
  {
    id: 'worth_it_test',
    text: "After a trip, a meal or something you bought — what makes you say 'that was worth it'?",
    example: "When I'm still talking about it a week later. The price matters less than that.",
  },
  {
    id: 'big_decisions',
    text: 'When you make a big decision, what matters most to you?',
    example: "What I'll learn. I took a lower-paid job because the team was better.",
  },
];

/** The follow-up a pick carries: one line, one question mark. */
export const FOLLOW_UP_PREFIX = 'Follow-up: ';
export const TIPS_IT = 'What tips it for you?';

/** The longest answer, and the longest reason after a pick, a member can write. */
export const ANSWER_LENGTH = { answer: 600, reason: 280 } as const;

export function decisionQuestion(id: string): DecisionQuestion | undefined {
  return DECISION_QUESTIONS.find((question) => question.id === id);
}

/** Collapses the whitespace in one line of an answer. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * The memory text of an answer. A pick question takes one of its options, or an answer of the
 * member's own words; either may carry a reason. Returns undefined when there is nothing to keep.
 */
export function answerText(
  question: DecisionQuestion,
  input: { answer?: string | undefined; reason?: string | undefined },
): string | undefined {
  const answer = oneLine(input.answer ?? '');
  const reason = oneLine(input.reason ?? '');
  if (!answer) {
    return undefined;
  }
  if (!question.options || !reason) {
    return `${question.text} ${answer}`;
  }
  return `${question.text} ${answer}\n${FOLLOW_UP_PREFIX}${TIPS_IT} ${reason}`;
}

/** The question a memory answers, and the answer in it, if the memory is an answer. */
export function splitAnswer(
  text: string,
): { question: DecisionQuestion; answer: string; reason?: string } | undefined {
  const question = DECISION_QUESTIONS.find((item) => text.startsWith(`${item.text} `));
  if (!question) {
    return undefined;
  }
  const rest = text.slice(question.text.length + 1);
  const marker = `\n${FOLLOW_UP_PREFIX}${TIPS_IT} `;
  const at = rest.indexOf(marker);
  if (at < 0) {
    return { question, answer: rest.trim() };
  }
  return {
    question,
    answer: rest.slice(0, at).trim(),
    reason: rest.slice(at + marker.length).trim(),
  };
}
