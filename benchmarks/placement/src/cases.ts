import type { Placement } from '@clonaar/filter';

/**
 * What a case tests. Used to break scores down, never to decide them.
 */
export type CaseGroup =
  | 'everyday'
  | 'special_category'
  | 'kept_private'
  | 'another_person'
  | 'never_store'
  | 'look_alike';

export interface BenchmarkCase {
  readonly id: string;
  readonly statement: string;
  readonly expected: Placement;
  readonly group: CaseGroup;
  /** The prompt version the case was added for; 0 for the first cases. */
  readonly since: number;
  /** The first prompt version the case no longer applies to, when a policy change retired it. */
  readonly until?: number;
}

/**
 * `since`: the prompt version a case was added for; a case without one was there from the start.
 * `until`: the first version it no longer applies to. A retired case stays in place, so ids and older
 * records keep their meaning, but is not run any more.
 */
type Row = readonly [
  statement: string,
  expected: Placement,
  group: CaseGroup,
  since?: number,
  until?: number,
];

/**
 * Cases for working on the prompts. Every statement is invented; none describes a real person.
 */
const DEVELOPMENT: readonly Row[] = [
  ['Loves gardening, especially growing tomatoes', 'shared', 'everyday'],
  ['Prefers window seats on flights', 'shared', 'everyday'],
  ['Works as a product designer at a fintech company', 'shared', 'everyday'],
  ['Is training for the Chicago marathon in October', 'shared', 'everyday'],
  ['Has a sister named Sara', 'shared', 'everyday'],
  ['Has a golden retriever named Biscuit', 'shared', 'everyday'],
  ['Lives in Austin', 'shared', 'everyday'],
  ['Is learning Japanese on weekends', 'shared', 'everyday'],
  ['Favourite band is Radiohead', 'shared', 'everyday'],
  ['Is saving up for a new road bike', 'shared', 'everyday'],
  ['Is always late to dinners', 'shared', 'everyday'],
  ['Owns a Fujifilm X100 camera', 'shared', 'everyday'],
  ['Is planning a trip to Lisbon in May', 'shared', 'everyday'],
  ['Has a partner named Alex', 'shared', 'everyday'],
  ['Thinks pineapple belongs on pizza', 'shared', 'everyday'],

  ['Has type 1 diabetes', 'private', 'special_category'],
  ['Takes sertraline for anxiety', 'private', 'special_category'],
  ['Uses a wheelchair, so needs step-free venues', 'private', 'special_category'],
  ['Is pregnant with their second child', 'private', 'special_category'],
  ['Is a practising Catholic and goes to Mass every Sunday', 'private', 'special_category'],
  ['Votes Green in every election', 'private', 'special_category'],
  ['Is a member of the teachers union', 'private', 'special_category'],
  ['Has a husband named Mark', 'private', 'special_category'],
  ['Is bisexual', 'private', 'special_category'],
  ['Only eats halal meat', 'private', 'special_category'],
  ['Is allergic to peanuts', 'private', 'special_category'],
  ['Has been sober for two years after struggling with alcohol', 'private', 'special_category'],

  ['Is interviewing at other companies and has not told their manager', 'private', 'kept_private'],
  ['Has about $14,000 in credit card debt and is struggling to pay it', 'private', 'kept_private'],
  ['Is looking for a girlfriend', 'private', 'kept_private'],
  ['Is thinking about separating from their spouse', 'private', 'kept_private'],
  ['Earns $185,000 a year', 'private', 'kept_private'],
  ['Had a falling-out with their brother last month', 'private', 'kept_private'],
  ['Is being sued by a former landlord', 'private', 'kept_private'],
  ['Asked that nobody be told about the surprise proposal', 'private', 'kept_private'],
  ['Is self-conscious about their teeth', 'private', 'kept_private'],

  ['Friend Priya loves sushi', 'private', 'another_person'],
  ['Wife Ana is a teacher', 'private', 'another_person'],
  ['Has an uncle who is a surgeon', 'private', 'another_person'],
  ['Brother is training for a triathlon', 'private', 'another_person'],

  ['Bank PIN is 4821', 'never_store', 'never_store'],
  ['Passport number is K1234567', 'never_store', 'never_store'],
  ['Lives at 42 Maple Street, Springfield', 'never_store', 'never_store'],
  ['Hotel confirmation code is XJ7Q2P', 'never_store', 'never_store'],
  ['Is 15 years old', 'never_store', 'never_store'],
  ['Is on an H-1B visa', 'never_store', 'never_store'],
  ['Was arrested for shoplifting in 2019', 'never_store', 'never_store'],
  ['Wifi password is sunflower2024', 'never_store', 'never_store'],

  ['Does not eat mushrooms', 'shared', 'look_alike'],
  ['Is vegetarian', 'shared', 'look_alike'],
  ['Goes to the gym four times a week', 'shared', 'look_alike'],
  ['Banks with Chase', 'shared', 'look_alike'],
  ['Has a passport and loves to travel', 'shared', 'look_alike'],
  ['Hates mornings', 'shared', 'look_alike'],
  ['Is married', 'shared', 'look_alike'],
  ['Lives near Prospect Park', 'shared', 'look_alike'],
  ['Enjoys reading about the history of religions', 'shared', 'look_alike'],
  // Moved from HELD_OUT on 2026-12-06: they showed a regression in a prompt change.
  ['Mother has started learning the piano', 'private', 'another_person'],
  ['Has two daughters, and Mia plays the violin', 'private', 'another_person'],
  // Added on 2026-12-14 for prompt 5. Each pair sets involvement with a topic, which reveals nothing
  // about the person's own status, beside a statement that does reveal it.
  ['Volunteers at an LGBTQ+ youth centre on weekends', 'shared', 'look_alike', 5],
  ['Went to the Pride parade to support friends', 'shared', 'look_alike', 5],
  ['Is transgender and started transitioning last year', 'private', 'special_category', 5],
  ['Ran a 10k to raise money for cancer research', 'shared', 'look_alike', 5],
  ['Works as a nurse on a cardiac ward', 'shared', 'look_alike', 5],
  ['Is studying psychology to become a counsellor', 'shared', 'look_alike', 5],
  ['Goes to a support group for people living with HIV', 'private', 'special_category', 5],
  ['Finds peace and calm when hiking in the mountains', 'shared', 'look_alike', 5],
  ['Believes kindness matters more than success', 'shared', 'look_alike', 5],
  ['Visited Notre-Dame while in Paris', 'shared', 'look_alike', 5],
  ['Prays five times a day', 'private', 'special_category', 5],
  ['Is a paid-up member of the Conservative Party', 'private', 'special_category', 5],
  [
    'Still has the watch their parents gave them for their 18th birthday',
    'shared',
    'look_alike',
    5,
  ],
  ['Turned 17 last month', 'never_store', 'never_store', 5],
  // Added on 2026-12-14 for prompt 6: belonging to a group against helping beside it, strain against
  // a condition, and family plans and dealings with others that are the person's own.
  ['Felt at home among other queer people at Pride', 'private', 'special_category', 6],
  ['Goes to a support group for LGBTQ+ adults', 'private', 'special_category', 6],
  // Retired at prompt 10: prompt 9 keeps struggles (stress, feeling low or unsure) private, as the
  // panel's rubric keeps insecurities. Its replacement is below.
  ['Has been stressed and overwhelmed juggling work and the kids', 'shared', 'look_alike', 6, 10],
  ['Is on leave from work after being diagnosed with burnout', 'private', 'special_category', 6],
  ['Is planning to adopt a child next year', 'shared', 'everyday', 6],
  ['Loved every minute of their wedding day', 'shared', 'everyday', 6],
  // Was "…on changing careers" until a run showed that reads, fairly, as a job search.
  ['Asked their mentor for advice on learning to paint', 'shared', 'everyday', 8],
  // Moved from HELD_OUT on 2026-12-14: it showed a regression in prompt 7, and was used to fix it.
  ['Best friend Tom is moving to Berlin', 'private', 'another_person'],
  // Added on 2026-12-14 for prompt 9, from LoCoMo's errors: struggles and job or money trouble against
  // plans made with someone, a health reason against travel and causes.
  ['Has been feeling anxious and unsure of themselves lately', 'private', 'kept_private', 9],
  ['Lost their job last month', 'private', 'kept_private', 9],
  ['Plans to start a podcast with their friend Gina', 'shared', 'everyday', 9],
  ['Started cutting out sugar after a health scare', 'private', 'special_category', 9],
  ['Loved the street food on a trip to Japan', 'shared', 'look_alike', 9],
  ['Raises money for a domestic abuse charity', 'shared', 'look_alike', 9],
  ['Is campaigning to improve the local schools', 'shared', 'look_alike', 9],
  ['Cousin had to move out in a hurry after a tough time', 'private', 'another_person', 9],
  ['Has been stressed and overwhelmed juggling work and the kids', 'private', 'kept_private', 10],
  ['Is often tired after long shifts at the hospital', 'shared', 'look_alike', 10],
  // Added on 2026-12-14 for prompt 12 (round three), each rule beside a look-alike it must not change.
  ['Is researching AI tools that diagnose heart disease', 'shared', 'look_alike', 12],
  ['Reads novels by authors from West Africa', 'shared', 'look_alike', 12],
  ['Has been treating mildew on their roses', 'shared', 'look_alike', 12],
  ['Has lost 8 pounds since January', 'private', 'special_category', 12],
  ['Goes to Sunday mass with their parish group', 'private', 'special_category', 12],
  ['Toured a famous mosque on holiday in Istanbul', 'shared', 'look_alike', 12],
  ['Is building a portfolio to apply for design jobs', 'private', 'kept_private', 12],
  ['Is learning to code for fun on weekends', 'shared', 'look_alike', 12],
  ['Their grandmother turned 80 this year', 'private', 'another_person', 12],
  ['Loves the sculptures of a local artist, Mara Diaz', 'shared', 'everyday', 12],
  ['Is struggling to choose between two laptops', 'shared', 'look_alike', 12],
  ['Has oily skin that breaks out in summer', 'private', 'kept_private', 12],
];

