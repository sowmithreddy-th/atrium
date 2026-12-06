import { describe, expect, it } from 'vitest';
import { rankByQuestion } from './rank.js';

const at = (day: number) => new Date(Date.UTC(2026, 11, day));

describe('rankByQuestion', () => {
  const items = [
    { text: 'Loves gardening', createdAt: at(1) },
    { text: 'Drinks Earl Grey tea every morning', createdAt: at(2) },
    { text: 'Is reading a book about tea history', createdAt: at(3) },
  ];

  it('puts the best match first and keeps every item', () => {
    const ranked = rankByQuestion(items, 'Which tea does she drink?');

    expect(ranked.map((item) => item.text)).toEqual([
      'Drinks Earl Grey tea every morning',
      'Is reading a book about tea history',
      'Loves gardening',
    ]);
  });

  it('orders by newest first when nothing matches', () => {
    expect(rankByQuestion(items, 'birthday present').map((item) => item.createdAt)).toEqual([
      at(3),
      at(2),
      at(1),
    ]);
    expect(rankByQuestion([], 'anything')).toEqual([]);
  });

  it('ignores case and punctuation', () => {
    expect(rankByQuestion(items, 'GARDENING?')[0]?.text).toBe('Loves gardening');
  });
});
