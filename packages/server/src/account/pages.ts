import {
  type Access,
  type AuditEntry,
  type Block,
  type Connection,
  type Member,
  type Memory,
  PASSWORD_LENGTH,
} from '@atrium-ai/core';
import { escapeHtml, type Page, renderPage } from '../html.js';
import {
  action,
  banner,
  confirmed,
  copyBox,
  date,
  day,
  formError,
  formToken,
  STYLE,
} from '../web/ui.js';

/** Messages shown after an action. Only these fixed sentences are ever shown, never text from the URL. */
export const NOTICES = {
  welcome: 'Welcome to Atrium. Add a few facts about yourself to begin.',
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
  'keys-revoked': 'Your keys no longer work. Programs that used them are disconnected.',
  'password-changed': 'Password saved. You were signed out everywhere else.',
} as const;

export type Notice = keyof typeof NOTICES;

export const PROBLEMS = {
  invalid: 'That did not work: check what you typed and try again.',
  not_found: 'That is no longer there. It may have been changed already.',
  not_available: 'That person cannot be reached.',
  forbidden: 'You cannot do that.',
  expired: 'This page was open too long, or came from somewhere else. Please try again.',
  internal: 'Something went wrong on the server. Please try again.',
  'wrong-password': 'Your current password is not right.',
  'weak-password': `Use at least ${PASSWORD_LENGTH.min} characters for your password, and not your username. A few words together is easiest to remember.`,
  'password-mismatch': 'The two new passwords are not the same.',
} as const;

export type Problem = keyof typeof PROBLEMS;

