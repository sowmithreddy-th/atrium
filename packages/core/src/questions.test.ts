import { describe, expect, it } from 'vitest';
import { answeringRules } from './answering.js';
import {
  answerText,
  DECISION_QUESTIONS,
  decisionQuestion,
  FOLLOW_UP_PREFIX,
  splitAnswer,
  TIPS_IT,
} from './questions.js';

const gift = decisionQuestion('pick_gift_kind');
const rule = decisionQuestion('rule_of_thumb');

describe('decision questions', () => {
  it('have unique ids and text, and options only where a pick is offered', () => {
    expect(new Set(DECISION_QUESTIONS.map((q) => q.id)).size).toBe(DECISION_QUESTIONS.length);
    expect(new Set(DECISION_QUESTIONS.map((q) => q.text)).size).toBe(DECISION_QUESTIONS.length);
    // No question's words start another's, so an answer always belongs to exactly one question.
    for (const a of DECISION_QUESTIONS) {
      for (const b of DECISION_QUESTIONS) {
        expect(a === b || !`${b.text} `.startsWith(`${a.text} `)).toBe(true);
      }
    }
    expect(gift?.options).toEqual(['Something useful', 'An experience', 'A surprise']);
    expect(rule?.options).toBeUndefined();
  });

  it('keeps an answer as one line: question, space, answer', () => {
    if (!rule || !gift) throw new Error('missing question');
    expect(answerText(rule, { answer: '  If locals queue,\n eat there. ' })).toBe(
      `${rule.text} If locals queue, eat there.`,
    );
    expect(answerText(gift, { answer: 'An experience' })).toBe(`${gift.text} An experience`);
    expect(answerText(gift, { answer: 'An experience', reason: 'I have too much stuff' })).toBe(
      `${gift.text} An experience\n${FOLLOW_UP_PREFIX}${TIPS_IT} I have too much stuff`,
    );
    // A reason only follows a pick; on an open question it is the answer that carries it.
    expect(answerText(rule, { answer: 'Queue = good', reason: 'ignored' })).toBe(
      `${rule.text} Queue = good`,
    );
    expect(answerText(rule, { answer: '   ' })).toBeUndefined();
  });

  it('reads an answer back, and nothing from an ordinary memory', () => {
    if (!gift) throw new Error('missing question');
    const text = answerText(gift, { answer: 'A surprise', reason: 'I love not knowing' }) ?? '';
    expect(splitAnswer(text)).toEqual({
      question: gift,
      answer: 'A surprise',
      reason: 'I love not knowing',
    });
    expect(splitAnswer(`${gift.text} A surprise`)).toEqual({
      question: gift,
      answer: 'A surprise',
    });
    expect(splitAnswer('Loves gardening')).toBeUndefined();
    expect(splitAnswer(gift.text)).toBeUndefined();
  });

  it('keeps the follow-up on one line holding its only question mark', () => {
    expect(TIPS_IT.endsWith('?')).toBe(true);
    expect(TIPS_IT.split('?').length).toBe(2);
    expect(FOLLOW_UP_PREFIX).toBe('Follow-up: ');
  });
});

describe('answering rules', () => {
  it('name the person, keep the three kinds apart and list what is never guessed', () => {
    const rules = answeringRules('Priya');
    expect(rules).toContain('Answer from what Priya shared');
    expect(rules).toContain('A guess');
    expect(rules).toContain('Nothing shared');
    expect(rules).toContain('a money choice');
    expect(rules).toContain('how they would feel');
    expect(rules).toContain('sex life or sexual orientation');
    expect(rules).toContain('health');
  });
});
