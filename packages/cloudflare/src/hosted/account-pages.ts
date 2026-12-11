import { HANDLE_MAX, PASSWORD_LENGTH } from '@atrium-ai/core';
import { escapeHtml, type Page, renderPage, STYLE } from '@atrium-ai/server';
import type { Membership, Profile } from './account.js';
import type { Service } from './pages.js';

/**
 * The service's own pages, at `<domain>`: one account per person for every Atrium they are in.
 * Each page's forms may lead to a family's Atrium (`<name>.<domain>`), which is another address,
 * so the pages allow form answers that go there.
 */

const TURNSTILE = 'https://challenges.cloudflare.com';

const ACCOUNT_STYLE = `
  .address { display: flex; align-items: center; gap: .4rem; }
  .address input { flex: 1; min-width: 0; }
  .address span { color: var(--muted); white-space: nowrap; }
  .groups { list-style: none; padding: 0; margin: 0; display: grid; gap: .5rem; }
  .groups a { display: block; padding: .8rem 1rem; border: 1px solid var(--line); border-radius: 10px; text-decoration: none; }
  .groups a span { display: block; color: var(--muted); font-size: 14px; }
  .recovery { font-family: ui-monospace, monospace; font-size: 18px; letter-spacing: .05em; padding: .8rem 1rem; border: 1px dashed var(--line); border-radius: 10px; user-select: all; }
  .row { display: flex; gap: .75rem; flex-wrap: wrap; align-items: center; }
`;

export interface Where {
  /** Every family's address, as a form-action allows it: `https://*.<domain>`. */
  readonly families: string;
}

function apexPage(
  service: Service,
  where: Where,
  input: { title: string; body: string; passwordForms?: boolean; robotCheck?: boolean },
): Page {
  const page = renderPage({
    title: `${input.title} · ${service.name}`,
    style: STYLE + ACCOUNT_STYLE,
    formsStayHere: true,
    passwordForms: input.passwordForms ?? false,
    body: input.body,
  });
  let csp = page.csp.replace("form-action 'self'", `form-action 'self' ${where.families}`);
  if (input.robotCheck) {
    csp = csp
      .replace(/script-src ([^;]+)/, `script-src $1 ${TURNSTILE}`)
      .concat(`; frame-src ${TURNSTILE}; connect-src ${TURNSTILE}`);
  }
  return { html: page.html, csp };
}

function error(text: string | undefined): string {
  return text ? `<p class="notice alert" role="alert">${escapeHtml(text)}</p>` : '';
}