export interface SaveSummary {
  readonly shared: number;
  readonly private: number;
  readonly refused: number;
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

function statusBanner(input: { notice?: Notice; problem?: Problem; saved?: SaveSummary }) {
  if (input.problem) {
    return banner({ text: PROBLEMS[input.problem], alert: true });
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
    return banner({ text: `Saved: ${parts.join(', ') || 'nothing'}.` });
  }
  return input.notice ? banner({ text: NOTICES[input.notice] }) : '';
}

/** The password fields of a form that sets a new password. */
function newPasswordFields(autofocus = false): string {
  return `<div>
    <label for="password">New password</label>
    <input id="password" name="password" type="password" autocomplete="new-password" minlength="${PASSWORD_LENGTH.min}" maxlength="${PASSWORD_LENGTH.max}" required${autofocus ? ' autofocus' : ''}>
    <p class="hint">At least ${PASSWORD_LENGTH.min} characters. A few words together is easiest to remember, such as “tomatoes grow in june”.</p>
  </div>
  <div>
    <label for="confirm">Type it again</label>
    <input id="confirm" name="confirm" type="password" autocomplete="new-password" minlength="${PASSWORD_LENGTH.min}" maxlength="${PASSWORD_LENGTH.max}" required>
  </div>`;
}

export function signInPage(input: {
  serverName: string;
  next: string;
  username?: string;
  error?: string;
}): Page {
  return renderPage({
    title: 'Sign in to Atrium',
    style: STYLE,
    formsStayHere: true,
    body: `<main class="page narrow"><section>
<h1>Sign in to Atrium</h1>
<p>See and manage what <strong>${escapeHtml(input.serverName)}</strong> keeps about you, and who can read it.</p>
<form method="post" action="/account/sign-in" class="stack">
  <input type="hidden" name="next" value="${escapeHtml(input.next)}">
  <div>
    <label for="username">Username</label>
    <input id="username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required value="${escapeHtml(input.username ?? '')}"${input.username ? '' : ' autofocus'}>
  </div>
  <div>
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required${input.username ? ' autofocus' : ''}>
  </div>
  ${formError(input.error)}
  <button type="submit" class="primary">Sign in</button>
</form>
<p class="hint">Forgot your password? Ask whoever runs Atrium for a new sign-in link.</p>
<details class="more"><summary>Sign in with an access key instead</summary>
<form method="post" action="/account/sign-in" class="stack">
  <input type="hidden" name="next" value="${escapeHtml(input.next)}">
  <div>
    <label for="key">Access key</label>
    <input id="key" name="key" type="password" autocomplete="off" spellcheck="false" placeholder="atr_…" required>
  </div>
  <button type="submit">Sign in with the key</button>
</form>
</details>
</section></main>`,
  });
}

export function joinPage(input: {
  member: Member;
  serverName: string;
  error?: string;
  token: string;
}): Page {
  const handle = input.member.id.slice(0, input.member.id.lastIndexOf('@'));
  return renderPage({
    title: 'Welcome to Atrium',
    style: STYLE,
    formsStayHere: true,
    body: `<main class="page narrow"><section>
<h1>Welcome to Atrium, ${escapeHtml(input.member.displayName)}</h1>
<p>You have a place on <strong>${escapeHtml(input.serverName)}</strong>: your own memory, which your AI assistant can use, with a private side nobody else sees. Choose a password to finish.</p>
<form method="post" action="/join/${escapeHtml(encodeURIComponent(input.token))}" class="stack">
  <div>
    <label for="username">Your username</label>
    <input id="username" name="username" autocomplete="username" readonly value="${escapeHtml(handle)}">
    <p class="hint">You sign in with this. Your address, which others use to find you, is ${escapeHtml(input.member.id)}.</p>
  </div>
  ${newPasswordFields(true)}
  ${formError(input.error)}
  <button type="submit" class="primary">Save and continue</button>
</form>
</section></main>`,
  });
}

export function linkGonePage(): Page {
  return renderPage({
    title: 'This link no longer works',
    style: STYLE,
    body: `<main class="page narrow"><section>
<h1>This link no longer works</h1>
<p>It was already used, or more than seven days have passed. Ask whoever runs Atrium to send you a new one.</p>
<p><a href="/account/sign-in">Sign in</a> if you already chose a password.</p>
</section></main>`,
  });
}

export function keyPage(input: { key: string; origin: string }): Page {
  const mcp = `${input.origin}/mcp`;
  const claude = `claude mcp add --transport http atrium ${mcp} --header "Authorization: Bearer ${input.key}"`;
  const json = JSON.stringify(
    { mcpServers: { atrium: { url: mcp, headers: { Authorization: `Bearer ${input.key}` } } } },
    null,
    2,
  );
  return renderPage({
    title: 'Your new access key',
    style: STYLE,
    formsStayHere: true,
    body: `<main class="page">
<section>
<h1>Your new access key</h1>
<p class="warning">This is the only time it is shown. Anyone who has it can act as you, so put it only into a program you trust.</p>
${copyBox('key', 'Access key', input.key)}
<h2 class="spaced">Claude Code</h2>
<p>Run this in a terminal:</p>
<pre>${escapeHtml(claude)}</pre>
<h2 class="spaced">Cursor and other programs</h2>
<p>Add this to the program’s MCP settings file:</p>
<pre>${escapeHtml(json)}</pre>
<p class="hint">Then ask it something like “Remember that I’m vegetarian” or “What should I get Mom for her birthday?”</p>
<p><a href="/account#assistants">Back to your page</a></p>
</section>
</main>`,
  });
}

function assistantsSection(input: {
  form: string;
  connections: readonly Connection[];
  publicUrl: string | undefined;
  keys: number;
  admin: boolean;
}) {
  const { form } = input;
  const connections =
    input.connections.length === 0
      ? '<p class="empty">None connected yet.</p>'
      : `<ul class="items">${input.connections
          .map(
            (connection) =>
              `<li><span class="item-text">${escapeHtml(connection.clientName)}<span class="meta">Connected ${date(connection.createdAt)}, last used ${date(connection.lastUsedAt)}</span></span><span class="row-actions">${confirmed(form, `/account/assistants/${encodeURIComponent(connection.id)}/remove`, 'Disconnect', 'Disconnect now')}</span></li>`,
          )
          .join('')}</ul>`;
  const hosted = input.publicUrl
    ? `<p>In the assistant’s settings, add a custom connector (it may be called an MCP server) with this address. When it asks, sign in with your username and password.</p>
  ${copyBox('connector', 'Connector address', `${input.publicUrl}/mcp`)}`
    : `<p>These connect over the internet, so this server needs a public web address first.${
        input.admin
          ? ' You can add one under <a href="/admin#server">Server</a> on the administration page.'
          : ' Whoever runs Atrium can add one.'
      }</p>`;
  const keys =
    input.keys === 0
      ? ''
      : `<details class="more"><summary>You have ${input.keys} ${input.keys === 1 ? 'key' : 'keys'}. Revoke them</summary>${action(form, '/account/keys/revoke', 'Revoke every key now', { danger: true })}</details>`;
  return `<section aria-labelledby="assistants">
  <h2 id="assistants">Your AI assistants</h2>
  <p>Connect your assistant and it saves what you tell it about yourself, and asks Atrium about people who approved you.</p>
  ${connections}
  <h3>ChatGPT, Claude, Gemini or Perplexity</h3>
  ${hosted}
  <h3>Claude Code, Cursor and other programs</h3>
  <p>These use an access key. Make one and Atrium shows you exactly what to paste.</p>
  ${action(form, '/account/keys', 'Make a key')}
  ${keys}
</section>`;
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
  publicUrl: string | undefined;
  keys: number;
  hasPassword: boolean;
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
  const reads =
    input.reads.length === 0
      ? '<p class="empty">No one has read your shared memories yet.</p>'
      : `<ul class="items">${input.reads
          .map(
            (entry) =>
              `<li><span class="item-text">${escapeHtml(entry.reader)}<span class="meta">Read ${entry.memoryIds.length} ${entry.memoryIds.length === 1 ? 'memory' : 'memories'} on ${date(entry.at)}</span></span></li>`,
          )
          .join('')}</ul>`;
  const password = input.hasPassword
    ? `<p>Changing it signs you out everywhere else.</p>
  <form method="post" action="/account/password" class="stack">
    ${formToken(form)}
    <input type="hidden" name="username" autocomplete="username" value="${escapeHtml(member.id)}">
    <div>
      <label for="current">Current password</label>
      <input id="current" name="current" type="password" autocomplete="current-password" required>
    </div>
    ${newPasswordFields()}
    <div><button type="submit">Change password</button></div>
  </form>`
    : `<p>Choose a password to sign in with your username instead of an access key.</p>
  <form method="post" action="/account/password" class="stack">
    ${formToken(form)}
    <input type="hidden" name="username" autocomplete="username" value="${escapeHtml(member.id)}">
    ${newPasswordFields()}
    <div><button type="submit">Save password</button></div>
  </form>`;

  return renderPage({
    title: 'Your Atrium',
    style: STYLE,
    formsStayHere: true,
    body: `<main class="page">
<header>
  <div><h1>${escapeHtml(member.displayName)}</h1><p>${escapeHtml(member.id)}</p></div>
  <nav>${member.admin ? '<a href="/admin">Administration</a>' : ''}${action(form, '/account/sign-out', 'Sign out')}</nav>
</header>
${statusBanner(input)}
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
    <input name="person" aria-label="Username or address" placeholder="Their username, such as mom" required maxlength="320" spellcheck="false" autocomplete="off" autocapitalize="none">
    <button type="submit">Ask to read</button>
  </form>
</section>
<section aria-labelledby="reads">
  <h2 id="reads">Who read your shared memories</h2>
  ${reads}
</section>
${assistantsSection({ form, connections: input.connections, publicUrl: input.publicUrl, keys: input.keys, admin: member.admin })}
<section aria-labelledby="password">
  <h2 id="password">Password</h2>
  ${password}
</section>
<section aria-labelledby="blocked">
  <h2 id="blocked">Blocked</h2>
  <p>Blocking someone ends all access between you, both ways.</p>
  ${blocks}
  <form method="post" action="/account/blocks" class="inline">
    ${formToken(form)}
    <input name="person" aria-label="Username or address to block" placeholder="Their username" required maxlength="320" spellcheck="false" autocomplete="off" autocapitalize="none">
    <button type="submit" class="danger">Block</button>
  </form>
</section>
<p class="hint">Member since ${day(member.createdAt)}.</p>
</main>`,
  });
}
