import type { Memory } from '@atrium-ai/core';
import { escapeHtml, type Page, renderPage } from '../html.js';
import { action, confirmed, copyButton, formToken, STYLE } from '../web/ui.js';

/**
 * The member's own lock on their private memories, as their page shows it: making the recovery
 * key, opening the lock when this browser cannot, and starting again when nothing can.
 */

/** Where the member's lock stands, as the page needs it. */
export interface LockState {
  /** `none` until they have a password; `locked` after a reset without the recovery key. */
  readonly status: 'none' | 'open' | 'locked';
  /** Whether this browser holds a copy of their key. */
  readonly opened: boolean;
  readonly hasRecoveryKey: boolean;
}

function passwordField(member: string, id: string): string {
  return `<div>
    <label for="${id}">Your password</label>
    <input id="${id}" name="password" type="password" autocomplete="current-password" required data-hash="current">
    <input type="hidden" name="username" autocomplete="username" value="${escapeHtml(member)}">
  </div>`;
}

/** What goes at the top of the page about the lock, if anything needs doing. */
export function lockNotice(
  form: string,
  member: string,
  lock: LockState,
  memories: readonly Memory[],
): string {
  if (lock.status === 'locked' && !lock.opened) {
    return `<section class="lock-alert" aria-labelledby="locked">
  <h2 id="locked">Your private memories are locked</h2>
  <p>Your password was reset, so it no longer opens them. Enter your recovery key to open them again. Nobody else can open them, not even whoever runs Atrium. Your shared memories are not affected.</p>
  <form method="post" action="/account/unlock" class="stack" data-password data-member="${escapeHtml(member)}">
    ${formToken(form)}
    <div>
      <label for="unlock-recovery">Recovery key</label>
      <input id="unlock-recovery" name="recovery" required autocomplete="off" spellcheck="false" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX">
    </div>
    ${passwordField(member, 'unlock-password')}
    <div><button type="submit" class="primary">Open my private memories</button></div>
  </form>
  <details class="more"><summary>Lost your recovery key?</summary>
  <p>Then nobody can open them. You can start again: your locked private memories are deleted for good, your assistants are disconnected so you connect them again, and you get a new recovery key. Shared memories stay.</p>
  <form method="post" action="/account/start-again" class="stack" data-password data-member="${escapeHtml(member)}">
    ${formToken(form)}
    ${passwordField(member, 'again-password')}
    <div><button type="submit" class="danger">Delete my locked private memories and start again</button></div>
  </form>
  </details>
</section>`;
  }
  if (lock.status === 'open' && !lock.opened && memories.some((memory) => memory.locked)) {
    return `<section class="lock-note" aria-labelledby="locked">
  <h2 id="locked">Open your private memories</h2>
  <p>This browser cannot open your private memories. Enter your password to open them here.</p>
  <form method="post" action="/account/unlock" class="stack" data-password data-member="${escapeHtml(member)}">
    ${formToken(form)}
    ${passwordField(member, 'unlock-password')}
    <div><button type="submit" class="primary">Open them</button></div>
  </form>
</section>`;
  }
  if (lock.status === 'open' && lock.opened && !lock.hasRecoveryKey) {
    return `<section class="lock-alert" aria-labelledby="recovery">
  <h2 id="recovery">One more step: make your recovery key</h2>
  <p>Your private memories are locked with your password, so nobody else can read them, not even whoever runs Atrium. If you ever forget your password, your recovery key is the only way to open them again. Make it now and keep it somewhere safe.</p>
  ${action(form, '/account/recovery-key', 'Make my recovery key')}
</section>`;
  }
  return '';
}

/** Under Password: the recovery key, once there is a lock. */
export function recoverySection(form: string, lock: LockState): string {
  if (lock.status !== 'open' || !lock.opened || !lock.hasRecoveryKey) {
    return '';
  }
  return `<h3 id="recovery-key">Recovery key</h3>
  <p>You have a recovery key. It opens your private memories if you forget your password. Lost it? Make a new one, and the old one stops working.</p>
  ${confirmed(form, '/account/recovery-key', 'Make a new recovery key', 'Make a new one; the old one stops working')}`;
}

/** The recovery key, shown once. */
export function recoveryKeyPage(recoveryKey: string): Page {
  return renderPage({
    title: 'Your recovery key',
    style: `${STYLE}
  .recovery { font: 600 22px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: .04em; word-spacing: .3em; padding: 16px; border: 1px solid var(--line); border-radius: 10px; text-align: center; overflow-wrap: anywhere; }`,
    body: `<main class="page narrow"><section>
<h1>Your recovery key</h1>
<p class="warning">This is the only time it is shown. Write it on paper, or save it in your password manager.</p>
<p id="recovery-key" class="recovery">${escapeHtml(recoveryKey)}</p>
${copyButton('recovery-key', 'Copy')}
<p>If you forget your password, ask whoever runs Atrium for a new sign-in link, and type this key on the page that link opens. It is the only way to open your private memories again: nobody else can, not even whoever runs Atrium.</p>
<p>Keep it to yourself. With your password reset, anyone who has it could read your private memories.</p>
<form method="get" action="/account" class="spaced"><button type="submit" class="primary">I have saved it</button></form>
</section></main>`,
  });
}

/** Marks the sections that ask the member to do something about their lock. */
export const LOCK_STYLE = `
  section.lock-alert { border-color: var(--danger); border-left-width: 3px; }
  section.lock-note { border-color: var(--accent); border-left-width: 3px; }
  .lock-text { color: var(--muted); font-style: italic; }`;

/** A private memory this browser cannot open. */
export const LOCKED_TEXT = 'A private memory, locked with your own key';
