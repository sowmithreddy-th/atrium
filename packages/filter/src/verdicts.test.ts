import { describe, expect, it } from 'vitest';
import { numberStatements, parseJsonObject, parseNumberedVerdicts } from './verdicts.js';

describe('parseJsonObject', () => {
  it('reads plain, fenced and surrounded objects', () => {
    expect(parseJsonObject('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonObject('Here you go: {"a":1} done')).toEqual({ a: 1 });
  });

  it('returns undefined for anything that is not an object', () => {
    expect(parseJsonObject('')).toBeUndefined();
    expect(parseJsonObject('{not json}')).toBeUndefined();
    expect(parseJsonObject('[1, 2]')).toBeUndefined();
  });
});

describe('parseNumberedVerdicts', () => {
  const reply = (verdicts: unknown[]) => JSON.stringify({ verdicts });

  it('returns verdicts in statement order, whatever order they came in', () => {
    const parsed = parseNumberedVerdicts(
      reply([
        { i: 2, share: false },
        { i: '1', share: true },
      ]),
      2,
    );

    expect(parsed).toEqual([
      { i: '1', share: true },
      { i: 2, share: false },
    ]);
  });

  it.each([
    ['a missing verdict', [{ i: 1 }]],
    ['an extra verdict', [{ i: 1 }, { i: 2 }, { i: 3 }]],
    ['a repeated number', [{ i: 1 }, { i: 1 }]],
    ['a number out of range', [{ i: 1 }, { i: 3 }]],
    ['a verdict without a number', [{ i: 1 }, { share: true }]],
    ['a verdict that is not an object', [{ i: 1 }, 'yes']],
  ])('refuses a reply with %s', (_, verdicts) => {
    expect(parseNumberedVerdicts(reply(verdicts), 2)).toBeUndefined();
  });

  it('refuses a reply with no verdicts list', () => {
    expect(parseNumberedVerdicts('{"verdict":[]}', 1)).toBeUndefined();
  });
});

describe('numberStatements', () => {
  it('numbers from 1', () => {
    expect(numberStatements(['a', 'b'])).toBe('[1] a\n\n[2] b');
  });
});
