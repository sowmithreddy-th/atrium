import {
  type Access,
  type AccountEvent,
  type AuditEntry,
  type Block,
  type Connection,
  LIMITS,
  MEMORIES_FILE_LIMIT,
  type Member,
  type Memory,
  PASSWORD_LENGTH,
  splitAnswer,
} from '@atrium-ai/core';
import { escapeHtml, type Page, renderPage } from '../html.js';
import { action, banner, confirmed, date, day, formError, formToken, STYLE } from '../web/ui.js';
import { assistantsSection, KEY_STYLE } from './assistants.js';
import { LOCK_STYLE, LOCKED_TEXT, type LockState, lockNotice, recoverySection } from './lock.js';
import { OVERVIEW_STYLE, overview } from './overview.js';
import { QUESTIONS_STYLE, questionsSection } from './questions.js';
import { READS_STYLE, readsSection } from './reads.js';
import { SAVES_STYLE, savedViaText, savesSection, summarizeSaves } from './saves.js';
import { resetWarning, signInHistory } from './sign-in-history.js';

/** Messages shown after an action. Only these fixed sentences are ever shown, never text from the URL. */
export const NOTICES = {
  welcome: 'Welcome to Atrium. Start by connecting the assistant you already use.',
  'guide-hidden': 'The getting-started steps are hidden.',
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
  unlocked: 'Your private memories are open.',
  'started-again':
    'Done. You have a new lock. Make your recovery key below, then connect your assistants again.',
} as const;

export type Notice = keyof typeof NOTICES;

/**
 * How many memories the page sends in one request when it imports a file in parts. Each request is
 * one batch of placements (`LIMITS.statementsPerCall`): about 14 calls to the model, well inside the
 * 50 a request may make on Cloudflare's free plan, which a whole file of hundreds ran out of, leaving
 * the rest private and unchecked.
 */
export const IMPORT_PART = LIMITS.statementsPerCall;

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
  'recovery-wrong': 'That recovery key does not match. Check it and try again.',
  'not-open': 'Open your private memories first, with your password.',
  'import-unreadable':
    'That is not a memories file, or it is damaged. Choose the .json file a memories page downloaded.',
  'import-newer':
    'That file is from a newer Atrium. Ask your administrator to update this one first.',
  'import-too-large': `That file is too large. Import at most ${MEMORIES_FILE_LIMIT.toLocaleString('en')} memories at a time.`,
} as const;

export type Problem = keyof typeof PROBLEMS;

export interface SaveSummary {
  readonly shared: number;
  readonly private: number;
  readonly refused: number;
  /** Set for an import: memories already kept, so not added again. */
  readonly alreadyThere?: number;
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
    const via = savedViaText(memory.savedVia);
    if (memory.locked) {
      return `<li><span class="item-text"><span class="lock-text">${LOCKED_TEXT}</span><span class="meta">Saved ${date(memory.createdAt)}</span></span><span class="row-actions">${confirmed(form, `${base}/delete`, 'Delete', 'Delete for good')}</span></li>`;
    }
    const answer = splitAnswer(memory.text);
    const text = answer
      ? `${escapeHtml(answer.reason ? `${answer.answer}, because ${answer.reason}` : answer.answer)}<span class="meta">Your answer to: ${escapeHtml(answer.question.text)}</span>`
      : escapeHtml(memory.text);
    return `<li><span class="item-text">${text}${why}<span class="meta">Saved ${date(memory.createdAt)}${via ? ` ${via}` : ''}</span></span><span class="row-actions">${move}${confirmed(form, `${base}/delete`, 'Delete', 'Delete for good')}</span></li>`;
  });
  return `<ul class="items">${items.join('')}</ul>`;
}

/** A person as people know them: their name, with their address under it. */
function personName(id: string, names: Readonly<Record<string, string>>): string {
  const name = names[id];
  return name
    ? `<strong>${escapeHtml(name)}</strong><span class="meta">${escapeHtml(id)}</span>`
    : escapeHtml(id);
}

