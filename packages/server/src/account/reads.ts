import type { AuditEntry, Memory } from '@atrium-ai/core';
import { escapeHtml } from '../html.js';
import { date } from '../web/ui.js';

/**
 * "What people's assistants saw": for each time someone's assistant asked about this member, the
 * shared memories it received, and that the private ones were not among them.
 *
 * Shown only to the member the memories belong to. The reader learns nothing from it, and Atrium
 * does not keep what they asked, so a question about a surprise stays a surprise.
 */
export function readsSection(input: {
  reads: readonly AuditEntry[];
  memories: readonly Memory[];
  names: Readonly<Record<string, string>>;
}): string {
  const byId = new Map(input.memories.map((memory) => [memory.id, memory]));
  const privateCount = input.memories.filter((memory) => memory.placement === 'private').length;
  const intro =
    '<p>Each time someone’s assistant asks about you, it receives only what you share. Atrium does not keep what they asked, so a surprise stays a surprise.</p>';
  if (input.reads.length === 0) {
    return `${intro}<p class="empty">No one’s assistant has asked about you yet.</p>`;
  }
  const items = input.reads.map((entry) => {
    const name = input.names[entry.reader];
    const who = escapeHtml(name ?? entry.reader);
    const address = name ? `${escapeHtml(entry.reader)} · ` : '';
    const seen = entry.memoryIds.flatMap((id) => byId.get(id) ?? []);
    const gone = entry.memoryIds.length - seen.length;
    const facts = [
      ...seen.map((memory) => `<li>${escapeHtml(memory.text)}</li>`),
      ...(gone > 0
        ? [
            `<li class="gone">${gone} ${gone === 1 ? 'memory' : 'memories'} you have since deleted</li>`,
          ]
        : []),
    ];
    const saw =
      facts.length === 0
        ? '<div class="read-row"><span class="tag">Saw</span><span>No memories</span></div>'
        : `<div class="read-row"><span class="tag shared">Saw</span><ul class="facts">${facts.join('')}</ul></div>`;
    const kept =
      privateCount === 0
        ? ''
        : `<div class="read-row"><span class="tag private">Never saw</span><span>Your ${privateCount} private ${privateCount === 1 ? 'memory' : 'memories'}</span></div>`;
    return `<li class="read"><div class="read-head"><span><strong>${who}</strong>’s assistant asked about you</span><span class="meta">${address}${date(entry.at)}</span></div>${saw}${kept}</li>`;
  });
  return `${intro}<ul class="reads">${items.join('')}</ul>`;
}

export const READS_STYLE = `
  ul.reads { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 10px; }
  li.read { border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; }
  .read-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; margin-bottom: 8px; }
  .read-head .meta { display: inline; }
  .read-row { display: flex; gap: 10px; align-items: baseline; margin-top: 6px; font-size: 15px; }
  .tag { flex-shrink: 0; min-width: 76px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
  .tag.shared { color: var(--shared); }
  .tag.private { color: var(--private); }
  ul.facts { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  ul.facts .gone { color: var(--muted); font-style: italic; }
  :root { --shared: #237a47; --private: #b24a2f; }
  @media (prefers-color-scheme: dark) { :root { --shared: #6fbf8e; --private: #e0785a; } }
`;
