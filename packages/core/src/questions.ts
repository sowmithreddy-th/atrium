/**
 * Questions a member answers on their page, so the assistants of the people who may read them know
 * them better: "What you like" (food, gifts, places, books, style…, what people most often ask
 * about) and "How you decide" (how they plan, buy, choose and advise, so an assistant can reason
 * about a choice nobody has asked them yet).
 *
 * An answer is kept as one line: the question, a space, the answer, and for a one-tap pick an
 * optional `Follow-up: What tips it for you? <reason>` line. Ids and words are fixed: a stored answer
 * carries its question's words, so rewording a question leaves older answers behind.
 *
 * The questions are ones anyone who may read a member could be told, never questions that ask into
 * health, money trouble or relationships. An answer that touches one anyway (an allergy under food)
 * is placed private by the filter like any memory.
 */

/** Which part of the page a question belongs to. */
export type QuestionGroup = 'likes' | 'decides';

export interface Question {
  /** Stable forever. */
  readonly id: string;
  readonly group: QuestionGroup;
  readonly text: string;
  /** A specific example, shown as the placeholder: a specific example gets a specific answer. */
  readonly example: string;
  /** One-tap answers. A pick is followed by an optional reason. */
  readonly options?: readonly string[];
}

/**
 * What you like. Chosen from a larger bank by measurement elsewhere: these are the questions whose
 * answers most often answered what friends and family ask about someone (gifts to give and to avoid,
 * food, places, things to recommend).
 */
const LIKES: readonly Question[] = [
  {
    id: 'food_love_avoid',
    group: 'likes',
    text: "What food do you love — and what won't you eat?",
    example:
      "Spicy Thai and anything with paneer. I don't eat mushrooms, and I'm not big on desserts.",
  },
  {
    id: 'never_gift',
    group: 'likes',
    text: 'What would you rather not be given — or already have too much of?',
    example: 'Scented candles and mugs. I have a whole cupboard of mugs.',
  },
  {
    id: 'wanting_lately',
    group: 'likes',
    text: "Something you've been wanting to buy, try or learn lately.",
    example: 'A proper film camera — and I want to learn to develop my own photos.',
  },
  {
    id: 'trip_to_recommend',
    group: 'likes',
    text: "A place you'd tell a friend to go — a trip, or a spot near you — and what should they do there?",
    example: 'Lisbon in May. Stay in Alfama and take the early tram to Belém.',
  },
  {
    id: 'stuck_with_you',
    group: 'likes',
    text: "A book, show, film or album you'd recommend — and what about it?",
    example: 'Interstellar. I rewatch it every year; the father-daughter story gets me.',
  },
  {
    id: 'come_to_you_for',
    group: 'likes',
    text: 'What do people usually come to you for?',
    example: 'Laptop advice and where to eat — I keep a list of every good taco place in town.',
  },
  {
    id: 'style',
    group: 'likes',
    text: 'How would you describe your style — what you like to wear, and colours you love or avoid?',
    example: 'Comfy and plain — linen shirts, white sneakers. Lots of navy, never bright orange.',
  },
  {
    id: 'tech_pick',
    group: 'likes',
    text: "A phone, laptop or gadget you swear by — or one you'd never buy again?",
    example:
      'My Kindle Paperwhite goes everywhere. Never buying a smartwatch again — I stopped wearing it in a week.',
  },
  {
    id: 'sport',
    group: 'likes',
    text: 'A sport you play or a team you follow — or is sport not your thing?',
    example: 'I follow Arsenal through every heartbreak, and play five-a-side on Thursdays.',
  },
  {
    id: 'pets',
    group: 'likes',
    text: "Any pets — or one you'd love to have?",
    example: 'A grumpy grey cat called Biscuit. I want a dog once I have a garden.',
  },
];

/** How you decide. */
const DECIDES: readonly Question[] = [
  {
    id: 'decided_recently',
    group: 'decides',
    text: 'A choice you made lately — what to buy, where to go, which offer to take. What were the options, and what tipped it?',
    example: 'Pixel or iPhone. I went Pixel — the camera mattered more to me than the apps.',
  },
  {
    id: 'pick_gift_kind',
    group: 'decides',
    text: 'The best gift for you — something useful, an experience, or a surprise?',
    example: "An experience — I'd rather go to a concert than own another thing.",
    options: ['Something useful', 'An experience', 'A surprise'],
  },
  {
    id: 'tie_breaker',
    group: 'decides',
    text: 'Price or quality, fun or sleep — when two things you care about pull apart, which usually wins for you?',
    example: "Quality, if I'll use it every day. And sleep — unless it's a friend's birthday.",
  },
  {
    id: 'pick_plan_style',
    group: 'decides',
    text: 'Trips and weekends — do you plan it all, or figure it out as you go?',
    example: 'Plan it all. I book the restaurants before I book the flights.',
    options: ['Plan it all', 'Figure it out as I go', 'Bit of both'],
  },
  {
    id: 'rule_of_thumb',
    group: 'decides',
    text: 'A rule of thumb you go by — for buying, planning, or picking where to eat.',
    example:
      "If locals are queuing, eat there. If I wouldn't buy it at full price, I don't buy it on sale.",
  },
  {
    id: 'pick_advice_style',
    group: 'decides',
    text: 'When a friend asks for your advice — the honest truth, or the encouraging word?',
    example: "The honest truth, kindly. I'd want the same.",
    options: ['The honest truth', 'The encouraging word', 'Depends on the person'],
  },
  {
    id: 'spend_more',
    group: 'decides',
    text: "What's worth paying more for, to you — and what do you never spend extra on?",
    example: 'Good shoes and good coffee. Never on brand-name clothes.',
  },
  {
    id: 'pick_buy_style',
    group: 'decides',
    text: 'Buying something big — do you research for weeks, or decide fast?',
    example: 'Research for weeks. I read every review, then buy the one my brother has.',
    options: ['Research for weeks', 'Decide fast', 'Ask someone I trust'],
  },
  {
    id: 'worth_it_test',
    group: 'decides',
    text: "After a trip, a meal or something you bought — what makes you say 'that was worth it'?",
    example: "When I'm still talking about it a week later. The price matters less than that.",
  },
  {
    id: 'big_decisions',
    group: 'decides',
    text: 'When you make a big decision, what matters most to you?',
    example: "What I'll learn. I took a lower-paid job because the team was better.",
  },
];

/** The follow-up a pick carries: one line, one question mark. */
export const FOLLOW_UP_PREFIX = 'Follow-up: ';
export const TIPS_IT = 'What tips it for you?';

/** The longest answer, and the longest reason after a pick, a member can write. */
export const ANSWER_LENGTH = { answer: 600, reason: 280 } as const;

/** Every question, "What you like" first. */
export const QUESTIONS: readonly Question[] = [...LIKES, ...DECIDES];

export function findQuestion(id: string): Question | undefined {
  return QUESTIONS.find((question) => question.id === id);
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
  question: Question,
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
): { question: Question; answer: string; reason?: string } | undefined {
  const question = QUESTIONS.find((item) => text.startsWith(`${item.text} `));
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
