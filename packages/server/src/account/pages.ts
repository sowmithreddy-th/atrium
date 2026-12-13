import {
  type Access,
  type AccountEvent,
  type Block,
  type Connection,
  HANDLE_RULES,
  isStandIn,
  LIMITS,
  MEMORIES_FILE_LIMIT,
  type Member,
  type Memory,
  PASSWORD_LENGTH,
  type Readers,
  splitAnswer,
} from '@atrium-ai/core';
import { escapeHtml, type Page, renderPage } from '../html.js';
import type { Announcement } from '../updates.js';
import {
  action,
  avatar,
  banner,
  confirmed,
  copyBox,
  date,
  day,
  formError,
  formToken,
  HANDLE_PATTERN,
  STYLE,
  shortList,
} from '../web/ui.js';
import { ANNOUNCEMENT_STYLE, announcementCard, type Device } from './announcement.js';
import { assistantsSection, KEY_STYLE } from './assistants.js';
import {
  LOCK_STYLE,
  LOCKED_TEXT,
  type LockState,
  lockNotice,
  recoverySection,
  unlockLine,
} from './lock.js';
import { guideShowing, OVERVIEW_STYLE, type OverviewInput, overview } from './overview.js';
import { reasonText } from './placement.js';
import { QUESTIONS_STYLE, type QuestionView, questionsSection } from './questions.js';
import { readsSection } from './reads.js';
import { SAVES_STYLE, savedViaText, savesSection, summarizeSaves } from './saves.js';
import { resetWarning, signInHistory } from './sign-in-history.js';

/** Messages shown after an action. Only these fixed sentences are ever shown, never text from the URL. */
export const NOTICES = {
  welcome: 'Welcome to Atrium. Start by connecting the assistant you already use.',
  'guide-hidden': 'The getting-started steps are hidden.',
  'announcement-closed': 'Closed. It will not show again.',
  'recovery-key-saved':
    'Your recovery key is made. Keep it somewhere safe: it opens your private memories if you forget your password.',
  'memory-shared': 'Shared. The people who can read what you share can now read it.',
  'readers-everyone':
    'Everyone on this Atrium can now read what you share. Your private memories stay private.',
  'readers-approved': 'Now only people you approve can read what you share.',
  'memory-private': 'Made private. Only you can see it now.',
  'recheck-shared': 'Checked. It is safe to share, so it is shared now.',
  'recheck-private': 'Checked. It stays private: the filter keeps this kind of thing to you.',
  'recheck-unchecked':
    'The filter still could not check it, so it stays private. Try again in a little while.',
  'recheck-refused':
    'Checked. It is something Atrium never keeps, such as a password or an ID number, so it is deleted.',
  'memory-deleted': 'Deleted for good.',
  'memory-restored':
    'Restored. It is used again, beside the fact that replaced it. Delete whichever one is wrong.',
  approved: 'Approved. They can now read what you share.',
  removed: 'Done. They can no longer read what you share.',
  requested: 'Request sent. You can read what they share once they approve you.',
  left: 'Done. You no longer read what they share.',
  blocked: 'Blocked. Neither of you can reach the other now.',
  withheld:
    'Done. They see nothing you share now, in this group or any other, until you share with them again. They are not told.',
  'shared-again': 'You share with them again, as with everyone else in your groups.',
  unblocked: 'Unblocked. Approvals between you are not restored.',
  'unblocked-groups':
    'Unblocked. In any group you are both in, you see what each other shares again.',
  disconnected: 'Disconnected. That assistant can no longer act for you.',
  'keys-revoked': 'Your keys no longer work. Programs that used them are disconnected.',
  'name-saved': 'Saved. Everyone on this Atrium now sees your new name.',
  'photo-saved': 'Saved. People on this Atrium now see your photo beside your name.',
  'photo-removed': 'Your photo is removed.',
  'password-changed':
    'Password saved. Every other browser was signed out; your assistants stay connected.',
  unlocked: 'Your private memories are open.',
  'started-again':
    'Done. You have a new lock. Make your recovery key below, then connect your assistants again.',
  'audience-saved': 'Saved. Only the people you chose see that memory now.',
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
  'photo-format':
    'That photo could not be used. Choose a JPEG photo of at most 200 KB; with its script running, your page shrinks any photo for you.',
  not_found: 'That is no longer there. It may have been changed already.',
  not_available: 'That person cannot be reached.',
  forbidden: 'You cannot do that.',
  expired: 'This page was open too long, or came from somewhere else. Please try again.',
  internal: 'Something went wrong on the server. Please try again.',
  'wrong-password': 'Your current password is not right.',
  'delete-wrong-password': 'That password is not right, so nothing was deleted.',
  rate_limited: 'Too many wrong passwords. Wait a few minutes, then try again.',
  'weak-password': `Use at least ${PASSWORD_LENGTH.min} characters for your password, and not your username. A few words with spaces between them is easiest to remember.`,
  'password-mismatch': 'The two new passwords are not the same.',
  'name-length': 'Use a name of 1 to 100 characters.',
  'block-self': 'You cannot block yourself.',
  'block-unknown':
    'There is no one with that username on this Atrium. Check the spelling, or pick a name as you type.',
  'recovery-wrong': 'That recovery key does not match. Check it and try again.',
  'not-open': 'Open your private memories first, with your password.',
  'import-unreadable':
    'That is not a memories file, or it is damaged. Choose the .json file a memories page downloaded.',
  'import-newer':
    'That file is from a newer Atrium. Ask your administrator to update this one first.',
  'import-too-large': `That file is too large. Import at most ${MEMORIES_FILE_LIMIT.toLocaleString('en')} memories at a time.`,
  'audience-none': 'Choose at least one group, or Everyone in your groups.',
} as const;

export type Problem = keyof typeof PROBLEMS;

