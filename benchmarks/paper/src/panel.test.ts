import { describe, expect, it } from 'vitest';
import { consensus, fleissKappa, panelSystem, readLabels, readRubric } from './panel.js';

describe('readLabels', () => {
  it('reads labels by 1-based number and leaves gaps undefined', () => {
    expect(readLabels('{"labels":[{"i":2,"label":"private"}]}', 2)).toEqual([undefined, 'private']);
  });

  it('never guesses from an invalid label or an unreadable reply', () => {
    expect(readLabels('{"labels":[{"i":1,"label":"maybe"}]}', 1)).toEqual([undefined]);
    expect(readLabels('oops', 1)).toEqual([undefined]);
  });
});

describe('consensus', () => {
  it('is clear only when every label agrees', () => {
    expect(consensus(['shared', 'shared'])).toBe('shared');
    expect(consensus(['private', 'never_store'])).toBe('not_shared');
    expect(consensus(['shared', 'private'])).toBe('contested');
    expect(consensus(['shared', undefined])).toBe('unlabelled');
  });
});

describe('fleissKappa', () => {
  it('is 1 for perfect agreement across categories', () => {
    expect(
      fleissKappa([
        [3, 0],
        [0, 3],
      ]),
    ).toBeCloseTo(1, 9);
  });

  it('matches the worked example in Fleiss (1971) as reproduced on Wikipedia', () => {
    const table = [
      [0, 0, 0, 0, 14],
      [0, 2, 6, 4, 2],
      [0, 0, 3, 5, 6],
      [0, 3, 9, 2, 0],
      [2, 2, 8, 1, 1],
      [7, 7, 0, 0, 0],
      [3, 2, 6, 3, 0],
      [2, 5, 3, 2, 2],
      [6, 5, 2, 1, 0],
      [0, 2, 2, 3, 7],
    ];
    expect(fleissKappa(table)).toBeCloseTo(0.21, 2);
  });
});

describe('panelSystem', () => {
  it('carries the rubric and the attitude', () => {
    const system = panelSystem(readRubric(), 'privacy_minded');
    expect(system).toContain('## Never store');
    expect(system).toContain('privacy-minded');
  });
});
