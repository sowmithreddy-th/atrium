import type { Memory, SavedVia } from '@atrium-memory/core';
import { escapeHtml } from '../html.js';
import { day } from '../web/ui.js';

/**
 * What the member's assistants saved lately: a bar for each of the last 14 days and a line for each
 * assistant. An assistant saves only when it judges a fact worth keeping, so without this a member
 * cannot tell a quiet assistant from a broken connection.
 */

export const SAVES_WINDOW_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Bar heights: `h0` is an empty day, `h1` to `h8` scale up to the busiest day. */
const LEVELS = 8;

export interface SavesSummary {
  /** Saves per UTC day, oldest first; the last is today. */
  readonly days: readonly { readonly date: Date; readonly count: number }[];
  /** Each assistant with its saves in the window, most saves first. */
  readonly assistants: readonly {
    readonly name: string;
    readonly count: number;
    readonly last: Date;
  }[];
  readonly total: number;
}

/** How a memory's source reads after "Saved …" on the member's page. */
export function savedViaText(via: SavedVia | undefined): string {
  switch (via?.kind) {
    case 'page':
      return 'on this page';
    case 'api':
      return 'through the API';
    case 'assistant':
      return via.name ? `by ${via.name}` : 'by an assistant';
    default:
      return '';
  }
}

export function summarizeSaves(memories: readonly Memory[], now: Date): SavesSummary {
  const today = Math.floor(now.getTime() / DAY_MS);
  const first = today - (SAVES_WINDOW_DAYS - 1);
  const counts = new Array<number>(SAVES_WINDOW_DAYS).fill(0);
  const byName = new Map<string, { count: number; last: Date }>();
  for (const memory of memories) {
    const via = memory.savedVia;
    if (via?.kind !== 'assistant') continue;
    const index = Math.floor(memory.createdAt.getTime() / DAY_MS) - first;
    if (index < 0 || index >= SAVES_WINDOW_DAYS) continue;
    counts[index] = (counts[index] ?? 0) + 1;
    const name = via.name || 'An assistant';
    const seen = byName.get(name);
    if (!seen) byName.set(name, { count: 1, last: memory.createdAt });
    else {
      seen.count += 1;
      if (memory.createdAt > seen.last) seen.last = memory.createdAt;
    }
  }
  return {
    days: counts.map((count, index) => ({ date: new Date((first + index) * DAY_MS), count })),
    assistants: [...byName]
      .map(([name, seen]) => ({ name, ...seen }))
      .sort((a, b) => b.count - a.count || b.last.getTime() - a.last.getTime()),
    total: counts.reduce((sum, count) => sum + count, 0),
  };
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function bars(summary: SavesSummary): string {
  const busiest = Math.max(...summary.days.map((d) => d.count));
  const label = `Memories saved by your assistants each day, oldest first: ${summary.days
    .map((d) => d.count)
    .join(', ')}.`;
  const items = summary.days
    .map((d) => {
      const level = d.count === 0 ? 0 : Math.max(1, Math.round((d.count / busiest) * LEVELS));
      const iso = d.date.toISOString().slice(0, 10);
      return `<span class="bar h${level}" title="${iso}: ${plural(d.count, 'memory', 'memories')}"></span>`;
    })
    .join('');
  return `<div class="saves-chart"><div class="bars" role="img" aria-label="${escapeHtml(label)}">${items}</div><div class="bars-axis"><span>${SAVES_WINDOW_DAYS} days ago</span><span>Today</span></div></div>`;
}

/** The block on the member's page. Empty while they have connected nothing and nothing was saved. */
export function savesSection(summary: SavesSummary, connectedAnything: boolean): string {
  if (!connectedAnything && summary.total === 0) {
    return '';
  }
  if (summary.total === 0) {
    return `<h3>What your assistants saved</h3><p class="empty">Nothing in the last ${SAVES_WINDOW_DAYS} days.</p><p class="hint">An assistant saves only when you tell it something lasting about yourself. To check one is connected, ask it: “Remember that I’m vegetarian.”</p>`;
  }
  const list = summary.assistants
    .map(
      (assistant) =>
        `<li><span class="item-text">${escapeHtml(assistant.name)}<span class="meta">${plural(assistant.count, 'memory', 'memories')}, the last on ${day(assistant.last)}</span></span></li>`,
    )
    .join('');
  return `<h3>What your assistants saved</h3><p>${plural(summary.total, 'memory', 'memories')} in the last ${SAVES_WINDOW_DAYS} days that you still keep.</p>${bars(summary)}<ul class="items">${list}</ul>`;
}

export const SAVES_STYLE = `
  .saves-chart { margin: 12px 0 4px; max-width: 420px; }
  .bars { display: flex; align-items: flex-end; gap: 4px; height: 48px; }
  .bar { flex: 1; border-radius: 3px 3px 1px 1px; background: var(--accent); }
  .bar.h0 { height: 2px; background: var(--line); }
  .bar.h1 { height: 6px; } .bar.h2 { height: 11px; } .bar.h3 { height: 17px; } .bar.h4 { height: 22px; }
  .bar.h5 { height: 28px; } .bar.h6 { height: 34px; } .bar.h7 { height: 41px; } .bar.h8 { height: 48px; }
  .bars-axis { display: flex; justify-content: space-between; margin-top: 4px; font-size: 12px; color: var(--muted); }
`;