export interface SaveSummary {
  readonly shared: number;
  readonly private: number;
  readonly refused: number;
  /** Set for an import: memories already kept, so not added again. */
  readonly alreadyThere?: number;
  /** Typed facts already kept, so not saved again. */
  readonly alreadySaved?: number;
  /** Saved facts that changed an earlier one, which is now under Replaced. */
  readonly updated?: number;
}

const CHOICE_STYLE = `
  label.choice { display: flex; gap: 10px; align-items: flex-start; font-weight: 400; cursor: pointer; }
  label.choice { padding: 6px 0; }
  label.choice input { width: 20px; height: 20px; margin-top: 2px; flex-shrink: 0; accent-color: var(--accent); }
  label.choice > span { display: grid; }
  .person .meta { display: inline; }
  .status { margin-top: 2px; }
  .status::first-letter { text-transform: uppercase; }
  .status .asking { color: var(--accent); }
  /* Shown only while "Only people I approve" is chosen; hidden, its ticks still go with the form. */
  fieldset.keep { display: none; border: 0; padding: 0 0 0 30px; margin: 0; min-width: 0; }
  fieldset.keep legend { font-weight: 600; padding: 0; }
  form:has(input[name="readers"][value="approved"]:checked) fieldset.keep { display: block; }
  p.change { display: none; margin: 0 0 0 30px; }
  /* Save lights up once the choice differs from what is saved, so a switch shows what to press. */
  form.readers[data-current="everyone"]:has(input[name="readers"][value="approved"]:checked) button[type="submit"],
  form.readers[data-current="approved"]:has(input[name="readers"][value="everyone"]:checked) button[type="submit"] { background: var(--accent); border-color: var(--accent); color: var(--panel); }
  form:has(input[name="readers"][value="everyone"]:checked) p.to-everyone,
  form:has(input[name="readers"][value="approved"]:checked) p.to-approved { display: block; }
`;

/** How many of each kind the main page shows; the rest are on the kind's own page. */
export const MEMORIES_SHOWN = 5;
/** How many a page of the full list holds. */
export const MEMORIES_PER_PAGE = 100;
/** How many people a list on the page shows before "Show more". */
export const PEOPLE_SHOWN = 5;

export type Placement = 'shared' | 'private';

/** A group the person is in, in a home (see home.ts): its name and what it is called. */
export interface GroupChoice {
  readonly name: string;
  readonly title: string;
  /** How many people it has, when known. */
  readonly members?: number;
}

const AUDIENCE_STYLE = `
  details.audience { margin-top: 4px; }
  details.audience > summary { cursor: pointer; font-size: 13px; color: var(--muted); list-style: none; }
  details.audience > summary::-webkit-details-marker { display: none; }
  details.audience > summary::after { content: ' ▾'; }
  details.audience[open] > summary::after { content: ' ▴'; }
  details.audience form { margin-top: 8px; }
  details.audience fieldset { border: 0; padding: 0 0 0 26px; margin: 0; }
`;

/** Who sees a shared memory, in words: everyone in their groups, the groups chosen, or no one now. */
function audienceText(memory: Memory, groups: readonly GroupChoice[]): string {
  if (!memory.audience) {
    return 'Everyone in your groups';
  }
  const chosen = groups.filter((group) => memory.audience?.includes(group.name));
  return chosen.length > 0
    ? `Only ${chosen.map((group) => group.title).join(', ')}`
    : 'No one now: you are no longer in the groups it was for';
}

