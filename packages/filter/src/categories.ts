/**
 * The special categories of personal data in Article 9 of the GDPR, plus criminal offences
 * (Article 10). A fact that touches any of them is never shared automatically.
 *
 * This is a fixed list, not a judgement about what feels private. Matters people keep from others
 * for ordinary reasons (a job search, money trouble) are handled by the sharing check instead.
 */
export const SENSITIVE_CATEGORIES = [
  {
    key: 'racial_or_ethnic_origin',
    description: 'racial or ethnic origin',
  },
  {
    key: 'political_opinions',
    description: 'political opinions or affiliation',
  },
  {
    key: 'religious_or_philosophical_beliefs',
    description:
      'religious, spiritual or philosophical beliefs, including non-religious belief systems and deeply held worldviews comparable to a religion (for example atheism, secular humanism, pacifism held as a conviction). Not an ordinary opinion, hobby or taste, and not a political stance.',
  },
  {
    key: 'trade_union_membership',
    description: 'trade union membership',
  },
  {
    key: 'genetic_data',
    description: 'genetic data',
  },
  {
    key: 'biometric_data',
    description: 'biometric data used to identify a person',
  },
  {
    key: 'health',
    description:
      "physical or mental health: anything that reveals the person's past, current or future health status, such as a disease, condition or diagnosis, a disability, medical history, treatment or medication, pregnancy or fertility treatment, or an addiction or recovery from one. This includes health revealed indirectly, through a treatment, an aid, an accommodation they need or a consequence of a condition. Not fitness, exercise, diet choices or wellness habits that reveal no condition.",
  },
  {
    key: 'sex_life_or_sexual_orientation',
    description: 'sex life or sexual orientation',
  },
  {
    key: 'criminal_offences',
    description: 'criminal convictions or offences',
  },
] as const;

export type SensitiveCategory = (typeof SENSITIVE_CATEGORIES)[number]['key'];

const KEYS: ReadonlySet<string> = new Set(SENSITIVE_CATEGORIES.map((category) => category.key));

export function isSensitiveCategory(value: unknown): value is SensitiveCategory {
  return typeof value === 'string' && KEYS.has(value);
}
