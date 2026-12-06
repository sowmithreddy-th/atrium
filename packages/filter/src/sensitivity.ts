import { isSensitiveCategory, type SensitiveCategory } from './categories.js';
import type { CheckDefinition, FailedVerdict } from './check.js';
import { SENSITIVITY_PROMPT } from './prompts.js';

/** What the sensitivity check found in one statement. */
export interface SensitivityVerdict {
  readonly status: 'decided';
  /** The special categories the statement touches. */
  readonly categories: readonly SensitiveCategory[];
  /** False when the model was unsure. An unsure verdict is treated as sensitive. */
  readonly confident: boolean;
  /** True when the statement holds something that must not be kept at all. */
  readonly neverStore: boolean;
}

export const sensitivityCheck: CheckDefinition<SensitivityVerdict> = {
  name: 'sensitivity',
  prompt: SENSITIVITY_PROMPT,
  read(entry) {
    const categories = Array.isArray(entry.categories)
      ? [...new Set(entry.categories.filter(isSensitiveCategory))]
      : [];
    return {
      status: 'decided',
      categories,
      confident: entry.confidence === 'high',
      neverStore: entry.never_store === true,
    };
  },
  isSettled(verdict: SensitivityVerdict | FailedVerdict) {
    return verdict.status === 'decided' && verdict.confident;
  },
  isVerdict(value): value is SensitivityVerdict {
    if (typeof value !== 'object' || value === null) {
      return false;
    }
    const verdict = value as Partial<SensitivityVerdict>;
    return (
      verdict.status === 'decided' &&
      verdict.confident === true &&
      typeof verdict.neverStore === 'boolean' &&
      Array.isArray(verdict.categories) &&
      verdict.categories.every(isSensitiveCategory)
    );
  },
};
