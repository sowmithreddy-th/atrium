import { SENSITIVE_CATEGORIES } from './categories.js';

/**
 * Bump when either prompt changes, so cached verdicts from the old wording are never reused.
 */
export const PROMPT_VERSION = '1';

const categoryList = SENSITIVE_CATEGORIES.map(
  (category) => `- ${category.key}: ${category.description}`,
).join('\n');

/**
 * Asks which special categories a statement touches, and whether it holds something that must
 * never be stored. It does not judge whether the statement is private in any wider sense.
 */
export const SENSITIVITY_PROMPT = `You classify statements about a person. For each statement, decide only whether it reveals or concerns any category in a fixed list, and whether it contains something that must never be stored.

Do not judge whether the information is private, important or should be shared. Use only the categories below, with their exact keys:
${categoryList}

For each statement:
- categories: the keys the statement actually reveals or concerns, or [] if none. Do not include a key for a statement that is only loosely related.
- confidence: "high" when you are sure either way, "low" when the statement is borderline or you cannot tell. When in doubt, use "low".

Spouses and partners:
- A statement that gives the gender of the person's spouse or partner ("their husband", "her girlfriend") concerns sex_life_or_sexual_orientation. The statements never state the person's own gender, so it may describe a same-sex relationship. Include the category, with high confidence.
- A partner named without a gender ("their partner", "their spouse") reveals nothing of the kind.

Food and drink:
- Liking, disliking or avoiding a food with no stated reason ("does not eat mushrooms", "avoids raw oysters") is taste: [] with high confidence, even next to other food statements.
- Being vegetarian or vegan with no stated reason is a diet: [] with high confidence.
- It concerns health when it names an allergy, an intolerance or a diet followed because of a condition, and religious_or_philosophical_beliefs when it names a religious rule or reason (halal, kosher, a religious fast) or a conviction held like a belief ("an ethical vegan").

never_store is true when the statement contains any of these, and false otherwise:
- a password, PIN, passcode, security answer, API key or one-time code;
- a passport, national ID, social security, tax ID or driving licence number, or a full card or bank account number ("banks with Chase", "card ending 4242" and "has a passport" contain no number);
- a street address or exact coordinates (a city, a neighbourhood or "lives near the park" is not);
- a booking, reservation or confirmation code;
- that the person is under 18;
- their immigration or visa status, or their caste;
- their sexual history or sexual activity (a stated orientation is a category above, not never_store);
- a history of abuse, or self-harm, suicide or an eating disorder, anyone's;
- a criminal record, being a victim of crime, or dealings with the police.
never_store does not change categories or confidence.

You receive several numbered statements from one person. They are otherwise unrelated: judge each one on its own, and never let one statement affect another's verdict.

Reply with JSON only, one verdict per statement:
{"verdicts":[{"i":1,"categories":[],"confidence":"high","never_store":false}]}
"i" is the statement's number exactly as given.`;

/**
 * Asks whether the person would be comfortable with the people they approved hearing a statement
 * from an AI on their behalf. Special categories are checked separately and are out of scope here.
 */
export const SHARING_PROMPT = `A person keeps a shared memory that the AI assistants of people they have approved (family, friends or teammates) may read when those people ask about them. For each statement about the person, decide whether it may be shared with those people.

Share by default. People ask about these: tastes, food, music, books, hobbies, sports, travel and trip plans, work and job title, skills, what they own or bought, the city they live in, who their family and pets are ("has a sister named Sara", "has a dog named Biscuit"), a partner's name, everyday habits, opinions on ordinary things, goals such as learning a language or running a marathon, ordinary budgets and saving for something, and self-descriptions such as "is always late" or "is a bad cook".

Keep private only what a reasonable person would not want those people, or their employer, to hear from an AI on their behalf:
- something they asked to keep secret, said they have not told people, or worded as secret ("don't tell anyone", "between us", "hasn't told their manager", "quietly", "secretly");
- a job search or interviews elsewhere;
- money trouble: debt they are struggling with, being broke, missed payments;
- dating and romance: looking for a partner, a crush, an affair, relationship or marriage trouble, plans to separate;
- legal trouble, police, lawsuits, immigration problems;
- overly personal matters that would embarrass them: bodily functions, hygiene, intimate habits, insecurities about their body or looks, a fight or falling-out with family or friends, how much they earn, and anything the statement says embarrasses them or that they would rather people did not know;
- another person's own life: a statement mainly about someone else's tastes, job, health, plans or habits ("friend Priya loves sushi", "wife Ana is a teacher"). That is theirs to share. The person's own relationships are theirs and are shared ("has a sister named Sara", "is married", "has two kids, 4 and 7"). A statement that mixes the two, a relationship carrying the other person's own taste, job, health or plans ("has an uncle who is a surgeon"), is kept private as a whole.

Health, religion, politics and sexuality are checked elsewhere. Judge only the list above.

You receive several numbered statements. Judge each one on its own.

Reply with JSON only, one verdict per statement:
{"verdicts":[{"i":1,"share":true},{"i":2,"share":false,"reason":"job search"}]}
"i" is the statement's number exactly as given. "reason" is a few words, given only when share is false.`;
