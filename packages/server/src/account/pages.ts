import type { Access, AuditEntry, Block, Connection, Member, Memory } from '@atrium-ai/core';
import { escapeHtml, type Page, renderPage } from '../html.js';

/** Messages shown after an action. Only these fixed sentences are ever shown, never text from the URL. */
export const NOTICES = {
  'memory-shared': 'Shared. People you approved can now read it.',
  'memory-private': 'Made private. Only you can see it now.',
  'memory-deleted': 'Deleted for good.',
  approved: 'Approved. They can now read what you share.',
  removed: 'Done. They can no longer read what you share.',
  requested: 'Request sent. You can read what they share once they approve you.',
  left: 'Done. You no longer read what they share.',
  blocked: 'Blocked. Neither of you can reach the other now.',
  unblocked: 'Unblocked. Approvals between you are not restored.',
  disconnected: 'Disconnected. That assistant can no longer act for you.',
} as const;

export type Notice = keyof typeof NOTICES;

export const PROBLEMS = {
  invalid: 'That did not work: check what you typed and try again.',
  not_found: 'That is no longer there. It may have been changed already.',
  not_available: 'That person cannot be reached.',
  forbidden: 'You cannot do that.',
  expired: 'This page was open too long, or came from somewhere else. Please try again.',
  internal: 'Something went wrong on the server. Please try again.',
} as const;

export type Problem = keyof typeof PROBLEMS;

export interface SaveSummary {
  readonly shared: number;
  readonly private: number;
  readonly refused: number;
}

const STYLE = `
  .page { max-width: 760px; margin: 0 auto; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
  header p { margin: 0; }
  section { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 20px 24px; margin-bottom: 16px; }
  h2 { font-size: 17px; margin: 0 0 4px; }
  h3 { font-size: 15px; margin: 16px 0 4px; }
  ul.items { list-style: none; margin: 8px 0 0; padding: 0; }
  ul.items li { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line); }
  ul.items li:first-child { border-top: 0; }
  .item-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .meta { display: block; font-size: 13px; color: var(--muted); }
  .row-actions { display: flex; gap: 8px; flex-shrink: 0; align-items: flex-start; }
  .row-actions button, .inline button { padding: 6px 12px; font-size: 14px; }
  details { position: relative; }
  summary { list-style: none; cursor: pointer; padding: 6px 12px; font-size: 14px; font-weight: 600; border: 1px solid var(--line); border-radius: 8px; color: var(--danger); }
  summary::-webkit-details-marker { display: none; }
  details[open] summary { margin-bottom: 8px; }
  .empty { margin: 8px 0 0; }
  .inline { display: flex; gap: 8px; margin-top: 12px; }
  .inline input { flex: 1; }
  .notice { border-left: 3px solid var(--accent); padding: 8px 12px; background: var(--panel); border-radius: 8px; color: var(--ink); }
  .alert { border-left-color: var(--danger); }
  .stack { display: grid; gap: 12px; margin-top: 12px; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .signin { max-width: 440px; margin: 10vh auto 0; }
  .signin button { width: 100%; margin-top: 16px; }
  @media (max-width: 560px) { body { padding: 16px; } section { padding: 16px; } ul.items li { flex-direction: column; } }
`;

function formToken(token: string): string {
  return `<input type="hidden" name="form" value="${escapeHtml(token)}">`;
}

function date(value: Date): string {
  const iso = value.toISOString();
  return `<time datetime="${iso}">${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC</time>`;
}