/** The choice of who sees one shared memory, folded under the words for who sees it now. */
function audienceChooser(
  form: string,
  memory: Memory,
  groups: readonly GroupChoice[],
  back: Record<string, string>,
): string {
  const some = memory.audience !== undefined;
  const boxes = groups
    .map(
      (group) =>
        `<label class="choice"><input type="checkbox" name="group:${escapeHtml(group.name)}" value="1"${memory.audience?.includes(group.name) ? ' checked' : ''}><span>${escapeHtml(group.title)}</span></label>`,
    )
    .join('');
  const fields = Object.entries(back)
    .map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`)
    .join('');
  return `<details class="audience"><summary>Seen by: ${escapeHtml(audienceText(memory, groups))}</summary>
  <form method="post" action="/account/memories/${encodeURIComponent(memory.id)}/audience" class="stack">
    ${formToken(form)}${fields}
    <label class="choice"><input type="radio" name="audience" value="everyone"${some ? '' : ' checked'}><span>Everyone in your groups</span></label>
    <label class="choice"><input type="radio" name="audience" value="some"${some ? ' checked' : ''}><span>Only these groups</span></label>
    ${groups.length > 0 ? `<fieldset>${boxes}</fieldset>` : '<p class="hint">You are in no groups yet.</p>'}
    <div><button type="submit">Save</button></div>
  </form>
</details>`;
}

/**
 * Rows for memories of one placement. `returnTo` is where their buttons come back to; `groups`,
 * in a home, lets each shared memory choose who sees it.
 */
function memoryItems(
  form: string,
  list: readonly Memory[],
  returnTo?: string,
  groups?: readonly GroupChoice[],
): string[] {
  const back: Record<string, string> = returnTo ? { back: returnTo } : {};
  return list.map((memory) => {
    const placement = memory.placement;
    const base = `/account/memories/${encodeURIComponent(memory.id)}`;
    const remove = confirmed(form, `${base}/delete`, 'Delete', 'Delete for good', {
      fields: back,
      question: 'Delete this memory for good?',
    });
    const move =
      placement === 'shared'
        ? action(form, `${base}/placement`, 'Make private', {
            fields: { placement: 'private', ...back },
          })
        : action(form, `${base}/placement`, 'Share', { fields: { placement: 'shared', ...back } });
    const why =
      placement === 'private' ? `<span class="meta">${escapeHtml(reasonText(memory))}</span>` : '';
    // The filter could not check it: ask it again before the person has to decide alone.
    const unchecked =
      memory.placedBy === 'filter' &&
      memory.reasons.some((reason) => reason.kind === 'check_failed');
    const again = unchecked ? action(form, `${base}/recheck`, 'Check again', { fields: back }) : '';
    const via = savedViaText(memory.savedVia);
    if (memory.locked) {
      return `<li><span class="item-text"><span class="lock-text">${LOCKED_TEXT}</span><span class="meta">Saved ${date(memory.createdAt)}</span></span><span class="row-actions">${remove}</span></li>`;
    }
    const answer = splitAnswer(memory.text);
    const text = answer
      ? `${escapeHtml(answer.reason ? `${answer.answer}, because ${answer.reason}` : answer.answer)}<span class="meta">Your answer to: ${escapeHtml(answer.question.text)}</span>`
      : escapeHtml(memory.text);
    const audience =
      groups && placement === 'shared' ? audienceChooser(form, memory, groups, back) : '';
    return `<li><span class="item-text">${text}${why}<span class="meta">Saved ${date(memory.createdAt)}${via ? ` ${via}` : ''}</span>${audience}</span><span class="row-actions">${again}${move}${remove}</span></li>`;
  });
}

const EMPTY: Record<Placement, string> = {
  shared: 'Nothing shared yet.',
  private: 'Nothing private.',
};

/** The newest few of one placement on the main page, and a way to all of them. */
function memoryGroup(
  form: string,
  memories: readonly Memory[],
  placement: Placement,
  groups?: readonly GroupChoice[],
) {
  const list = memories.filter((memory) => memory.placement === placement);
  if (list.length === 0) {
    return `<p class="empty">${EMPTY[placement]}</p>`;
  }
  const rows = memoryItems(form, list.slice(0, MEMORIES_SHOWN), undefined, groups);
  const all =
    list.length > MEMORIES_SHOWN
      ? `<p class="see-all"><a href="/account/memories/${placement}">See all ${list.length} ${placement} memories, or search them</a></p>`
      : '';
  return `<ul class="items">${rows.join('')}</ul>${all}`;
}

/**
 * Facts a newer one changed, folded: what replaced each, and a way to put it back. Nobody reads
 * them, so they are out of the way unless the owner looks.
 */
function replacedGroup(form: string, replaced: readonly Memory[], current: readonly Memory[]) {
  if (replaced.length === 0) {
    return '';
  }
  const byId = new Map(current.map((memory) => [memory.id, memory]));
  const rows = replaced.map((memory) => {
    const base = `/account/memories/${encodeURIComponent(memory.id)}`;
    const restore = action(form, `${base}/restore`, 'Restore');
    const remove = confirmed(form, `${base}/delete`, 'Delete', 'Delete for good', {
      question: 'Delete this memory for good?',
    });
    const newer = memory.replaced ? byId.get(memory.replaced.by) : undefined;
    const by =
      newer && !newer.locked
        ? `Replaced by “${escapeHtml(newer.text)}”`
        : 'Replaced by a newer fact';
    const when = memory.replaced ? ` on ${date(memory.replaced.at)}` : '';
    const text = memory.locked
      ? `<span class="lock-text">${LOCKED_TEXT}</span>`
      : escapeHtml(memory.text);
    return `<li><span class="item-text">${text}<span class="meta">${by}${when}</span></span><span class="row-actions">${restore}${remove}</span></li>`;
  });
  return `<details class="more" id="replaced"><summary>Replaced (${replaced.length})</summary>
  <p class="hint">Facts that a newer one changed. Nobody reads them, your assistants included. Restore one if the change was wrong, and it is used again beside the newer fact.</p>
  <ul class="items">${rows.join('')}</ul>
</details>`;
}

/** Whether a memory holds every word of a search, in any order. */
function matches(memory: Memory, words: readonly string[]): boolean {
  if (memory.locked) {
    return false;
  }
  const text = memory.text.toLocaleLowerCase();
  return words.every((word) => text.includes(word));
}

/** All of one placement, newest first, searched and in pages: its own page. */
export function memoriesPage(input: {
  form: string;
  member: Member;
  memories: readonly Memory[];
  placement: Placement;
  query: string;
  page: number;
  notice?: Notice;
  problem?: Problem;
  /** In a home: the groups each shared memory can be meant for. */
  groups?: readonly GroupChoice[];
}): Page {
  const { form, placement } = input;
  const all = input.memories.filter((memory) => memory.placement === placement);
  const words = input.query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length > 0 ? all.filter((memory) => matches(memory, words)) : all;
  const pages = Math.max(1, Math.ceil(found.length / MEMORIES_PER_PAGE));
  const page = Math.min(Math.max(1, input.page), pages);
  const shown = found.slice((page - 1) * MEMORIES_PER_PAGE, page * MEMORIES_PER_PAGE);
  const address = (n: number) => {
    const query = new URLSearchParams();
    if (input.query) query.set('q', input.query);
    if (n > 1) query.set('page', String(n));
    const text = query.toString();
    return `/account/memories/${placement}${text ? `?${text}` : ''}`;
  };
  const here = address(page);
  const title = placement === 'shared' ? 'Shared memories' : 'Private memories';
  const locked = words.length > 0 && all.some((memory) => memory.locked);
  const summary =
    words.length > 0
      ? `<p>${found.length} of ${all.length} match “${escapeHtml(input.query)}”. <a href="${address(1).split('?')[0]}">Show all</a></p>`
      : `<p>${all.length} in all, newest first.</p>`;
  const list =
    shown.length > 0
      ? `<ul class="items">${memoryItems(form, shown, here, input.groups).join('')}</ul>`
      : `<p class="empty">${words.length > 0 ? 'Nothing matches.' : EMPTY[placement]}</p>`;
  const paging =
    pages > 1
      ? `<nav class="paging">${page > 1 ? `<a href="${address(page - 1)}">Newer</a>` : ''}<span class="meta">Page ${page} of ${pages}</span>${page < pages ? `<a href="${address(page + 1)}">Older</a>` : ''}</nav>`
      : '';
  const other = placement === 'shared' ? 'private' : 'shared';
  return renderPage({
    title,
    style: `${STYLE}${SAVES_STYLE}${LOCK_STYLE}${CHOICE_STYLE}${AUDIENCE_STYLE}
  .search { display: flex; gap: 8px; } .search input { flex: 1; }
  nav.paging { display: flex; gap: 16px; align-items: baseline; margin-top: 16px; }`,
    formsStayHere: true,
    body: `<main class="page">
<header>
  <div><h1>${title}</h1><p><a href="/account#memories">Back to your page</a> · <a href="/account/memories/${other}">${other === 'shared' ? 'Shared' : 'Private'} memories</a></p></div>
</header>
${banner(input.notice ? { text: NOTICES[input.notice] } : input.problem ? { text: PROBLEMS[input.problem], alert: true } : undefined)}
<section aria-labelledby="list" data-swap="list">
  <h2 id="list" class="visually-hidden">${title}</h2>
  <form method="get" action="/account/memories/${placement}" class="search" role="search">
    <label for="q" class="visually-hidden">Search ${placement} memories</label>
    <input id="q" name="q" type="search" value="${escapeHtml(input.query)}" maxlength="200" placeholder="Search ${placement} memories">
    <button type="submit">Search</button>
  </form>
  ${summary}
  ${locked ? '<p class="hint">Your private memories are locked, so their words cannot be searched. Open them on your page first.</p>' : ''}
  ${list}
  ${paging}
</section>
</main>`,
  });
}

/** A person as people know them: their name, with their address under it. */
/** A person's name over how they are found: their address, or in a home just their username. */
function personName(id: string, names: Readonly<Record<string, string>>, handle = false): string {
  const name = names[id];
  const shown = handle && id.includes('@') ? id.slice(0, id.lastIndexOf('@')) : id;
  return name
    ? `<strong>${escapeHtml(name)}</strong><span class="meta">${escapeHtml(shown)}</span>`
    : escapeHtml(shown);
}

function personList(
  people: readonly { id: string; at?: Date; actions: string }[],
  empty: string,
  names: Readonly<Record<string, string>>,
  photos?: ReadonlyMap<string, string>,
  handle = false,
): string {
  if (people.length === 0) {
    return `<p class="empty">${escapeHtml(empty)}</p>`;
  }
  const items = people.map(
    (person) =>
      `<li><span class="who">${avatar(person.id, names[person.id], photos)}<span class="item-text">${personName(person.id, names, handle)}${person.at ? `<span class="meta">Since ${date(person.at)}</span>` : ''}</span></span><span class="row-actions">${person.actions}</span></li>`,
  );
  return shortList(items, PEOPLE_SHOWN);
}

function statusBanner(input: { notice?: Notice; problem?: Problem; saved?: SaveSummary }) {
  if (input.problem) {
    return banner({ text: PROBLEMS[input.problem], alert: true });
  }
  if (input.saved) {
    const { shared, private: kept, refused, alreadyThere, alreadySaved, updated } = input.saved;
    const parts = [
      shared ? `${shared} shared` : '',
      kept ? `${kept} kept private` : '',
      refused
        ? `${refused} not saved, because ${refused === 1 ? 'it is' : 'they are'} never stored`
        : '',
      alreadyThere ? `${alreadyThere} already here` : '',
      alreadySaved ? `${alreadySaved} already saved, so not added again` : '',
    ].filter(Boolean);
    if (alreadySaved && !shared && !kept && !refused) {
      return banner({
        text: `Nothing new: ${alreadySaved === 1 ? 'that is' : 'those are'} already saved.`,
      });
    }
    const done = alreadyThere === undefined ? 'Saved' : 'Imported';
    const change = updated
      ? ` ${updated === 1 ? 'One changes' : `${updated} change`} what you saved before, so the earlier ${updated === 1 ? 'fact is' : 'facts are'} now under Replaced in Your memories, where you can restore ${updated === 1 ? 'it' : 'them'}.`
      : '';
    return banner({ text: `${done}: ${parts.join(', ') || 'nothing'}.${change}` });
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
    <p class="hint">At least ${PASSWORD_LENGTH.min} characters. A few words with spaces between them is easiest to remember, such as “tomatoes grow in june”. No space at the start or end.</p>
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
  /** This Atrium's web address, where they will sign in afterwards. */
  origin?: string;
  error?: string;
  token: string;
  /** They already have a lock: this is a reset, and their recovery key opens it. */
  hasLock?: boolean;
  /**
   * They have never chosen a password: this is their invitation, so they set their own name and
   * username, which the administrator only suggested. A reset link changes neither.
   */
  firstJoin?: boolean;
  /** What they typed, shown again after a problem. */
  values?: { name: string; username: string };
}): Page {
  const handle = input.member.id.slice(0, input.member.id.lastIndexOf('@'));
  // A new invitation holds stand-ins: they choose their own name and username, from empty boxes.
  const fresh = isStandIn(input.member.id);
  const site = input.origin
    ? ` at <strong>${escapeHtml(input.origin.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</strong>`
    : '';
  const joinAt = `/join/${escapeHtml(encodeURIComponent(input.token))}`;
  const head = input.firstJoin
    ? `<h1>Welcome to Atrium</h1>
<p>You have a place on <strong>${escapeHtml(input.serverName)}</strong>: your own memory, which your AI assistant can use, with a private side nobody else sees. ${fresh ? 'Choose your name and username' : 'Check your name and username'}, then choose a password to finish.</p>
<form method="post" action="${joinAt}" class="stack" data-password data-username="username" data-server="${escapeHtml(input.serverName)}">
  <div>
    <label for="name">Your name</label>
    <input id="name" name="name" required maxlength="100" autocomplete="name" value="${escapeHtml(input.values?.name ?? (fresh ? '' : input.member.displayName))}" placeholder="Priya Sharma">
    <p class="hint">Everyone on this Atrium, and their assistants, know you by this. You can change it later on your page.</p>
  </div>
  <div>
    <label for="username">Your username</label>
    <input id="username" name="username" required maxlength="30" autocomplete="username" autocapitalize="none" spellcheck="false" pattern="${HANDLE_PATTERN}" title="${escapeHtml(HANDLE_RULES)}" value="${escapeHtml(input.values?.username ?? (fresh ? '' : handle))}" placeholder="priya">
    <p class="hint">You sign in with this${site}, and others find you by it, as <em>username</em>@${escapeHtml(input.serverName)}. ${fresh ? 'It stays once you join.' : 'Change it now if you like: it stays once you join.'}</p>
  </div>
  ${newPasswordFields()}`
    : `<h1>Welcome to Atrium, ${escapeHtml(input.member.displayName)}</h1>
<p>You have a place on <strong>${escapeHtml(input.serverName)}</strong>: your own memory, which your AI assistant can use, with a private side nobody else sees. Choose a password to finish.</p>
<form method="post" action="${joinAt}" class="stack" data-password data-member="${escapeHtml(input.member.id)}">
  <div>
    <label for="username">Your username</label>
    <input id="username" name="username" autocomplete="username" readonly value="${escapeHtml(handle)}">
    <p class="hint">You sign in with this${site}. Your address, which others use to find you, is ${escapeHtml(input.member.id)}.</p>
  </div>
  ${newPasswordFields(true)}`;
  return renderPage({
    title: 'Welcome to Atrium',
    style: STYLE,
    formsStayHere: true,
    passwordForms: true,
    body: `<main class="page narrow"><section>
${head}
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
    title: 'Sign in to Atrium',
    style: STYLE,
    body: `<main class="page narrow"><section>
<h1>Already joined?</h1>
<p>This link works only once, so sign in with your username and the password you chose.</p>
<p><a class="button primary" href="/account/sign-in">Sign in</a></p>
<p class="hint">Not joined yet? Then the link has expired, as links last seven days. Ask whoever runs Atrium to send you a new one.</p>
</section></main>`,
  });
}

