import type { ClassifierModel, ModelRequest } from '../model.js';
import { SENSITIVITY_PROMPT, SHARING_PROMPT } from '../prompts.js';

export interface FakeCall {
  readonly check: 'sensitivity' | 'sharing';
  readonly statements: string[];
}

type Answer = (statement: string) => Record<string, unknown>;

/**
 * A model that answers from per-statement functions, and records every request it receives.
 * A statement with no answer is reported as clean and shareable.
 */
export function fakeModel(answers: { sensitivity?: Answer; sharing?: Answer } = {}) {
  const calls: FakeCall[] = [];
  const model: ClassifierModel & { calls: FakeCall[] } = {
    name: 'fake',
    calls,
    async complete(request: ModelRequest) {
      const check = checkOf(request);
      const statements = statementsOf(request.user);
      calls.push({ check, statements });
      const answer =
        check === 'sensitivity'
          ? (answers.sensitivity ?? (() => ({ categories: [], confidence: 'high' })))
          : (answers.sharing ?? (() => ({ other: false, share: true })));
      return JSON.stringify({
        verdicts: statements.map((statement, index) => ({ i: index + 1, ...answer(statement) })),
      });
    },
  };
  return model;
}

export function checkOf(request: ModelRequest): FakeCall['check'] {
  if (request.system === SENSITIVITY_PROMPT) {
    return 'sensitivity';
  }
  if (request.system === SHARING_PROMPT) {
    return 'sharing';
  }
  throw new Error('Unknown prompt.');
}

export function statementsOf(user: string): string[] {
  return user.split('\n\n').map((line) => line.replace(/^\[\d+\] /, ''));
}
