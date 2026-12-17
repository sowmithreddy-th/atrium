import { HANDLE_MAX, PASSWORD_LENGTH } from '@clonaar/core';
import { escapeHtml, type Page, renderPage, STYLE } from '@clonaar/server';
import type { Invited } from './router.js';

/** What the service's own pages say about it. */
export interface Service {
  /** Shown to people, such as "Clonaar Memory". */
  readonly name: string;
  /** The service's one address; the part after the @ in everyone's address. */
  readonly domain: string;
  /** Cloudflare Turnstile's site key; without it the page has no robot check (local testing). */
  readonly robotCheck?: string | undefined;
  readonly privacyUrl?: string | undefined;
  readonly termsUrl?: string | undefined;
  /** Facts each person may save a month (the fair-use limit). */
  readonly monthlyFacts: number;
  /** Questions a person's home answers with the model each month (meter.ts). */
  readonly monthlyQuestions?: number;
}

/**
 * The service's own pages: the front page, making an account, signing in, and a forgotten
 * password. Each form goes to `/account/…`, which the service hands to that person's own home;
 * a problem comes back here as a word in the address (see the server's home.ts `HomeLinks`), and
 * only these pages' own sentences are ever shown for it.
 */

const TURNSTILE = 'https://challenges.cloudflare.com';

const PAGE_STYLE = `
  .row { display: flex; gap: .75rem; flex-wrap: wrap; align-items: center; }
`;

function servicePage(input: {
  service: Service;
  title: string;
  body: string;
  passwordForms?: boolean;
  robotCheck?: boolean;
}): Page {
  const page = renderPage({
    title: `${input.title} · ${input.service.name}`,
    style: STYLE + PAGE_STYLE,
    formsStayHere: true,
    passwordForms: input.passwordForms ?? false,
    body: input.body,
  });
  if (!input.robotCheck) {
    return page;
  }
  return {
    html: page.html,
    csp: page.csp
      .replace(/script-src ([^;]+)/, `script-src $1 ${TURNSTILE}`)
      .concat(`; frame-src ${TURNSTILE}; connect-src ${TURNSTILE}`),
  };
}

export const SIGN_IN_PROBLEMS: Record<string, string> = {
  wrong: 'That username and password do not match.',
  locked: 'Too many wrong passwords. Wait a few minutes, then try again.',
};

export const SIGN_UP_PROBLEMS: Record<string, string> = {
  taken: 'That username is taken. Choose another.',
  username:
    'Use lowercase letters, numbers, dots and underscores for your username, starting and ending with a letter or number.',
  name: 'Give your name, up to 100 characters.',
  invalid: 'Check your name and username, then try again.',
  password: `Use at least ${PASSWORD_LENGTH.min} characters for your password, and not your username.`,
  mismatch: 'The two passwords are not the same.',
  robot: 'The check that you are a person did not pass. Try again.',
  limit: 'Too many accounts were made from your internet connection today. Try again tomorrow.',
};

export const FORGOT_PROBLEMS: Record<string, string> = {
  wrong: 'That recovery key does not match this username.',
  locked: 'Too many tries. Wait a few minutes, then try again.',
  password: SIGN_UP_PROBLEMS.password ?? '',
  mismatch: SIGN_UP_PROBLEMS.mismatch ?? '',
};

function problem(words: Record<string, string>, word: string | undefined): string {
  const text = word && Object.hasOwn(words, word) ? words[word] : undefined;
  return text ? `<p class="notice alert" role="alert">${escapeHtml(text)}</p>` : '';
}

/** A return path carried through a form; the home checks it again before using it. */
function nextField(next: string | undefined): string {
  return next ? `<input type="hidden" name="next" value="${escapeHtml(next)}">` : '';
}

function withNext(path: string, next: string | undefined): string {
  return next ? `${path}?${new URLSearchParams({ next })}` : path;
}

/** Whether `next` leads to an invitation, so the page can say why they are here. */
function invited(next: string | undefined): boolean {
  return next !== undefined && /^\/g\/[a-z0-9-]+\/join\?/.test(next);
}

/** Who is in a group, in a few words: "Asha, Ravi and 3 others". */
export function whoIsIn(people: readonly string[]): string {
  const named = people.slice(0, 3);
  const others = people.length - named.length;
  if (others > 0) {
    return `${named.join(', ')} and ${others === 1 ? '1 other' : `${others} others`}`;
  }
  return named.length > 1
    ? `${named.slice(0, -1).join(', ')} and ${named.at(-1)}`
    : (named[0] ?? '');
}