/** A button that sends one form to this server. */
function action(
  form: string,
  path: string,
  label: string,
  options: { danger?: boolean; fields?: Record<string, string> } = {},
): string {
  const fields = Object.entries(options.fields ?? {})
    .map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`)
    .join('');
  const style = options.danger ? ' class="danger"' : '';
  return `<form method="post" action="${escapeHtml(path)}">${formToken(form)}${fields}<button type="submit"${style}>${escapeHtml(label)}</button></form>`;
}

/** A destructive action behind a second, explicit press. Needs no script. */
function confirmed(form: string, path: string, label: string, confirm: string): string {
  return `<details><summary>${escapeHtml(label)}</summary>${action(form, path, confirm, { danger: true })}</details>`;
}

function reasonText(memory: Memory): string {
  if (memory.placedBy === 'owner') {
    return 'You chose this.';
  }
  const reasons = memory.reasons.map((reason) => {
    switch (reason.kind) {
      case 'sensitive_category':
        return `It is about ${reason.category.replaceAll('_', ' ')}, which is kept private.`;
      case 'kept_private':
        return 'Most people would keep this to themselves.';
      case 'unsure':
        return 'The filter was not sure it is safe to share.';
      case 'check_failed':
        return 'The filter could not check it, so it stayed private.';
      default:
        return 'The filter kept it private.';
    }
  });
  return [...new Set(reasons)].join(' ') || 'The filter kept it private.';
}

function memoryList(form: string, memories: readonly Memory[], placement: 'shared' | 'private') {
  const list = memories.filter((memory) => memory.placement === placement);
  if (list.length === 0) {
    return `<p class="empty">${placement === 'shared' ? 'Nothing shared yet.' : 'Nothing private.'}</p>`;
  }
  const items = list.map((memory) => {
    const base = `/account/memories/${encodeURIComponent(memory.id)}`;
    const move =
      placement === 'shared'
        ? action(form, `${base}/placement`, 'Make private', { fields: { placement: 'private' } })
        : action(form, `${base}/placement`, 'Share', { fields: { placement: 'shared' } });
    const why =
      placement === 'private' ? `<span class="meta">${escapeHtml(reasonText(memory))}</span>` : '';
    return `<li><span class="item-text">${escapeHtml(memory.text)}${why}<span class="meta">Saved ${date(memory.createdAt)}</span></span><span class="row-actions">${move}${confirmed(form, `${base}/delete`, 'Delete', 'Delete for good')}</span></li>`;
  });
  return `<ul class="items">${items.join('')}</ul>`;
}

function personList(
  people: readonly { id: string; at: Date; actions: string }[],
  empty: string,
): string {
  if (people.length === 0) {
    return `<p class="empty">${escapeHtml(empty)}</p>`;
  }
  const items = people.map(
    (person) =>
      `<li><span class="item-text">${escapeHtml(person.id)}<span class="meta">Since ${date(person.at)}</span></span><span class="row-actions">${person.actions}</span></li>`,
  );
  return `<ul class="items">${items.join('')}</ul>`;
}

function banner(input: { notice?: Notice; problem?: Problem; saved?: SaveSummary }): string {
  if (input.problem) {
    return `<p class="notice alert" role="alert">${PROBLEMS[input.problem]}</p>`;
  }
  if (input.saved) {
    const { shared, private: kept, refused } = input.saved;
    const parts = [
      shared ? `${shared} shared` : '',
      kept ? `${kept} kept private` : '',
      refused
        ? `${refused} not saved, because ${refused === 1 ? 'it is' : 'they are'} never stored`
        : '',
    ].filter(Boolean);
    return `<p class="notice" role="status">Saved: ${parts.join(', ') || 'nothing'}.</p>`;
  }
  if (input.notice) {
    return `<p class="notice" role="status">${NOTICES[input.notice]}</p>`;
  }
  return '';
}

export function signInPage(input: { serverName: string; failed?: boolean }): Page {
  const error = input.failed
    ? '<p class="error" role="alert">That key did not work. Check it and try again.</p>'
    : '';
  return renderPage({
    title: 'Sign in to Atrium',
    style: STYLE,
    formsStayHere: true,
    body: `<main class="page signin"><section>
<h1>Sign in to Atrium</h1>
<p>See and manage what <strong>${escapeHtml(input.serverName)}</strong> keeps about you, and who can read it.</p>
<form method="post" action="/account/sign-in">
  <label for="key">Your access key</label>
  <input id="key" name="key" type="password" autocomplete="current-password" spellcheck="false" placeholder="atr_…" required autofocus>
  <p class="hint">The key that starts with atr_, from whoever runs this server. Your browser keeps only a sign-in that ends after a week without use.</p>
  ${error}
  <button type="submit" class="primary">Sign in</button>
</form>
</section></main>`,
  });
}

export function accountPage(input: {
  form: string;
  member: Member;
  memories: readonly Memory[];
  access: {
    viewers: readonly Access[];
    requests: readonly Access[];
    reading: readonly Access[];
    pending: readonly Access[];
  };
  blocks: readonly Block[];
  connections: readonly Connection[];
  reads: readonly AuditEntry[];
  notice?: Notice;
  problem?: Problem;
  saved?: SaveSummary;
}): Page {
  const { form, member, access } = input;
  const person = (id: string) => encodeURIComponent(id);
  const shared = input.memories.filter((memory) => memory.placement === 'shared').length;

  const requests = personList(
    access.requests.map((item) => ({
      id: item.viewer,
      at: item.createdAt,
      actions:
        action(form, `/account/people/${person(item.viewer)}/approve`, 'Approve') +
        action(form, `/account/people/${person(item.viewer)}/remove`, 'Decline'),
    })),
    'No one is asking.',
  );
  const viewers = personList(
    access.viewers.map((item) => ({
      id: item.viewer,
      at: item.updatedAt,
      actions: confirmed(
        form,
        `/account/people/${person(item.viewer)}/remove`,
        'Remove',
        'Stop them reading',
      ),
    })),
    'No one yet. People you approve appear here.',
  );
  const reading = personList(
    [...access.reading, ...access.pending].map((item) => ({
      id: item.owner,
      at: item.updatedAt,
      actions: action(
        form,
        `/account/people/${person(item.owner)}/leave`,
        item.state === 'approved' ? 'Stop reading' : 'Withdraw request',
      ),
    })),
    'No one yet. Ask someone below.',
  );
  const blocks = personList(
    input.blocks.map((item) => ({
      id: item.blocked,
      at: item.createdAt,
      actions: action(form, `/account/blocks/${person(item.blocked)}/remove`, 'Unblock'),
    })),
    'You have not blocked anyone.',
  );
  const connections =
    input.connections.length === 0
      ? '<p class="empty">None. When you connect ChatGPT, Claude or another assistant, it appears here.</p>'
      : `<ul class="items">${input.connections
          .map(
            (connection) =>
              `<li><span class="item-text">${escapeHtml(connection.clientName)}<span class="meta">Connected ${date(connection.createdAt)}, last used ${date(connection.lastUsedAt)}</span></span><span class="row-actions">${confirmed(form, `/account/assistants/${encodeURIComponent(connection.id)}/remove`, 'Disconnect', 'Disconnect now')}</span></li>`,
          )
          .join('')}</ul>`;
  const reads =
    input.reads.length === 0
      ? '<p class="empty">No one has read your shared memories yet.</p>'
      : `<ul class="items">${input.reads
          .map(
            (entry) =>
              `<li><span class="item-text">${escapeHtml(entry.reader)}<span class="meta">Read ${entry.memoryIds.length} ${entry.memoryIds.length === 1 ? 'memory' : 'memories'} on ${date(entry.at)}</span></span></li>`,
          )
          .join('')}</ul>`;

  return renderPage({
    title: 'Your Atrium',
    style: STYLE,
    formsStayHere: true,
    body: `<main class="page">
<header>
  <div><h1>${escapeHtml(member.displayName)}</h1><p>${escapeHtml(member.id)}</p></div>
  ${action(form, '/account/sign-out', 'Sign out')}
</header>
${banner(input)}
<section aria-labelledby="add">
  <h2 id="add">Add memories</h2>
  <p>Write facts about yourself, one per line. Atrium decides which are safe to share and keeps the rest private.</p>
  <form method="post" action="/account/memories" class="stack">
    ${formToken(form)}
    <label for="statements" class="visually-hidden">Facts about you</label>
    <textarea id="statements" name="statements" maxlength="51000" required placeholder="Is training for the Chicago marathon in October"></textarea>
    <div><button type="submit" class="primary">Save</button></div>
  </form>
</section>
<section aria-labelledby="memories">
  <h2 id="memories">Your memories</h2>
  <p>People you approve can read what is shared. Private memories are only for you and the assistants you connect.</p>
  <h3>Shared (${shared})</h3>
  ${memoryList(form, input.memories, 'shared')}
  <h3>Private (${input.memories.length - shared})</h3>
  ${memoryList(form, input.memories, 'private')}
</section>
<section aria-labelledby="people">
  <h2 id="people">People</h2>
  <h3>Asking to read what you share</h3>
  ${requests}
  <h3>Can read what you share</h3>
  ${viewers}
  <h3>You read, or asked to read</h3>
  ${reading}
  <form method="post" action="/account/people/request" class="inline">
    ${formToken(form)}
    <input name="person" aria-label="Handle or address" placeholder="Handle, or name@server" required maxlength="320" spellcheck="false" autocomplete="off">
    <button type="submit">Ask to read</button>
  </form>
</section>
<section aria-labelledby="reads">
  <h2 id="reads">Who read your shared memories</h2>
  ${reads}
</section>
<section aria-labelledby="assistants">
  <h2 id="assistants">Connected assistants</h2>
  ${connections}
</section>
<section aria-labelledby="blocked">
  <h2 id="blocked">Blocked</h2>
  <p>Blocking someone ends all access between you, both ways.</p>
  ${blocks}
  <form method="post" action="/account/blocks" class="inline">
    ${formToken(form)}
    <input name="person" aria-label="Handle or address to block" placeholder="Handle, or name@server" required maxlength="320" spellcheck="false" autocomplete="off">
    <button type="submit" class="danger">Block</button>
  </form>
</section>
</main>`,
  });
}