function personList(
  people: readonly { id: string; at?: Date; actions: string }[],
  empty: string,
  names: Readonly<Record<string, string>>,
): string {
  if (people.length === 0) {
    return `<p class="empty">${escapeHtml(empty)}</p>`;
  }
  const items = people.map(
    (person) =>
      `<li><span class="item-text">${personName(person.id, names)}${person.at ? `<span class="meta">Since ${date(person.at)}</span>` : ''}</span><span class="row-actions">${person.actions}</span></li>`,
  );
  return `<ul class="items">${items.join('')}</ul>`;
}

function statusBanner(input: { notice?: Notice; problem?: Problem; saved?: SaveSummary }) {
  if (input.problem) {
    return banner({ text: PROBLEMS[input.problem], alert: true });
  }
  if (input.saved) {
    const { shared, private: kept, refused, alreadyThere } = input.saved;
    const parts = [
      shared ? `${shared} shared` : '',
      kept ? `${kept} kept private` : '',
      refused
        ? `${refused} not saved, because ${refused === 1 ? 'it is' : 'they are'} never stored`
        : '',
      alreadyThere ? `${alreadyThere} already here` : '',
    ].filter(Boolean);
    const done = alreadyThere === undefined ? 'Saved' : 'Imported';
    return banner({ text: `${done}: ${parts.join(', ') || 'nothing'}.` });
  }
  return input.notice ? banner({ text: NOTICES[input.notice] }) : '';
}

/**
 * The password fields of a form that sets a new password. Their ids are not `password`: the account
 * page's section heading is `#password`, the place its links and redirects go.
 */