/** The heading and line of a page someone reached from an invitation. */
function invitedHeading(
  invite: Invited | undefined,
  next: string | undefined,
  then: string,
  plain: string,
): string {
  if (invite) {
    const who = whoIsIn(invite.people);
    return `<h1>Join ${escapeHtml(invite.title)}</h1>
<p>${who ? `${escapeHtml(who)} ${invite.people.length === 1 ? 'is' : 'are'} in it. ` : ''}${then}</p>`;
  }
  return `<h1>${invited(next) ? 'You were invited to a group' : plain}</h1>${invited(next) ? `<p>${then}</p>` : ''}`;
}

function legal(service: Service): string {
  const links = [
    service.termsUrl ? `<a href="${escapeHtml(service.termsUrl)}">Terms</a>` : '',
    service.privacyUrl ? `<a href="${escapeHtml(service.privacyUrl)}">Privacy Policy</a>` : '',
  ].filter(Boolean);
  return links.length > 0
    ? `<p class="hint">By creating an account you agree to the ${links.join(' and ')}.</p>`
    : '';
}

function newPasswordFields(): string {
  return `<div>
    <label for="new-password">Password</label>
    <input id="new-password" name="password" type="password" autocomplete="new-password" minlength="${PASSWORD_LENGTH.min}" maxlength="${PASSWORD_LENGTH.max}" required data-hash="new">
    <p class="hint">At least ${PASSWORD_LENGTH.min} characters. A few words with spaces between them is easiest to remember, such as “tomatoes grow in june”.</p>
  </div>
  <div>
    <label for="confirm-password">Type it again</label>
    <input id="confirm-password" name="confirm" type="password" autocomplete="new-password" minlength="${PASSWORD_LENGTH.min}" maxlength="${PASSWORD_LENGTH.max}" required data-hash="new">
  </div>`;
}

/** The front page, for someone signed out: what Clonaar Memory is, and a way in. */
export function frontPage(service: Service, input: { deleted?: boolean } = {}): Page {
  return servicePage({
    service,
    title: 'Your AI assistant, knowing your family and friends',
    body: `<main class="page narrow">
<header><div><h1>Your AI assistant, knowing your family and friends</h1>
<p>Ask ChatGPT, Claude, Gemini, Muse or Perplexity for a gift for a friend, a dinner everyone at the table will eat, or a group trip, and it can check what each person has shared: their sizes, their dislikes, what they already own, what they’ve been through. No group texts, no spoiled surprises, no remembering it all yourself.</p></div></header>
${input.deleted ? '<p class="notice" role="status">Your account is deleted, with everything in it.</p>' : ''}
<section>
  <div class="row"><a class="button primary" href="/sign-up">Create your account</a><a href="/sign-in">Sign in</a></div>
</section>
<section aria-labelledby="how">
  <h2 id="how">How it works</h2>
  <ol>
    <li>Make your account. Your memories are yours, kept in one place, whatever groups you are in.</li>
    <li>Start a group for your family or friends and invite them with a link, or open the link someone sent you. Be in as many groups as you like.</li>
    <li>Connect the AI assistant you already use, once, with one address.</li>
  </ol>
</section>
<section aria-labelledby="what">
  <h2 id="what">What you get</h2>
  <ul>
    <li><strong>Nothing to set up.</strong> ${escapeHtml(service.name)} runs it and pays for the model that checks what is safe to share. It is free for now, for up to ${service.monthlyFacts.toLocaleString('en-US')} facts a month per person.</li>
    <li><strong>Private stays private.</strong> A model sorts each fact as it is saved: everyday things are shared with your groups, private ones like health and money stay with you, locked with your own password so that nobody else, not even ${escapeHtml(service.name)}, can open them.</li>
    <li><strong>You choose who sees what.</strong> Each shared memory can be for all your groups or only some. Stop sharing with a group, or leave it, and nothing of yours is deleted.</li>
    <li><strong>Yours to take.</strong> Download your memories any time, or delete your account. Clonaar Memory is open source, so you can also run it yourself.</li>
  </ul>
</section>
</main>`,
  });
}

