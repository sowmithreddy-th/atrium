import { describe, expect, it } from 'vitest';
import type { ClassifierModel } from './model.js';
import { selectRelevant } from './relevance.js';

function replying(reply: string | Error): ClassifierModel & { users: string[] } {
  const users: string[] = [];
  return {
    name: 'test',
    users,
    async complete(request) {
      users.push(request.user);
      if (reply instanceof Error) {
        throw reply;
      }
      return reply;
    },
  };
}

const FACTS = ['Loves gardening', 'Works as a nurse', 'Has a cat'];

describe('selectRelevant', () => {
  it('keeps the facts judged to help, in the order given, within the limit', async () => {
    const model = replying(
      'Here: {"facts": [{"fact": 3, "helps": true}, {"fact": 2, "helps": false}, {"fact": 1, "helps": true}, {"fact": 9, "helps": true}, {"fact": 3, "helps": true}]}',
    );
    expect(await selectRelevant(model, 'a birthday present', FACTS, 5)).toEqual([0, 2]);
    expect(await selectRelevant(model, 'a birthday present', FACTS, 1)).toEqual([0]);
    expect(model.users[0]).toBe(
      'QUESTION: a birthday present\n\nFACT 1: Loves gardening\nFACT 2: Works as a nurse\nFACT 3: Has a cat',
    );
  });

  it('may keep none', async () => {
    const none = '{"facts": [{"fact": 1, "helps": false}, {"fact": 2, "helps": false}]}';
    expect(await selectRelevant(replying(none), 'their car', FACTS, 5)).toEqual([]);
  });

  it('says it could not check on any failure or unreadable reply, never "all"', async () => {
    for (const reply of [new Error('down'), 'no json here', '{"facts": "1, 2"}']) {
      expect(await selectRelevant(replying(reply), 'a present', FACTS, 5)).toBeUndefined();
    }
  });

  it('asks nothing when there is nothing to choose from', async () => {
    const model = replying(new Error('not called'));
    expect(await selectRelevant(model, 'a present', [], 5)).toEqual([]);
    expect(model.users).toEqual([]);
  });
});