/** Shown once, right after joining: where to come back, since the invitation link works only once. */
function keepAddress(origin: string, member: Member): string {
  const address = `${origin.replace(/\/$/, '')}/account`;
  return `<section class="keep-address" aria-labelledby="keep-address">
  <h2 id="keep-address">Welcome to Atrium, ${escapeHtml(member.displayName)}</h2>
  <p>Keep this address: it is where you come back to your page. Bookmark it, or add it to your home screen on a phone, because your invitation link works only once.</p>
  ${copyBox('atrium-address', 'Your Atrium', address)}
  <p class="hint">You sign in with the username <strong>${escapeHtml(member.id.slice(0, member.id.lastIndexOf('@')))}</strong> and your password. Let your browser save the password when it offers.</p>
</section>`;
}

export function accountPage(input: {
  form: string;
  /** Which question to ask: see `QuestionView`. */
  questions?: QuestionView;
  member: Member;
  memories: readonly Memory[];
  /** Memories a later one replaced, newest first. */
  replaced?: readonly Memory[];
  access: {
    viewers: readonly Access[];
    requests: readonly Access[];
    reading: readonly Access[];
    pending: readonly Access[];
  };
  blocks: readonly Block[];
  connections: readonly Connection[];
  /** Questions about this member answered from what they share, lately. */
  answered: number;
  /** Display names of the people on this page, by address. */
  names?: Readonly<Record<string, string>>;
  /** The version of each member's photo, for those who have one. */
  photos?: ReadonlyMap<string, string> | undefined;
  /** Whether members may add a photo here. */
  photosOn?: boolean;
  /** The other members of this Atrium, by address. */
  others?: readonly string[];
  /** Who may read this member's shared memories. */
  readers?: Readers;
  /** The members who may read this member's shared memories, by address. */
  readersOf?: readonly string[];
  /** People the member does not share with (see `Atrium.withhold`). */
  withheld?: readonly string[];
  /** In a home: how many shared memories each person lets the member read now, by id. */
  sharedWithMe?: ReadonlyMap<string, number> | undefined;
  /** The members this member may ask about, by address. */
  canAsk?: readonly string[];
  publicUrl: string | undefined;
  /** This Atrium's web address, shown to a new member so they can come back. */
  origin?: string;
  keys: number;
  hasPassword: boolean;
  /** Their own lock on their private memories. */
  lock?: LockState;
  /** The account page, when their password is kept by an account for every Atrium they are in. */
  accountUrl?: string;
  /** Links made for them and used, newest first. */
  signIns?: readonly AccountEvent[];
  /** Whether the member hid the getting-started steps. */
  guideHidden?: boolean;
  /** The makers' announcement, unless this member closed it. */
  announcement?: Announcement | undefined;
  /** Which phone the page was opened on, for the announcement's store link. */
  device?: Device;
  /** For an administrator: how many people the server has. */
  members?: number;
  /** For tests; the "last 14 days" end here. */
  now?: Date;
  notice?: Notice;
  problem?: Problem;
  saved?: SaveSummary;
  /**
   * This page is in a home (see home.ts): the groups decide who sees what is shared, there are no
   * approvals, and the person can delete their account here.
   */
  home?: {
    readonly service: string;
    readonly groups: readonly GroupChoice[];
    readonly groupsUrl: string;
  };
}): Page {
  const { form, member, access } = input;
  const home = input.home;
  const names = input.names ?? {};
  const person = (id: string) => encodeURIComponent(id);
  const shared = input.memories.filter((memory) => memory.placement === 'shared').length;
  const askTo = (id: string, label: string) =>
    action(form, '/account/people/request', label, { fields: { person: id } });
  const mode = input.readers ?? 'everyone';
  const welcome = input.notice === 'welcome' && input.origin !== undefined;
  const lock = input.lock;
  /** The recovery key is a step while this browser can make it. */
  const recoveryKey =
    lock && lock.status === 'open' && lock.opened ? { made: lock.hasRecoveryKey } : undefined;
  const start: OverviewInput = {
    form,
    memories: input.memories,
    access,
    readers: mode,
    readerCount: (input.readersOf ?? []).length,
    connections: input.connections,
    keys: input.keys,
    answered: input.answered,
    members: member.admin ? input.members : undefined,
    guideHidden: input.guideHidden ?? false,
    recoveryKey,
    home: home ? { groups: home.groups, name: member.displayName } : undefined,
  };
  const canAsk = input.canAsk ?? [];
  const blocked = new Set<string>(input.blocks.map((item) => item.blocked));
  const withheld = new Set<string>(input.withheld ?? []);
  const pending = new Set<string>(access.pending.map((item) => item.owner));

  // One row per person on this Atrium: whether they read you, whether you can ask about them, and
  // only the buttons that apply. Anyone asking to read you comes first, since they wait on you.
  const readsMe = new Set<string>(
    mode === 'approved' ? access.viewers.map((item) => item.viewer) : (input.readersOf ?? []),
  );
  const askingMe = new Set<string>(
    mode === 'approved' ? access.requests.map((item) => item.viewer) : [],
  );
  const canAskSet = new Set<string>(canAsk);
  const byName = (a: string, b: string) => (names[a] ?? a).localeCompare(names[b] ?? b);
  // Someone the member stopped sharing with stays listed, so it can be undone, even out of every group.
  const here = [
    ...new Set([...(input.others ?? []), ...readsMe, ...canAsk, ...askingMe, ...withheld]),
  ].filter((id) => !blocked.has(id));
  const order = [
    ...here.filter((id) => askingMe.has(id)).sort(byName),
    ...here.filter((id) => !askingMe.has(id)).sort(byName),
  ];
  const rows = order.map((id) => {
    const facts: string[] = [];
    const buttons: string[] = [];
    const who = person(id);
    if (home) {
      // The groups decide: what each person sees of the other, said plainly, and no approvals.
      // Someone the member stopped sharing with sees nothing, whatever their groups.
      const held = withheld.has(id);
      facts.push(
        held
          ? 'You don’t share with them'
          : readsMe.has(id)
            ? 'Sees what you share'
            : 'Does not see what you share now',
      );
      // How much, as Clonaar's cast list says "12 things shared"; none now is drawn faint.
      const count = input.sharedWithMe?.get(id);
      const sharesWithMe = canAskSet.has(id);
      facts.push(
        !sharesWithMe
          ? 'they do not share with you now'
          : count === undefined
            ? 'you can ask about them'
            : `${count.toLocaleString('en-US')} ${count === 1 ? 'thing' : 'things'} shared with you`,
      );
      const name = names[id];
      // Named, so it never reads as the whole group's switch.
      const first = (name ?? '').split(' ')[0] || id.slice(0, id.lastIndexOf('@'));
      const change = held
        ? action(form, `/account/people/${who}/share-again`, `Share with ${first} again`)
        : confirmed(
            form,
            `/account/people/${who}/withhold`,
            `Stop sharing with ${first}`,
            `Stop sharing with ${first}`,
            {
              plain: true,
              question: `Stop sharing with ${name ?? first}? They stop seeing everything you share, in every group you are both in, until you share with them again. They are not told, and you still see what they share.`,
            },
          );
      return `<li${sharesWithMe ? '' : ' class="quiet"'}><span class="who">${avatar(id, name, input.photos)}<span class="item-text"><span class="person">${name ? `<strong>${escapeHtml(name)}</strong> <span class="meta">${escapeHtml(id.slice(0, id.lastIndexOf('@')))}</span>` : escapeHtml(id)}</span><span class="meta status">${facts.join(' · ')}</span></span></span><span class="row-actions">${change}</span></li>`;
    }
    if (askingMe.has(id)) {
      facts.push('<strong class="asking">Asks to read you</strong>');
      buttons.push(
        action(form, `/account/people/${who}/approve`, 'Approve'),
        action(form, `/account/people/${who}/remove`, 'Decline'),
      );
    } else if (readsMe.has(id)) {
      facts.push('Reads you');
      if (mode === 'approved') {
        buttons.push(
          confirmed(form, `/account/people/${who}/remove`, 'Remove', 'Stop them reading', {
            question: 'Stop them reading what you share? They stop at once.',
          }),
        );
      }
    } else {
      facts.push('Does not read you');
      buttons.push(action(form, `/account/people/${who}/approve`, 'Let them read'));
    }
    if (canAskSet.has(id)) {
      facts.push('you can ask about them');
    } else if (pending.has(id)) {
      facts.push('your request to read them is waiting');
      buttons.push(action(form, `/account/people/${who}/leave`, 'Withdraw request'));
    } else {
      facts.push('they approve who reads them');
      buttons.push(askTo(id, 'Ask to read'));
    }
    const name = names[id];
    return `<li><span class="who">${avatar(id, name, input.photos)}<span class="item-text"><span class="person">${name ? `<strong>${escapeHtml(name)}</strong> <span class="meta">${escapeHtml(id)}</span>` : escapeHtml(id)}</span><span class="meta status">${facts.join(' · ')}</span></span></span><span class="row-actions">${buttons.join('')}</span></li>`;
  });
  const peopleHere =
    rows.length > 0
      ? shortList(rows, PEOPLE_SHOWN)
      : home
        ? `<p class="empty">No one yet. Start a group, or join one with an invitation link, on <a href="${escapeHtml(home.groupsUrl)}">your groups</a>.</p>`
        : '<p class="empty">No one else is on this Atrium yet. Invited people appear here.</p>';
  // Moving to approval keeps the people reading you now; untick anyone who should ask first.
  const current = input.readersOf ?? [];
  const keepList =
    mode === 'everyone' && current.length > 0
      ? `<fieldset class="keep"><legend>Keep these people reading you</legend>
      <p class="meta">They can read you now. Untick anyone who should ask first, then press Save.</p>
      <input type="hidden" name="choosing" value="1">
      ${current
        .map(
          (id) =>
            `<label class="choice"><input type="checkbox" name="keep:${escapeHtml(id)}" value="1" checked><span>${personName(id, names)}</span></label>`,
        )
        .join('')}
    </fieldset>`
      : mode === 'everyone'
        ? '<p class="change to-approved">From now on, people ask before they can read what you share, and you choose. Press Save to change.</p>'
        : '';
  // Moving back to everyone: what changes, said before Save, so picking it visibly does something.
  const toEveryone =
    mode === 'approved'
      ? `<p class="change to-everyone">Everyone on this Atrium will be able to read what you share, without asking${access.requests.length > 0 ? `, including ${access.requests.length === 1 ? 'the person' : `the ${access.requests.length} people`} asking now` : ''}. The people you approved stay approved if you switch back. Press Save to change.</p>`
      : '';
  const readersForm = `<form method="post" action="/account/readers" class="stack readers" data-current="${mode}">
    ${formToken(form)}
    <label class="choice"><input type="radio" name="readers" value="everyone"${mode === 'everyone' ? ' checked' : ''}><span><strong>Everyone on this Atrium</strong><span class="meta">The people invited here. Your private memories are never shown to anyone.</span></span></label>
    ${toEveryone}
    <label class="choice"><input type="radio" name="readers" value="approved"${mode === 'approved' ? ' checked' : ''}><span><strong>Only people I approve</strong><span class="meta">Others ask first, and you choose.</span></span></label>
    ${keepList}
    <div><button type="submit">Save</button></div>
  </form>`;
  const blocks = personList(
    input.blocks.map((item) => ({
      id: item.blocked,
      at: item.createdAt,
      actions: action(form, `/account/blocks/${person(item.blocked)}/remove`, 'Unblock'),
    })),
    'You have not blocked anyone.',
    names,
    input.photos,
    Boolean(home),
  );
  const reads = readsSection({ answered: input.answered });
  const password = input.accountUrl
    ? `<p>Your password and recovery key are on your Atrium account, the same for every Atrium you are in.</p>
  <p><a href="${escapeHtml(input.accountUrl)}">Open your account</a></p>`
    : input.hasPassword
      ? `<p>Changing it signs out every other browser. Your connected assistants stay connected.</p>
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
      STYLE +
      CHOICE_STYLE +
      OVERVIEW_STYLE +
      KEY_STYLE +
      QUESTIONS_STYLE +
      SAVES_STYLE +
      LOCK_STYLE +
      ANNOUNCEMENT_STYLE +
      AUDIENCE_STYLE,
    formsStayHere: true,
    passwordForms: true,
    body: `<main class="page">
<header>
  <div class="who">${avatar(member.id, member.displayName, input.photos, 'large')}<div><h1>${escapeHtml(member.displayName)}</h1><p>${escapeHtml(home ? member.id.slice(0, member.id.lastIndexOf('@')) : member.id)}</p></div></div>
  <nav>${member.admin ? '<a href="/admin">Administration</a>' : ''}${home ? `<a href="${escapeHtml(home.groupsUrl)}">Your groups</a>` : ''}${action(form, '/account/sign-out', 'Sign out')}</nav>
</header>
${welcome ? keepAddress(input.origin ?? '', member) : statusBanner(input)}
${!welcome && input.announcement ? announcementCard(form, input.announcement, input.device ?? 'other') : ''}
${resetWarning(member, input.signIns ?? [], input.now ?? new Date())}
${input.lock && !(recoveryKey && guideShowing(start)) ? lockNotice(form, member.id, input.lock) : ''}
${overview(start)}
${assistantsSection({ form, connections: input.connections, publicUrl: input.publicUrl, keys: input.keys, admin: member.admin, saves: savesSection(summarizeSaves(input.memories, input.now ?? new Date()), input.connections.length > 0 || input.keys > 0) })}
<section aria-labelledby="add">
  <h2 id="add">Add memories</h2>
  <p>Write facts about yourself, one per line. Atrium decides which are safe to share and keeps the rest private.</p>
  <form method="post" action="/account/memories" class="stack" data-busy-text="Sorting your facts…">
    ${formToken(form)}
    <label for="statements" class="visually-hidden">Facts about you</label>
    <textarea id="statements" name="statements" maxlength="51000" required placeholder="Is training for the Chicago marathon in October"></textarea>
    <div><button type="submit" class="primary">Save</button></div>
  </form>
</section>
${questionsSection(form, input.memories, input.questions)}
<section aria-labelledby="memories" data-swap="memories">
  <h2 id="memories">Your memories</h2>
  <p>${home ? 'Shared memories are seen by the people in your groups; choose for each one who sees it. ' : 'Shared memories can be read by the people listed under <a href="#people">People</a>. '}Private memories are only for you and the assistants you connect.</p>
  <h3>Shared (${shared})</h3>
  ${memoryGroup(form, input.memories, 'shared', home?.groups)}
  <h3>Private (${input.memories.length - shared})</h3>
  ${input.lock ? unlockLine(form, member.id, input.lock, input.memories) : ''}
  ${memoryGroup(form, input.memories, 'private')}
  ${replacedGroup(form, input.replaced ?? [], input.memories)}
  <h3>Take them with you</h3>
  <p>Download your memories as a file, with where each one is placed. Another Atrium can import it, and so can any app that reads the <a href="https://sowmithreddy-th.github.io/atrium/reference/memories-file/">memories file format</a>.</p>
  <p><a href="/account/export" download>Download as a file</a> · <a href="/account/export?as=text" download>Download as text</a>, one per line, to paste into any assistant's memory</p>
  <form method="post" action="/account/import" enctype="multipart/form-data" class="stack" data-busy-text="Importing…" data-import-parts="${IMPORT_PART}" data-import-limit="${MEMORIES_FILE_LIMIT}">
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
<section aria-labelledby="people" data-swap="people">
  <h2 id="people">People</h2>
  ${
    home
      ? `<p>Everyone in your groups sees what you share, and you see what they share. On <a href="${escapeHtml(home.groupsUrl)}">a group’s page</a> you can stop sharing with that group, or leave it; under Your memories you can choose who sees each one. Nothing you saved is ever deleted when you leave a group.</p>`
      : `<h3>Who can read what you share</h3>
  ${readersForm}
  <h3>People on this Atrium</h3>
  <p class="hint">Who reads what you share, and whom your assistant can ask about.${mode === 'everyone' ? ' To stop someone without blocking them, choose “Only people I approve” above and untick them.' : ''}</p>`
  }
  ${peopleHere}
</section>
<section aria-labelledby="reads">
  <h2 id="reads">When people’s assistants ask about you</h2>
  ${reads}
</section>
<section aria-labelledby="name">
  <h2 id="name">${input.photosOn === false ? 'Your name' : 'Your name and photo'}</h2>
  <p>Everyone ${home ? 'in your groups' : 'on this Atrium'}, and their assistants, know you by this name.</p>
  <form method="post" action="/account/name" class="inline">
    ${formToken(form)}
    <input name="name" aria-label="Your name" required maxlength="100" autocomplete="name" value="${escapeHtml(member.displayName)}">
    <button type="submit">Save name</button>
  </form>
  <p class="hint">Your username, ${escapeHtml(member.id.slice(0, member.id.lastIndexOf('@')))}, stays the same: people and assistants find you by it.</p>
  ${input.photosOn === false ? '' : photoForm(form, member, input.photos)}
</section>
<section aria-labelledby="password">
  <h2 id="password">Password</h2>
  ${password}
  ${input.lock ? recoverySection(form, input.lock) : ''}
  ${signInHistory(member, input.signIns ?? [], input.names ?? {}, input.now ?? new Date())}
</section>
<section aria-labelledby="blocked" data-swap="blocked">
  <h2 id="blocked">Blocked</h2>
  <p>Blocking someone ends all access between you, both ways.</p>
  ${blocks}
  <form method="post" action="/account/blocks" class="inline">
    ${formToken(form)}
    <input name="person" aria-label="Username or address to block" placeholder="Their username" required maxlength="320" spellcheck="false" autocomplete="off" autocapitalize="none" list="block-people">
    <datalist id="block-people">${here.map((id) => `<option value="${escapeHtml(id)}">${escapeHtml(names[id] ?? id)}</option>`).join('')}</datalist>
    <button type="submit" class="danger">Block</button>
  </form>
</section>
${home ? deleteAccountSection(form, member) : ''}
<p class="hint">Member since ${day(member.createdAt)}.</p>
</main>`,
  });
}

/** Deleting the whole account, in a home: with the password, after saying what goes. */
function deleteAccountSection(form: string, member: Member): string {
  return `<section aria-labelledby="delete-account">
  <h2 id="delete-account">Delete your account</h2>
  <p>Everything of yours goes for good: every memory, your assistants’ connections and your photo. You leave every group. Your username is never given to anyone else. Download your memories first if you want to keep them.</p>
  <details class="more"><summary>Delete my account</summary>
  <form method="post" action="/account/delete" class="stack" data-password data-member="${escapeHtml(member.id)}">
    ${formToken(form)}
    <input type="hidden" name="username" autocomplete="username" value="${escapeHtml(member.id)}">
    <div>
      <label for="delete-password">Your password</label>
      <input id="delete-password" name="password" type="password" autocomplete="current-password" required data-hash="current">
    </div>
    <div><button type="submit" class="danger">Delete my account for good</button></div>
  </form>
  </details>
</section>`;
}

/** The member's own photo: shown beside their name to the people on this Atrium. */
function photoForm(
  form: string,
  member: Member,
  photos: ReadonlyMap<string, string> | undefined,
): string {
  const has = photos?.has(member.id) ?? false;
  const remove = has
    ? `<form method="post" action="/account/photo/remove" class="inline">${formToken(form)}<button type="submit">Remove photo</button></form>`
    : '';
  return `<h3>Your photo</h3>
  <div class="who">
    ${avatar(member.id, member.displayName, photos, 'large')}
    <div class="item-text">
      <form method="post" action="/account/photo" enctype="multipart/form-data" class="stack" data-photo>
        ${formToken(form)}
        <label for="photo" class="visually-hidden">Choose a photo</label>
        <input id="photo" name="photo" type="file" accept="image/*" required>
        <div><button type="submit">${has ? 'Change photo' : 'Save photo'}</button></div>
      </form>
      ${remove}
      <p class="hint">People on this Atrium see it beside your name. Your browser makes it a small square and removes what photos carry hidden inside, such as where they were taken. Use a photo of yourself; a photo that breaks the law is removed and reported.</p>
    </div>
  </div>`;
}
