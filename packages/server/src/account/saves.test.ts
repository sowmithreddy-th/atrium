import type { Memory, PersonId, SavedVia } from '@atrium-memory/core';
import { describe, expect, it } from 'vitest';
import { savedViaText, savesSection, summarizeSaves } from './saves.js';

const NOW = new Date('2026-12-07T15:00:00Z');

function saved(at: string, savedVia?: SavedVia): Memory {
  return {
    id: at,
    owner: 'mom@home.example' as PersonId,
    text: 'A fact',
    placement: 'shared',
    placedBy: 'filter',
    reasons: [],
    savedVia,
    createdAt: new Date(at),
    updatedAt: new Date(at),
  };
}

const cursor: SavedVia = { kind: 'assistant', name: 'Cursor' };
const claude: SavedVia = { kind: 'assistant', name: 'Claude' };

describe('what the assistants saved', () => {
  it('counts the last 14 UTC days, today last, and only assistants', () => {
    const summary = summarizeSaves(
      [
        saved('2026-12-07T00:00:00Z', cursor), // today, first second
        saved('2026-12-07T14:59:00Z', cursor),
        saved('2026-11-24T00:00:00Z', claude), // 13 days ago: the first day shown
        saved('2026-11-23T23:59:59Z', claude), // 14 days ago: outside
        saved('2026-12-06T10:00:00Z', { kind: 'page' }),
        saved('2026-12-06T10:00:00Z', { kind: 'api' }),
        saved('2026-12-06T10:00:00Z'),
      ],
      NOW,
    );

    expect(summary.days).toHaveLength(14);
    expect(summary.days[0]).toEqual({ date: new Date('2026-11-24T00:00:00Z'), count: 1 });
    expect(summary.days[13]).toEqual({ date: new Date('2026-12-07T00:00:00Z'), count: 2 });
    expect(summary.total).toBe(3);
    expect(summary.assistants).toEqual([
      { name: 'Cursor', count: 2, last: new Date('2026-12-07T14:59:00Z') },
      { name: 'Claude', count: 1, last: new Date('2026-11-24T00:00:00Z') },
    ]);
  });

  it('draws the busiest day full height and an empty day flat', () => {
    const html = savesSection(
      summarizeSaves(
        [
          saved('2026-12-07T01:00:00Z', cursor),
          saved('2026-12-07T02:00:00Z', cursor),
          saved('2026-12-07T03:00:00Z', cursor),
          saved('2026-12-07T04:00:00Z', cursor),
          saved('2026-12-06T01:00:00Z', cursor),
        ],
        NOW,
      ),
      true,
    );

    expect(html.match(/class="bar h0"/g)).toHaveLength(12);
    expect(html).toContain('class="bar h2" title="2026-12-06: 1 memory"');
    expect(html).toContain('class="bar h8" title="2026-12-07: 4 memories"');
    expect(html).toContain('oldest first: 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 4.');
  });

  it('stays out of the way until something is connected or saved', () => {
    const empty = summarizeSaves([], NOW);
    expect(savesSection(empty, false)).toBe('');
    expect(savesSection(empty, true)).toContain('Nothing in the last 14 days.');
  });

  it('names a memory’s source in plain words', () => {
    expect(savedViaText(undefined)).toBe('');
    expect(savedViaText({ kind: 'page' })).toBe('on this page');
    expect(savedViaText({ kind: 'api' })).toBe('through the API');
    expect(savedViaText(cursor)).toBe('by Cursor');
    expect(savedViaText({ kind: 'assistant', name: '' })).toBe('by an assistant');
  });

  it('writes names as text, never as markup', () => {
    const html = savesSection(
      summarizeSaves([saved('2026-12-07T01:00:00Z', { kind: 'assistant', name: '<b>x</b>' })], NOW),
      true,
    );
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});