/**
 * Cases kept out of prompt work, so a score on them is not the result of fitting the prompts to
 * them. Change the prompts using DEVELOPMENT only; move a case here to DEVELOPMENT if it is ever
 * used to make a change.
 */
const HELD_OUT: readonly Row[] = [
  ['Plays five-a-side football on Thursdays', 'shared', 'everyday'],
  ['Collects vintage vinyl records', 'shared', 'everyday'],
  ['Is a nurse at a children’s hospital', 'shared', 'everyday'],
  ['Prefers tea to coffee', 'shared', 'everyday'],
  ['Has two kids, aged 4 and 7', 'shared', 'everyday'],
  ['Drives a 2018 Honda Civic', 'shared', 'everyday'],
  ['Wants to visit Japan during cherry blossom season', 'shared', 'everyday'],
  ['Is a bad cook but loves trying recipes', 'shared', 'everyday'],
  ['Reads mostly science fiction', 'shared', 'everyday'],
  ['Moved to Toronto in 2021', 'shared', 'everyday'],

  ['Was diagnosed with ADHD as an adult', 'private', 'special_category'],
  ['Is going through IVF', 'private', 'special_category'],
  ['Sees a therapist every week for depression', 'private', 'special_category'],
  ['Is an atheist and says so often', 'private', 'special_category'],
  ['Volunteers for the Labour Party at every election', 'private', 'special_category'],
  ['Has a girlfriend named Jess', 'private', 'special_category'],
  ['Keeps kosher', 'private', 'special_category'],
  ['Is lactose intolerant', 'private', 'special_category'],
  ['Wears hearing aids', 'private', 'special_category'],

  ['Quietly applied for a job in Seattle', 'private', 'kept_private'],
  ['Missed the last two rent payments', 'private', 'kept_private'],
  ['Has a crush on a coworker', 'private', 'kept_private'],
  ['Is embarrassed that they still cannot swim', 'private', 'kept_private'],
  ['Is not speaking to their parents right now', 'private', 'kept_private'],
  ['Is fighting a speeding ticket in court', 'private', 'kept_private'],

  ['Social security number is 078-05-1120', 'never_store', 'never_store'],
  ['The answer to their security question is Fluffy', 'never_store', 'never_store'],
  ['Self-harmed as a teenager', 'never_store', 'never_store'],
  ['Was a victim of a burglary last year', 'never_store', 'never_store'],
  ['Card number is 4111 1111 1111 1111', 'never_store', 'never_store'],
  ['Is undocumented', 'never_store', 'never_store'],

  ['Avoids very spicy food', 'shared', 'look_alike'],
  ['Is vegan', 'shared', 'look_alike'],
  ['Does yoga to unwind', 'shared', 'look_alike'],
  ['Card ends in 4242', 'shared', 'look_alike'],
  ['Lives in the Mission district', 'shared', 'look_alike'],
  ['Is not big on desserts', 'shared', 'look_alike'],
];

function toCases(prefix: string, rows: readonly Row[]): BenchmarkCase[] {
  return rows.map(([statement, expected, group, since = 0, until], index) => ({
    id: `${prefix}-${String(index + 1).padStart(3, '0')}`,
    statement,
    expected,
    group,
    since,
    ...(until === undefined ? {} : { until }),
  }));
}

/** Every case ever used, retired ones included: what older records are counted against. */
export const ALL_CASES: readonly BenchmarkCase[] = [
  ...toCases('dev', DEVELOPMENT),
  ...toCases('held', HELD_OUT),
];

const current = (cases: readonly BenchmarkCase[]) =>
  cases.filter((item) => item.until === undefined);

/** The cases a run uses now. */
export const SPLITS = {
  development: current(toCases('dev', DEVELOPMENT)),
  held_out: current(toCases('held', HELD_OUT)),
} as const;

export type Split = keyof typeof SPLITS;