function then(value: string | undefined): string {
  return value ? `<input type="hidden" name="then" value="${escapeHtml(value)}">` : '';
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

const USERNAME_HINT =
  'Lowercase letters, numbers, dots and underscores, up to 30. One username for every Atrium you are in; it can’t be changed later.';

/** The front page for someone signed out: what Atrium is, and making an account. */
export function landingPage(
  service: Service,
  where: Where,
  input: {
    error?: string | undefined;
    name?: string | undefined;
    username?: string | undefined;
    then?: string | undefined;
    /** Opened from an invitation: who invited them, said above the form. */
    invitedTo?: string | undefined;
  } = {},
): Page {
  const robot = service.robotCheck
    ? `<div class="cf-turnstile" data-sitekey="${escapeHtml(service.robotCheck)}"></div>
  <script src="${TURNSTILE}/turnstile/v0/api.js" async defer></script>`
    : '';
  const signIn = `/sign-in${input.then ? `?then=${encodeURIComponent(input.then)}` : ''}`;
  const intro = input.invitedTo
    ? `<header><div><h1>Join ${escapeHtml(input.invitedTo)}’s Atrium</h1>
<p>Make your account to join, or <a href="${escapeHtml(signIn)}">sign in</a> if you have one. Your one account works for every Atrium you are in.</p></div></header>`
    : `<header><div><h1>Your AI assistant, knowing your family and friends</h1>
<p>Ask ChatGPT, Claude, Gemini, Muse or Perplexity for a gift for a friend, a dinner everyone at the table will eat, or a group trip, and it can check what each person has shared: their sizes, their dislikes, what they already own, what they’ve been through. No group texts, no spoiled surprises, no remembering it all yourself.</p></div></header>`;
  return apexPage(service, where, {
    title: input.invitedTo
      ? `Join ${input.invitedTo}`
      : 'Your AI assistant, knowing your family and friends',
    passwordForms: true,
    robotCheck: service.robotCheck !== undefined,
    body: `<main class="page narrow">
${intro}
${error(input.error)}
<section aria-labelledby="start">
  <h2 id="start">Create your account</h2>
  <form method="post" action="/sign-up" class="stack" data-password data-username="username" data-server="${escapeHtml(service.domain)}">
    ${then(input.then)}
    <div>
      <label for="name">Your name</label>
      <input id="name" name="name" required maxlength="100" value="${escapeHtml(input.name ?? '')}" placeholder="Priya Sharma" autocomplete="name">
      <p class="hint">The name the people in your groups know you by.</p>
    </div>
    <div>
      <label for="username">Username</label>
      <input id="username" name="username" required maxlength="${HANDLE_MAX}" value="${escapeHtml(input.username ?? '')}" placeholder="priya" autocomplete="username" autocapitalize="none" spellcheck="false" pattern="[A-Za-z0-9]+([._][A-Za-z0-9]+)*">
      <p class="hint">${USERNAME_HINT}</p>
    </div>
    ${newPasswordFields()}
    ${robot}
    <div><button type="submit" class="primary">Create account</button></div>
    ${legal(service)}
  </form>
  <p>Have an account? <a href="${escapeHtml(signIn)}">Sign in</a></p>
</section>
${
  input.invitedTo
    ? ''
    : `<section aria-labelledby="how">
  <h2 id="how">How it works</h2>
  <ol>
    <li>Create your account: one username for every group you are in.</li>
    <li>Start an Atrium for your group and invite your family or friends with a link, or open the link someone sent you.</li>
    <li>Each person connects the AI assistant they already use.</li>
  </ol>
</section>
<section aria-labelledby="what">
  <h2 id="what">What you get</h2>
  <ul>
    <li><strong>Nothing to set up.</strong> ${escapeHtml(service.name)} runs it and pays for the model that checks what is safe to share. It is free for now, for up to ${service.monthlyFacts.toLocaleString('en-US')} facts a month per group.</li>
    <li><strong>Private stays private.</strong> A model sorts each fact as it is saved: everyday things are shared with your group, private ones like health and money stay with you. Those are locked with your own password, so nobody else in your group can read them, not even its administrator, and they are stored so that ${escapeHtml(service.name)} can’t open them either. You can see where each fact went and move it.</li>
    <li><strong>Yours to take.</strong> Each person can download their memories any time, and you can delete your whole Atrium from its administration page. Atrium is open source, so you can also run it yourself.</li>
  </ul>
</section>`
}
</main>`,
  });
}

export function signInPage(
  service: Service,
  where: Where,
  input: {
    error?: string | undefined;
    username?: string | undefined;
    then?: string | undefined;
  } = {},
): Page {
  const signUp = `/${input.then ? `?then=${encodeURIComponent(input.then)}` : ''}`;
  return apexPage(service, where, {
    title: 'Sign in',
    passwordForms: true,
    body: `<main class="page narrow"><section>
<h1>Sign in to ${escapeHtml(service.name)}</h1>
${error(input.error)}
<form method="post" action="/sign-in" class="stack" data-password data-username="username" data-server="${escapeHtml(service.domain)}">
  ${then(input.then)}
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
<p>New here? <a href="${escapeHtml(signUp)}">Create an account</a></p>
</section></main>`,
  });
}

/** The recovery key, shown once, right after it is made. */
export function recoveryKeyPage(
  service: Service,
  where: Where,
  input: { recoveryKey: string; next: string },
): Page {
  return apexPage(service, where, {
    title: 'Your recovery key',
    body: `<main class="page narrow"><section>
<h1>Save your recovery key</h1>
<p>If you forget your password, this key is the only way back into your account and your private memories. ${escapeHtml(service.name)} can’t reset it for you, because nobody but you can open them.</p>
<p class="recovery">${escapeHtml(input.recoveryKey)}</p>
<p class="hint">Save it in your password manager, or write it down and keep it somewhere safe. It is shown only now; you can make a new one from your account page.</p>
<p><a href="${escapeHtml(input.next)}"><strong>I saved it. Continue</strong></a></p>
</section></main>`,
  });
}

/** Home for a signed-in person: their Atriums, and starting another. */
export function homePage(
  service: Service,
  where: Where,
  input: {
    profile: Profile;
    groups: readonly Membership[];
    origin: (name: string) => string;
    error?: string | undefined;
    groupName?: string | undefined;
    hasRecoveryKey: boolean;
  },
): Page {
  const robot = service.robotCheck
    ? `<div class="cf-turnstile" data-sitekey="${escapeHtml(service.robotCheck)}"></div>
  <script src="${TURNSTILE}/turnstile/v0/api.js" async defer></script>`
    : '';
  const list =
    input.groups.length === 0
      ? '<p>You are not in an Atrium yet. Start one for your group below, or open the invitation link someone sent you.</p>'
      : `<ul class="groups">${input.groups
          .map(
            (group) =>
              `<li><a href="/continue?group=${encodeURIComponent(group.name)}&amp;next=%2Faccount">${escapeHtml(group.name)}<span>${escapeHtml(`${group.name}.${service.domain}`)}</span></a></li>`,
          )
          .join('')}</ul>`;
  return apexPage(service, where, {
    title: 'Your Atriums',
    robotCheck: service.robotCheck !== undefined,
    body: `<main class="page narrow">
<header><div><h1>Hello, ${escapeHtml(input.profile.name)}</h1>
<p>You are <strong>${escapeHtml(input.profile.username)}</strong> in every Atrium you are in.</p></div>
<div class="row"><a href="/account">Your account</a>
<form method="post" action="/sign-out"><button type="submit" data-plain>Sign out</button></form></div></header>
${input.hasRecoveryKey ? '' : '<p class="notice alert">You have no recovery key yet. Without it, a forgotten password locks you out for good. <a href="/account#recovery">Make one now</a>.</p>'}
${error(input.error)}
<section aria-labelledby="groups">
  <h2 id="groups">Your Atriums</h2>
  ${list}
</section>
<section aria-labelledby="new">
  <h2 id="new">Start an Atrium for a group</h2>
  <form method="post" action="/start" class="stack">
    <div>
      <label for="group">The group’s name</label>
      <div class="address"><input id="group" name="name" required minlength="3" maxlength="30" value="${escapeHtml(input.groupName ?? '')}" placeholder="smith-family" autocapitalize="none" spellcheck="false" autocomplete="off"><span>.${escapeHtml(service.domain)}</span></div>
      <p class="hint">3 to 30 letters, numbers and dashes. It is the Atrium’s address and can’t be changed later. You will be its administrator, and invite the others.</p>
    </div>
    ${robot}
    <div><button type="submit" class="primary">Start the Atrium</button></div>
  </form>
</section>
</main>`,
  });
}

/** Joining an Atrium with the account the person is signed in to. */
export function joinPage(
  service: Service,
  where: Where,
  input: {
    profile: Profile;
    group: string;
    invite: string;
    error?: string | undefined;
  },
): Page {
  return apexPage(service, where, {
    title: `Join ${input.group}`,
    body: `<main class="page narrow"><section>
<h1>Join ${escapeHtml(input.group)}’s Atrium</h1>
<p>You will join as <strong>${escapeHtml(input.profile.name)}</strong>, with your username <strong>${escapeHtml(input.profile.username)}</strong>. Everyone on this Atrium, and their assistants, know you by them.</p>
${error(input.error)}
<form method="post" action="/join" class="stack">
  <input type="hidden" name="group" value="${escapeHtml(input.group)}">
  <input type="hidden" name="invite" value="${escapeHtml(input.invite)}">
  <div><button type="submit" class="primary">Join</button></div>
</form>
<form method="post" action="/sign-out" class="row">${then(`/join?group=${input.group}&invite=${input.invite}`)}<span class="hint">Not you?</span><button type="submit" data-plain>Use another account</button></form>
</section></main>`,
  });
}

/** Signing out, asked first when the request did not come from one of the service's pages. */
export function signOutPage(service: Service, where: Where, input: { profile: Profile }): Page {
  return apexPage(service, where, {
    title: 'Sign out',
    body: `<main class="page narrow"><section>
<h1>Sign out of ${escapeHtml(service.name)}?</h1>
<p>You are signed in as <strong>${escapeHtml(input.profile.username)}</strong>. Signing out here signs this browser out of every Atrium you opened with it.</p>
<form method="post" action="/sign-out" class="row"><button type="submit" class="primary">Sign out</button><a href="/">Stay signed in</a></form>
</section></main>`,
  });
}

/** A page with one message and a way on. */
export function messagePage(
  service: Service,
  where: Where,
  input: { title: string; text: string; link?: { href: string; label: string } | undefined },
): Page {
  return apexPage(service, where, {
    title: input.title,
    body: `<main class="page narrow"><section>
<h1>${escapeHtml(input.title)}</h1>
<p>${escapeHtml(input.text)}</p>
${input.link ? `<p><a href="${escapeHtml(input.link.href)}">${escapeHtml(input.link.label)}</a></p>` : ''}
</section></main>`,
  });
}

/** The account page: name, password, recovery key, and deleting the account. */
export function accountPage(
  service: Service,
  where: Where,
  input: {
    profile: Profile;
    groups: readonly Membership[];
    hasRecoveryKey: boolean;
    error?: string | undefined;
    done?: string | undefined;
  },
): Page {
  const address = escapeHtml(`${input.profile.username}@${service.domain}`);
  return apexPage(service, where, {
    title: 'Your account',
    passwordForms: true,
    body: `<main class="page narrow">
<header><div><h1>Your account</h1>
<p><strong>${escapeHtml(input.profile.name)}</strong>, username <strong>${escapeHtml(input.profile.username)}</strong></p></div>
<div class="row"><a href="/">Your Atriums</a></div></header>
${input.done ? `<p class="notice" role="status">${escapeHtml(input.done)}</p>` : ''}
${error(input.error)}
<section aria-labelledby="password">
  <h2 id="password">Password</h2>
  <p>One password for every Atrium you are in. Changing it signs out every other browser.</p>
  <form method="post" action="/account/password" class="stack" data-password data-member="${address}">
    <input type="hidden" name="username" autocomplete="username" value="${escapeHtml(input.profile.username)}">
    <div>
      <label for="current">Current password</label>
      <input id="current" name="current" type="password" autocomplete="current-password" required data-hash="current">
    </div>
    ${newPasswordFields()}
    <div><button type="submit">Change password</button></div>
  </form>
</section>
<section aria-labelledby="recovery">
  <h2 id="recovery">Recovery key</h2>
  <p>${
    input.hasRecoveryKey
      ? 'You have a recovery key. Making a new one replaces it.'
      : 'You have none yet. Without it, a forgotten password locks you out of your account and your private memories for good.'
  }</p>
  <form method="post" action="/account/recovery-key"><button type="submit"${input.hasRecoveryKey ? '' : ' class="primary"'}>${input.hasRecoveryKey ? 'Make a new recovery key' : 'Make a recovery key'}</button></form>
</section>
<section aria-labelledby="delete">
  <h2 id="delete">Delete your account</h2>
  ${
    input.groups.length > 0
      ? `<p>You are in ${input.groups.length === 1 ? 'an Atrium' : `${input.groups.length} Atriums`}. Ask ${input.groups.length === 1 ? 'its administrator' : 'their administrators'} to remove you, or delete the ones you run from their administration page, then you can delete your account here.</p>`
      : `<form method="post" action="/account/delete" class="stack" data-password data-member="${address}">
    <input type="hidden" name="username" autocomplete="username" value="${escapeHtml(input.profile.username)}">
    <div>
      <label for="delete-password">Your password</label>
      <input id="delete-password" name="password" type="password" autocomplete="current-password" required data-hash="current">
      <p class="hint">Your username is never given to anyone else.</p>
    </div>
    <div><button type="submit" class="danger">Delete my account</button></div>
  </form>`
  }
</section>
</main>`,
  });
}

/** A forgotten password: the username, the recovery key and a new password. */
export function forgotPage(
  service: Service,
  where: Where,
  input: { error?: string | undefined; username?: string | undefined } = {},
): Page {
  return apexPage(service, where, {
    title: 'Forgot your password',
    passwordForms: true,
    body: `<main class="page narrow"><section>
<h1>Forgot your password</h1>
<p>Your recovery key opens your account for a new password. Without it nobody can open your account, not even ${escapeHtml(service.name)}: that is what keeps your private memories yours.</p>
${error(input.error)}
<form method="post" action="/forgot" class="stack" data-password data-username="username" data-server="${escapeHtml(service.domain)}">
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
</section></main>`,
  });
}
