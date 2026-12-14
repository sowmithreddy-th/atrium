import type { AccountEvent, Member } from '@atrium-memory/core';
import { escapeHtml } from '../html.js';
import { date } from '../web/ui.js';

/**
 * A member's sign-in history: each link made for them, by whom, and each time a password was set
 * with one. An administrator can use a reset link themselves to sign in as someone; this is what
 * makes that visible to the person, since nothing lets an administrator remove these lines.
 */

/** How recent a reset has to be for the warning at the top of the page. */
const RECENT_MS = 14 * 24 * 60 * 60 * 1000;
/** The invitation's link may be used up to this long after joining; that use is not a reset. */
const JOINING_MS = 7 * 24 * 60 * 60 * 1000;

/** Password changes made with a reset link: every use of a link except the one that let them join. */
function resets(member: Member, events: readonly AccountEvent[]): AccountEvent[] {
  const uses = events.filter((event) => event.kind === 'password-set-with-link');
  const first = uses.at(-1);
  const joined =
    first && first.at.getTime() - member.createdAt.getTime() <= JOINING_MS ? first : undefined;
  return uses.filter((event) => event !== joined);
}

function who(
  by: AccountEvent['by'],
  member: Member,
  names: Readonly<Record<string, string>>,
): string {
  if (by === undefined) {
    return 'Someone with access to the server itself';
  }
  if (by === member.id) {
    return 'You';
  }
  return names[by] ? escapeHtml(names[by]) : 'An administrator who has since left';
}

/** Resets in the last two weeks, newest first. */
function recentResets(member: Member, events: readonly AccountEvent[], now: Date): AccountEvent[] {
  return resets(member, events).filter((event) => now.getTime() - event.at.getTime() <= RECENT_MS);
}

/** The warning at the top of the page while a recent reset may not have been theirs. */
export function resetWarning(member: Member, events: readonly AccountEvent[], now: Date): string {
  const recent = recentResets(member, events, now);
  const latest = recent[0];
  if (!latest) {
    return '';
  }
  const text =
    recent.length === 1
      ? `Your password was changed with a reset link on ${date(latest.at)}. If that was not you, someone else signed in as you.`
      : `Your password was changed with a reset link ${recent.length} times in the last two weeks. If you used fewer, someone else signed in as you.`;
  return `<p class="notice alert" role="alert">${text} <a href="#sign-ins">See your sign-in history</a></p>`;
}

/**
 * The history under Password, folded away like a security log: open by itself only while a recent
 * reset may not have been theirs, which is when the warning at the top links here.
 */
export function signInHistory(
  member: Member,
  events: readonly AccountEvent[],
  names: Readonly<Record<string, string>>,
  now: Date,
): string {
  if (events.length === 0) {
    return '';
  }
  const items = events.map((event) =>
    event.kind === 'link-made'
      ? `<li>${date(event.at)}: ${who(event.by, member, names)} made a link for you to choose a password.</li>`
      : `<li>${date(event.at)}: Your password was set with that link. Any other browser signed in as you was signed out.</li>`,
  );
  const open = recentResets(member, events, now).length > 0 ? ' open' : '';
  return `<details class="more" id="sign-ins"${open}><summary>Sign-in history</summary>
  <p class="hint">Every link made for you to choose a password, and every time one was used. Nobody, not even an administrator, can remove these lines. If a link was used that you did not use, someone else signed in as you: tell someone you trust.</p>
  <ul class="history">${items.join('')}</ul>
  </details>`;
}
