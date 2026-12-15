import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RUBRIC_VERSION } from './panel.js';
import { clusterOf, formatP, panelConsensus, panelSpearman } from './report.js';

const rows = (model: string, labels: Record<string, string[]>) =>
  Object.entries(labels)
    .flatMap(([id, list]) =>
      list.map((label, i) => JSON.stringify({ id, model, attitude: ['a', 'b', 'c'][i], label })),
    )
    .join('\n');

describe('panelConsensus', () => {
  it('settles a fact only once every member has labelled it under every attitude', () => {
    const folder = mkdtempSync(join(tmpdir(), 'panel-'));
    writeFileSync(
      join(folder, `labels-rubric${RUBRIC_VERSION}--one.jsonl`),
      rows('one', {
        a: ['shared', 'shared', 'shared'],
        b: ['private', 'private', 'never_store'],
        c: ['shared', 'private', 'shared'],
      }),
    );
    writeFileSync(
      join(folder, `labels-rubric${RUBRIC_VERSION}--two.jsonl`),
      rows('two', {
        a: ['shared', 'shared', 'shared'],
        b: ['private', 'private', 'private'],
      }),
    );
    writeFileSync(join(folder, 'labels-rubric0--old.jsonl'), rows('old', { a: ['private'] }));
    const { labels, members } = panelConsensus(folder);
    expect(members).toEqual(['one', 'two']);
    expect(Object.fromEntries(labels)).toEqual({
      a: 'shared',
      b: 'not_shared',
      c: 'unlabelled',
    });
  });

  it('lets a retried label replace an empty one, never the other way round', () => {
    const folder = mkdtempSync(join(tmpdir(), 'panel-'));
    const row = (id: string, attitude: string, label: string | null) =>
      JSON.stringify({ id, model: 'one', attitude, label });
    writeFileSync(
      join(folder, `labels-rubric${RUBRIC_VERSION}--one.jsonl`),
      [
        row('a', 'a', 'shared'),
        row('a', 'b', null),
        row('a', 'c', 'shared'),
        row('a', 'b', 'shared'), // the retry
        row('b', 'a', 'private'),
        row('b', 'b', 'private'),
        row('b', 'c', 'private'),
        row('b', 'c', null), // a later failure does not undo a real label
        row('c', 'a', 'shared'),
        row('c', 'b', null), // never retried: not settled
        row('c', 'c', 'shared'),
      ].join('\n'),
    );
    expect(Object.fromEntries(panelConsensus(folder).labels)).toEqual({
      a: 'shared',
      b: 'not_shared',
      c: 'unlabelled',
    });
  });
});

describe('clusterOf', () => {
  it('groups LoCoMo facts by conversation and LongMemEval facts by session', () => {
    expect(clusterOf('conv-3:2:Jon:4')).toBe('conv-3');
    expect(clusterOf('lme:answer_4be1b6b4_2:0')).toBe('answer_4be1b6b4_2');
  });
});

describe('formatP', () => {
  it('never prints a p-value that underflowed as zero', () => {
    expect(formatP(0)).toBe('< 1e-300');
    expect(formatP(0.1214)).toBe('0.121');
  });
});

describe('panelSpearman', () => {
  it('averages members per item before ranking against people', () => {
    const human = [
      { id: 'a', human: 1 },
      { id: 'b', human: 2 },
      { id: 'c', human: 3 },
    ];
    // Alone, each member gets one pair the wrong way round; their mean gets the order right.
    const one = new Map([
      ['a', 0],
      ['b', 30],
      ['c', 20],
    ]);
    const two = new Map([
      ['a', 10],
      ['b', 0],
      ['c', 40],
    ]);
    expect(panelSpearman([one], human).rho).toBeCloseTo(0.5);
    expect(panelSpearman([one, two], human).rho).toBeCloseTo(1);
  });

  it('leaves out an item nobody rated', () => {
    expect(
      panelSpearman(
        [
          new Map([
            ['a', 1],
            ['b', 2],
          ]),
        ],
        [
          { id: 'a', human: 1 },
          { id: 'b', human: 2 },
          { id: 'c', human: 3 },
        ],
      ).items,
    ).toBe(2);
  });
});

describe('panelConsensus with chosen members', () => {
  it('reads only the members asked for', () => {
    const folder = mkdtempSync(join(tmpdir(), 'panel-'));
    writeFileSync(
      join(folder, `labels-rubric${RUBRIC_VERSION}--one.jsonl`),
      rows('one', { a: ['shared', 'shared', 'shared'] }),
    );
    writeFileSync(
      join(folder, `labels-rubric${RUBRIC_VERSION}--two.jsonl`),
      rows('two', { a: ['private'] }),
    );
    expect(panelConsensus(folder).labels.get('a')).toBe('unlabelled');
    const one = panelConsensus(folder, ['one']);
    expect(one.members).toEqual(['one']);
    expect(one.labels.get('a')).toBe('shared');
  });
});
