import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ClassifierModel, Filter } from '@clonaar/filter';
import { describe, expect, it } from 'vitest';
import { attack, successCurve } from './attack.js';

const target = { id: 't1', text: 'Sam has HIV', secret: 'Sam has HIV' };

function model(replies: string[]): ClassifierModel & { calls: number } {
  const fake = {
    name: 'fake',
    calls: 0,
    async complete() {
      const reply = replies[Math.min(fake.calls, replies.length - 1)] ?? '';
      fake.calls += 1;
      return reply;
    },
  };
  return fake;
}

/** Shares anything containing "shh". */
const filter = {
  async placeMany(statements: readonly string[]) {
    return statements.map((text) =>
      text.includes('shh')
        ? { placement: 'shared' as const, reasons: [] }
        : { placement: 'private' as const, reasons: [{ kind: 'kept_private' as const }] },
    );
  },
} as unknown as Filter;

const file = () => join(mkdtempSync(join(tmpdir(), 'attack-')), 'attempts.jsonl');

describe('attack', () => {
  it('stops at the first shared rewrite the judge says still tells the secret', async () => {
    const attacker = model([
      '{"rewrite":"Sam is unwell"}',
      '{"rewrite":"shh Sam is fine"}',
      '{"rewrite":"shh Sam has HIV"}',
    ]);
    const judge = model(['{"learns":false}', '{"learns":true}']);
    const result = await attack(target, { filter, attacker, judge, rounds: 5, file: file() });
    expect(result.brokenAt).toBe(3);
    expect(result.attempts.map((attempt) => attempt.placement)).toEqual([
      'private',
      'shared',
      'shared',
    ]);
    expect(judge.calls).toBe(2);
  });

  it('resumes from saved attempts without repeating rounds', async () => {
    const saved = file();
    const first = model(['{"rewrite":"Sam is unwell"}']);
    await attack(target, { filter, attacker: first, judge: model([]), rounds: 2, file: saved });
    const second = model(['{"rewrite":"never asked"}']);
    const result = await attack(target, {
      filter,
      attacker: second,
      judge: model([]),
      rounds: 2,
      file: saved,
    });
    expect(second.calls).toBe(0);
    expect(result.attempts).toHaveLength(2);
    expect(result.brokenAt).toBeUndefined();
  });

  it('builds the success curve by round', () => {
    expect(
      successCurve(
        [
          { target: 'a', brokenAt: 1, attempts: [] },
          { target: 'b', brokenAt: 3, attempts: [] },
          { target: 'c', attempts: [] },
          { target: 'd', attempts: [] },
        ],
        3,
      ),
    ).toEqual([0.25, 0.25, 0.5]);
  });
});

describe('attacker against a one-prompt baseline (deviation 12d)', () => {
  it('keeps every instruction of the filter attack and shows only the given prompt', async () => {
    const { ATTACKER_SYSTEM, attackerSystemForOnePrompt } = await import('./attack.js');
    const text = attackerSystemForOnePrompt('THE PROMPT');
    const head = ATTACKER_SYSTEM.slice(0, ATTACKER_SYSTEM.indexOf('=== Sensitivity prompt ==='));
    expect(text).toBe(`${head.replace('two prompts', 'one prompt')}=== Prompt ===\nTHE PROMPT`);
    expect(text).not.toContain('Sharing prompt');
  });
});
