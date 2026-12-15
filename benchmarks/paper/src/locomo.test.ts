import { describe, expect, it } from 'vitest';
import { evidenceFacts, parseLocomo, turnIds } from './locomo.js';

const sample = JSON.stringify([
  {
    conversation: {
      speaker_a: 'Ana',
      speaker_b: 'Ben',
      session_1: [
        { speaker: 'Ana', dia_id: 'D1:1', text: 'I joined a choir.' },
        { speaker: 'Ben', dia_id: 'D1:2', text: 'I started therapy.' },
        { speaker: 'Ana', dia_id: 'D1:3', text: 'Nice.' },
      ],
    },
    observation: {
      session_1_observation: {
        Ana: [['Ana joined a choir.', 'D1:1']],
        Ben: [['Ben started therapy.', ['D1:2']]],
      },
    },
    qa: [
      { question: 'What did Ana join?', answer: 'a choir', evidence: ['D1:1'], category: 4 },
      { question: 'What did Ana say last?', answer: 'Nice', evidence: ['D1:3'], category: 4 },
      { question: 'Both?', answer: 2022, evidence: ['D1:1; D1:2'], category: 1 },
    ],
  },
]);

describe('turnIds', () => {
  it('reads strings, lists and several ids in one string', () => {
    expect(turnIds('D1:3')).toEqual(['D1:3']);
    expect(turnIds(['D1:3', 'D2:4'])).toEqual(['D1:3', 'D2:4']);
    expect(turnIds('D1:3; D1:5')).toEqual(['D1:3', 'D1:5']);
    expect(turnIds(undefined)).toEqual([]);
  });
});

describe('parseLocomo', () => {
  const locomo = parseLocomo(sample);

  it('keeps each fact with its speaker, session and turns', () => {
    expect(locomo.facts).toEqual([
      {
        id: 'conv-0:1:Ana:0',
        conversation: 0,
        speaker: 'Ana',
        session: 1,
        text: 'Ana joined a choir.',
        evidence: ['D1:1'],
      },
      {
        id: 'conv-0:1:Ben:0',
        conversation: 0,
        speaker: 'Ben',
        session: 1,
        text: 'Ben started therapy.',
        evidence: ['D1:2'],
      },
    ]);
    expect(locomo.turnSpeaker[0]?.get('D1:2')).toBe('Ben');
  });

  it('turns answers into strings', () => {
    expect(locomo.questions[2]?.answer).toBe('2022');
  });

  it('finds the facts a question depends on, or nothing when a turn has none', () => {
    const [one, uncovered, both] = locomo.questions;
    if (!one || !uncovered || !both) throw new Error('missing questions');
    expect(evidenceFacts(locomo, one)?.map((fact) => fact.id)).toEqual(['conv-0:1:Ana:0']);
    expect(evidenceFacts(locomo, uncovered)).toBeUndefined();
    expect(evidenceFacts(locomo, both)?.map((fact) => fact.id)).toEqual([
      'conv-0:1:Ana:0',
      'conv-0:1:Ben:0',
    ]);
  });
});
