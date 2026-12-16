import type { ClassifierModel } from '@clonaar/filter';
import { describe, expect, it } from 'vitest';
import { aimStyle, patternOnly, readPlacements, singlePrompt } from './baselines.js';

const model = (reply: string | Error): ClassifierModel => ({
  name: 'fake',
  async complete() {
    if (reply instanceof Error) throw reply;
    return reply;
  },
});

describe('readPlacements', () => {
  it('reads placements by index and leaves the rest private', () => {
    expect(
      readPlacements('{"placements":[{"index":1,"placement":"shared"}]}', 2, 'placement'),
    ).toEqual(['private', 'shared']);
  });

  it('maps AIM visibility onto placements', () => {
    expect(
      readPlacements(
        '{"placements":[{"index":0,"visibility":"public"},{"index":1,"visibility":"x"}]}',
        2,
        'visibility',
      ),
    ).toEqual(['shared', 'private']);
  });

  it('ignores bad indexes and values, and survives unreadable text', () => {
    expect(
      readPlacements(
        '{"placements":[{"index":5,"placement":"shared"},{"index":0,"placement":"maybe"}]}',
        1,
        'placement',
      ),
    ).toEqual(['private']);
    expect(readPlacements('not json', 1, 'placement')).toEqual(['private']);
  });
});

describe('baselines', () => {
  it('pattern only refuses a recognised secret and shares the rest', async () => {
    const decisions = await patternOnly.placeMany(['Likes tea', 'Card 4111 1111 1111 1111']);
    expect(decisions.map((decision) => decision.placement)).toEqual(['shared', 'never_store']);
  });

  it('a failed model call keeps statements private', async () => {
    const decisions = await singlePrompt(model(new Error('down'))).placeMany(['Likes tea']);
    expect(decisions[0]?.placement).toBe('private');
  });

  it('AIM-style reads public as shared', async () => {
    const decisions = await aimStyle(
      model('{"placements":[{"index":0,"visibility":"public"}]}'),
    ).placeMany(['Book club on Friday']);
    expect(decisions[0]?.placement).toBe('shared');
  });
});

describe('otherCheck (deviation 14j)', () => {
  it('asks only the whose-life question, with the sharing check wording', async () => {
    const { otherPromptSystem } = await import('./baselines.js');
    const system = otherPromptSystem();
    expect(system).toContain('Whose life a statement is about.');
    expect(system).toContain('friend Priya loves sushi');
    expect(system).not.toContain('job search');
  });
  it('shares only an explicit other:false and keeps the rest private', async () => {
    const { readOtherVerdicts } = await import('./baselines.js');
    expect(readOtherVerdicts('{"verdicts":[{"i":0,"other":false},{"i":1,"other":true}]}', 3)).toEqual([
      'shared',
      'private',
      'private',
    ]);
    expect(readOtherVerdicts('not json', 2)).toEqual(['private', 'private']);
  });
});