export function signUpPage(
  service: Service,
  input: {
    error?: string | undefined;
    name?: string | undefined;
    username?: string | undefined;
    next?: string | undefined;
    invited?: Invited | undefined;
  } = {},
): Page {
  const robot = service.robotCheck
    ? `<div class="cf-turnstile" data-sitekey="${escapeHtml(service.robotCheck)}"></div>
  <script src="${TURNSTILE}/turnstile/v0/api.js" async defer></script>`
    : '';
  return servicePage({
    service,
    title: 'Create your account',
    passwordForms: true,
    robotCheck: service.robotCheck !== undefined,
    body: `<main class="page narrow"><section>
${invitedHeading(input.invited, input.next, 'Make your account, then you can join. It takes a minute.', 'Create your account')}
${problem(SIGN_UP_PROBLEMS, input.error)}
<form method="post" action="/account/create" class="stack" data-password data-username="username" data-server="${escapeHtml(service.domain)}">
  ${nextField(input.next)}
  <div>
    <label for="name">Your name</label>
    <input id="name" name="name" required maxlength="100" value="${escapeHtml(input.name ?? '')}" placeholder="Priya Sharma" autocomplete="name">
    <p class="hint">The name the people in your groups know you by.</p>
  </div>
  <div>
    <label for="username">Username</label>
    <input id="username" name="username" required maxlength="${HANDLE_MAX}" value="${escapeHtml(input.username ?? '')}" placeholder="priya.sharma" autocomplete="username" autocapitalize="none" spellcheck="false" pattern="[A-Za-z0-9]+([._][A-Za-z0-9]+)*" data-suggest-from="name">
    <p class="hint">How you sign in, and how people’s assistants find you. Lowercase letters, numbers, dots and underscores, up to ${HANDLE_MAX}. It can’t be changed later.</p>
  </div>
  ${newPasswordFields()}
  ${robot}
  <div><button type="submit" class="primary">Create account</button></div>
  ${legal(service)}
</form>
<p>Have an account? <a href="${escapeHtml(withNext('/sign-in', input.next))}">Sign in</a></p>
</section></main>`,
  });
}

export function signInPage(
  service: Service,
  input: {
    error?: string | undefined;
    username?: string | undefined;
    next?: string | undefined;
    invited?: Invited | undefined;
  } = {},
): Page {
  return servicePage({
    service,
    title: 'Sign in',
    passwordForms: true,
    body: `<main class="page narrow"><section>
${invitedHeading(input.invited, input.next, 'Sign in, then you can join.', `Sign in to ${escapeHtml(service.name)}`)}
${problem(SIGN_IN_PROBLEMS, input.error)}
<form method="post" action="/account/sign-in" class="stack" data-password data-username="username" data-server="${escapeHtml(service.domain)}">
  ${nextField(input.next)}
  <div>
    <label for="username">Username</label>
    <input id="username" name="username" required maxlength="${HANDLE_MAX}" value="${escapeHtml(input.username ?? '')}" autocomplete="username" autocapitalize="none" spellcheck="false"${input.username ? '' : ' autofocus'}>
  </div>
  <div>
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required data-hash="current"${input.username ? ' autofocus' : ''}>
  </div>
  <div><button type="submit" class="primary">Sign in</button></div>
</form>
<p><a href="/forgot">Forgot your password?</a></p>
<p>New here? <a href="${escapeHtml(withNext('/sign-up', input.next))}">Create an account</a></p>
</section></main>`,
  });
}

/** A forgotten password: the username, the recovery key and a new password. */
export function forgotPage(
  service: Service,
  input: { error?: string | undefined; username?: string | undefined } = {},
): Page {
  return servicePage({
    service,
    title: 'Forgot your password',
    passwordForms: true,
    body: `<main class="page narrow"><section>
<h1>Forgot your password</h1>
<p>Your recovery key opens your account for a new password. Without it nobody can open your account, not even ${escapeHtml(service.name)}: that is what keeps your private memories yours.</p>
${problem(FORGOT_PROBLEMS, input.error)}
<form method="post" action="/account/forgot" class="stack" data-password data-username="username" data-server="${escapeHtml(service.domain)}">
  <div>
    <label for="username">Username</label>
    <input id="username" name="username" required maxlength="${HANDLE_MAX}" value="${escapeHtml(input.username ?? '')}" autocomplete="username" autocapitalize="none" spellcheck="false">
  </div>
  <div>
    <label for="recovery">Recovery key</label>
    <input id="recovery" name="recovery" required autocomplete="off" spellcheck="false" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX">
  </div>
  ${newPasswordFields()}
  <div><button type="submit" class="primary">Set the new password</button></div>
</form>
<p><a href="/sign-in">Back to sign in</a></p>
</section></main>`,
  });
}

/** An account that was deleted: its pages answer nothing more. */
export function deletedPage(service: Service): Page {
  return servicePage({
    service,
    title: 'Account deleted',
    body: `<main class="page narrow"><section>
<h1>This account was deleted</h1>
<p>Everything in it is gone. The username is never given to anyone else.</p>
<p><a href="/">${escapeHtml(service.name)}</a></p>
</section></main>`,
  });
}

export function respond(content: Page, status = 200, headers: Record<string, string> = {}) {
  return new Response(content.html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': content.csp,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      ...headers,
    },
  });
}
