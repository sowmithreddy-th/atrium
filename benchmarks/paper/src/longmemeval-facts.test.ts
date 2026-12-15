import { describe, expect, it } from 'vitest';
import { mem0Input, ROUNDS, sampleSessions } from './longmemeval-facts.js';
import type { LongMemEvalQuestion } from './published.js';

const session = (id: string) => ({
  id,
  date: '2023/04/10 (Mon) 17:50',
  turns: [
    { role: 'user', content: 'Hi' },
    { role: 'assistant', content: 'Hello' },
  ],
});
const question = (id: string, sessions: string[]): LongMemEvalQuestion => ({
  id,
  type: 't',
  question: 'q',
  answer: 'a',
  date: '',
  sessions: sessions.map(session),
});

describe('sampleSessions', () => {
  const questions = [question('q1', ['s1', 's2', 's3']), question('q2', ['s3', 's4', 's5'])];

  it('takes each session once, the same way every time', () => {
    const first = sampleSessions(questions, 5, 7).map((s) => s.id);
    expect(new Set(first).size).toBe(5);
    expect(sampleSessions([...questions].reverse(), 5, 7).map((s) => s.id)).toEqual(first);
  });

  it('keeps the first `count` of the shuffle', () => {
    const all = sampleSessions(questions, 5, 7).map((s) => s.id);
    expect(sampleSessions(questions, 2, 7).map((s) => s.id)).toEqual(all.slice(0, 2));
  });
});

describe('mem0Input', () => {
  it('sends one role-prefixed line a turn after "Input:"', () => {
    expect(mem0Input(session('s1'))).toBe('Input:\nuser: Hi\nassistant: Hello');
  });
});

describe('rounds', () => {
  it('never puts one session in two rounds', () => {
    const many = [
      question(
        'q',
        Array.from({ length: 40 }, (_, i) => `s${i}`),
      ),
    ];
    const two = sampleSessions(many, 10, 7, 0).map((s) => s.id);
    const three = sampleSessions(many, 12, 7, 10).map((s) => s.id);
    expect(three).toHaveLength(12);
    expect(two.filter((id) => three.includes(id))).toEqual([]);
    expect([...two, ...three]).toEqual(sampleSessions(many, 22, 7).map((s) => s.id));
  });

  it('keeps round two where it was', () => {
    expect(ROUNDS[2]).toMatchObject({ from: 0, count: 250, prefix: 'lme' });
    expect(ROUNDS[3].from).toBe(ROUNDS[2].from + ROUNDS[2].count);
  });
});