function newPasswordFields(autofocus = false): string {
  return `<div>
    <label for="new-password">New password</label>
    <input id="new-password" name="password" type="password" autocomplete="new-password" minlength="${PASSWORD_LENGTH.min}" maxlength="${PASSWORD_LENGTH.max}" required data-hash="new"${autofocus ? ' autofocus' : ''}>
    <p class="hint">At least ${PASSWORD_LENGTH.min} characters. A few words together is easiest to remember, such as “tomatoes grow in june”.</p>
  </div>
  <div>
    <label for="confirm-password">Type it again</label>
    <input id="confirm-password" name="confirm" type="password" autocomplete="new-password" minlength="${PASSWORD_LENGTH.min}" maxlength="${PASSWORD_LENGTH.max}" required data-hash="new">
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
    passwordForms: true,
    body: `<main class="page narrow"><section>
<h1>Sign in to Atrium</h1>
<p>See and manage what <strong>${escapeHtml(input.serverName)}</strong> keeps about you, and who can read it.</p>
<form method="post" action="/account/sign-in" class="stack" data-password data-username="username" data-server="${escapeHtml(input.serverName)}">
  <input type="hidden" name="next" value="${escapeHtml(input.next)}">
  <div>
    <label for="username">Username</label>
    <input id="username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required value="${escapeHtml(input.username ?? '')}"${input.username ? '' : ' autofocus'}>
  </div>
  <div>
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required data-hash="current"${input.username ? ' autofocus' : ''}>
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
  /** They already have a lock: this is a reset, and their recovery key opens it. */
  hasLock?: boolean;
}): Page {
  const handle = input.member.id.slice(0, input.member.id.lastIndexOf('@'));
  return renderPage({
    title: 'Welcome to Atrium',
    style: STYLE,
    formsStayHere: true,
    passwordForms: true,
    body: `<main class="page narrow"><section>
<h1>Welcome to Atrium, ${escapeHtml(input.member.displayName)}</h1>
<p>You have a place on <strong>${escapeHtml(input.serverName)}</strong>: your own memory, which your AI assistant can use, with a private side nobody else sees. Choose a password to finish.</p>
<form method="post" action="/join/${escapeHtml(encodeURIComponent(input.token))}" class="stack" data-password data-member="${escapeHtml(input.member.id)}">
  <div>
    <label for="username">Your username</label>
    <input id="username" name="username" autocomplete="username" readonly value="${escapeHtml(handle)}">
    <p class="hint">You sign in with this. Your address, which others use to find you, is ${escapeHtml(input.member.id)}.</p>
  </div>
  ${newPasswordFields(true)}
  ${
    input.hasLock
      ? `<div>
    <label for="recovery">Recovery key <span class="meta">If you have it</span></label>
    <input id="recovery" name="recovery" autocomplete="off" spellcheck="false" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX">
    <p class="hint">Your private memories are locked with your own key, which a new password cannot open. Your recovery key opens them with it. Without it they stay locked, and you can enter it later from your page. Your shared memories are not affected.</p>
  </div>`
      : ''
  }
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
  /** Display names of the people on this page, by address. */
  names?: Readonly<Record<string, string>>;
  /** The other members of this Atrium, by address, offered to ask without typing a username. */
  others?: readonly string[];
  publicUrl: string | undefined;
  keys: number;
  hasPassword: boolean;
  /** Their own lock on their private memories. */
  lock?: LockState;
  /** Links made for them and used, newest first. */
  signIns?: readonly AccountEvent[];
  /** Whether the member hid the getting-started steps. */
  guideHidden?: boolean;
  /** For an administrator: how many people the server has. */
  members?: number;
  /** For tests; the "last 14 days" end here. */
  now?: Date;
  notice?: Notice;
  problem?: Problem;
  saved?: SaveSummary;
}): Page {
  const { form, member, access } = input;
  const names = input.names ?? {};
  const person = (id: string) => encodeURIComponent(id);
  const shared = input.memories.filter((memory) => memory.placement === 'shared').length;
  const askTo = (id: string, label: string) =>
    action(form, '/account/people/request', label, { fields: { person: id } });
  /** People this member already reads, or asked to. */
  const asked = new Set<string>([...access.reading, ...access.pending].map((item) => item.owner));
  const blocked = new Set<string>(input.blocks.map((item) => item.blocked));
  /** Shown once: someone who reads you, or asks to, already has a row with their own buttons. */
  const listed = new Set<string>(
    [...access.viewers, ...access.requests].map((item) => item.viewer),
  );
  const others = (input.others ?? []).filter(
    (id) => !asked.has(id) && !blocked.has(id) && !listed.has(id),
  );

  const requests = personList(
    access.requests.map((item) => ({
      id: item.viewer,
      at: item.createdAt,
      actions:
        action(form, `/account/people/${person(item.viewer)}/approve`, 'Approve') +
        action(form, `/account/people/${person(item.viewer)}/remove`, 'Decline'),
    })),
    'No one is asking.',
    names,
  );
  const viewers = personList(
    access.viewers.map((item) => ({
      id: item.viewer,
      at: item.updatedAt,
      actions:
        (asked.has(item.viewer) || blocked.has(item.viewer)
          ? ''
          : askTo(item.viewer, 'Ask to read theirs too')) +
        confirmed(
          form,
          `/account/people/${person(item.viewer)}/remove`,
          'Remove',
          'Stop them reading',
        ),
    })),
    'No one yet. People you approve appear here.',
    names,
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
    others.length > 0 ? 'No one yet. Ask someone below.' : 'No one yet.',
    names,
  );
  const ask = personList(
    others.map((id) => ({ id, actions: askTo(id, 'Ask to read') })),
    '',
    names,
  );
  const blocks = personList(
    input.blocks.map((item) => ({
      id: item.blocked,
      at: item.createdAt,
      actions: action(form, `/account/blocks/${person(item.blocked)}/remove`, 'Unblock'),
    })),
    'You have not blocked anyone.',
    names,
  );
  const reads = readsSection({
    reads: input.reads,
    memories: input.memories,
    names: input.names ?? {},
  });
  const password = input.hasPassword
    ? `<p>Changing it signs you out everywhere else.</p>
  <form method="post" action="/account/password" class="stack" data-password data-member="${escapeHtml(member.id)}">
    ${formToken(form)}
    <input type="hidden" name="username" autocomplete="username" value="${escapeHtml(member.id)}">
    <div>
      <label for="current">Current password</label>
      <input id="current" name="current" type="password" autocomplete="current-password" required data-hash="current">
    </div>
    ${newPasswordFields()}
    <div><button type="submit">Change password</button></div>
  </form>`
    : `<p>Choose a password to sign in with your username instead of an access key.</p>
  <form method="post" action="/account/password" class="stack" data-password data-member="${escapeHtml(member.id)}">
    ${formToken(form)}
    <input type="hidden" name="username" autocomplete="username" value="${escapeHtml(member.id)}">
    ${newPasswordFields()}
    <div><button type="submit">Save password</button></div>
  </form>`;

  return renderPage({
    title: 'Your Atrium',
    sendsRequests: true,
    style:
      STYLE + OVERVIEW_STYLE + KEY_STYLE + READS_STYLE + QUESTIONS_STYLE + SAVES_STYLE + LOCK_STYLE,
    formsStayHere: true,
    passwordForms: true,
    body: `<main class="page">
<header>
  <div><h1>${escapeHtml(member.displayName)}</h1><p>${escapeHtml(member.id)}</p></div>
  <nav>${member.admin ? '<a href="/admin">Administration</a>' : ''}${action(form, '/account/sign-out', 'Sign out')}</nav>
</header>
${statusBanner(input)}
${resetWarning(member, input.signIns ?? [], input.now ?? new Date())}
${input.lock ? lockNotice(form, member.id, input.lock, input.memories) : ''}
${overview({ form, memories: input.memories, access, connections: input.connections, keys: input.keys, reads: input.reads, members: member.admin ? input.members : undefined, guideHidden: input.guideHidden ?? false })}
${assistantsSection({ form, connections: input.connections, publicUrl: input.publicUrl, keys: input.keys, admin: member.admin, saves: savesSection(summarizeSaves(input.memories, input.now ?? new Date()), input.connections.length > 0 || input.keys > 0) })}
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
${questionsSection(form, input.memories)}
<section aria-labelledby="memories">
  <h2 id="memories">Your memories</h2>
  <p>People you approve can read what is shared. Private memories are only for you and the assistants you connect.</p>
  <h3>Shared (${shared})</h3>
  ${memoryList(form, input.memories, 'shared')}
  <h3>Private (${input.memories.length - shared})</h3>
  ${memoryList(form, input.memories, 'private')}
  <h3>Take them with you</h3>
  <p>Download your memories as a file, with where each one is placed. Another Atrium can import it, and so can any app that reads the <a href="https://sowmithreddy-th.github.io/atrium/reference/memories-file/">memories file format</a>.</p>
  <p><a href="/account/export" download>Download as a file</a> · <a href="/account/export?as=text" download>Download as text</a>, one per line, to paste into any assistant's memory</p>
  <form method="post" action="/account/import" enctype="multipart/form-data" class="stack" data-import-parts="${IMPORT_PART}" data-import-limit="${MEMORIES_FILE_LIMIT}">
    ${formToken(form)}
    <div>
      <label for="memories-file">Import a memories file</label>
      <input id="memories-file" name="file" type="file" accept=".json,application/json" required>
    </div>
    <p class="hint">Each memory is checked again, as if you typed it. Private ones stay private, and ones you already have are not added twice. A long file can take a minute.</p>
    <div><button type="submit">Import</button></div>
    <p class="hint" data-import-progress aria-live="polite" hidden></p>
  </form>
</section>
<section aria-labelledby="people">
  <h2 id="people">People</h2>
  <h3>Asking to read what you share</h3>
  ${requests}
  <h3>Can read what you share</h3>
  ${viewers}
  <h3>You read, or asked to read</h3>
  ${reading}
  ${others.length > 0 ? `<h3>Others on this Atrium</h3><p class="hint">Ask to read what they share. They see your request and choose.</p>${ask}` : ''}
  <details class="more"><summary>Ask someone by username</summary>
  <form method="post" action="/account/people/request" class="inline">
    ${formToken(form)}
    <input name="person" aria-label="Username or address" placeholder="Their username" required maxlength="320" spellcheck="false" autocomplete="off" autocapitalize="none">
    <button type="submit">Ask to read</button>
  </form>
  </details>
</section>
<section aria-labelledby="reads">
  <h2 id="reads">What people’s assistants saw</h2>
  ${reads}
</section>
<section aria-labelledby="password">
  <h2 id="password">Password</h2>
  ${password}
  ${input.lock ? recoverySection(form, input.lock) : ''}
  ${signInHistory(member, input.signIns ?? [], input.names ?? {})}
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
