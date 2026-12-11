import { escapeHtml, type Page, renderPage, STYLE } from '@atrium-ai/server';

/** What the service's own pages say about it. */
export interface Service {
  /** Shown to families, such as "Atrium Cloud". */
  readonly name: string;
  /** The domain every family's Atrium is under. */
  readonly domain: string;
  /** Cloudflare Turnstile's site key; without it the page has no robot check (local testing). */
  readonly robotCheck?: string | undefined;
  readonly privacyUrl?: string | undefined;
  readonly termsUrl?: string | undefined;
  /** Facts a family may save each month (the fair-use limit). */
  readonly monthlyFacts: number;
}

const TURNSTILE = 'https://challenges.cloudflare.com';

const HOSTED_STYLE = `
  .address { display: flex; align-items: center; gap: .4rem; }
  .address input { flex: 1; min-width: 0; }
  .address span { color: var(--muted); white-space: nowrap; }
`;

/** The page with Turnstile's script and frame let in, when the page shows the robot check. */
function withRobotCheck(content: Page, on: boolean): Page {
  if (!on) {
    return content;
  }
  const csp = content.csp
    .replace(/script-src ([^;]+)/, `script-src $1 ${TURNSTILE}`)
    .concat(`; frame-src ${TURNSTILE}; connect-src ${TURNSTILE}`);
  return { html: content.html, csp };
}

function legal(service: Service): string {
  const links = [
    service.termsUrl ? `<a href="${escapeHtml(service.termsUrl)}">Terms</a>` : '',
    service.privacyUrl ? `<a href="${escapeHtml(service.privacyUrl)}">Privacy Policy</a>` : '',
  ].filter(Boolean);
  return links.length > 0
    ? `<p class="hint">By creating an Atrium you agree to the ${links.join(' and ')}.</p>`
    : '';
}

/** The service's front page: what it is, and the one form that starts a family's Atrium. */
export function signupPage(
  service: Service,
  input: {
    error?: string | undefined;
    name?: string | undefined;
    /**
     * Where the form may lead: a new Atrium is at another address (`<name>.<domain>`), and a
     * browser follows the form's redirect there only if the page allows it.
     */
    families?: string | undefined;
  } = {},
): Page {
  const robot = service.robotCheck
    ? `<div class="cf-turnstile" data-sitekey="${escapeHtml(service.robotCheck)}"></div>
  <script src="${TURNSTILE}/turnstile/v0/api.js" async defer></script>`
    : '';
  const error = input.error
    ? `<p class="notice alert" role="alert">${escapeHtml(input.error)}</p>`
    : '';
  const page = renderPage({
    title: `Your AI assistant, knowing your family and friends · ${service.name}`,
    style: STYLE + HOSTED_STYLE,
    formsStayHere: true,
    passwordForms: false,
    body: `<main class="page narrow">
<header><div><h1>Your AI assistant, knowing your family and friends</h1>
<p>Ask ChatGPT, Claude, Gemini or Perplexity for a gift for a friend, a dinner everyone at the table will eat, or a group trip, and it can check what each person has shared: their sizes, their dislikes, what they already own, what they’ve been through. No group texts, no spoiled surprises, no remembering it all yourself.</p></div></header>
${error}
<section aria-labelledby="start">
  <h2 id="start" class="visually-hidden">Choose a name</h2>
  <form method="post" action="/signup" class="stack">
    <div>
      <label for="name">Your Atrium’s name</label>
      <div class="address"><input id="name" name="name" required minlength="3" maxlength="30" value="${escapeHtml(input.name ?? '')}" placeholder="smith-family" autocapitalize="none" spellcheck="false" autocomplete="off" autofocus><span>.${escapeHtml(service.domain)}</span></div>
      <p class="hint">3 to 30 letters, numbers and dashes. Everyone’s username will end with it, like priya@smith-family.${escapeHtml(service.domain)}, so it can’t be changed later.</p>
    </div>
    ${robot}
    <div><button type="submit" class="primary">Create your Atrium</button></div>
    ${legal(service)}
  </form>
</section>
<section aria-labelledby="how">
  <h2 id="how">How it works</h2>
  <ol>
    <li>Pick a name for your group’s Atrium.</li>
    <li>Invite your family or friends with a link.</li>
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
</section>
</main>`,
  });
  const toFamilies = input.families
    ? {
        html: page.html,
        csp: page.csp.replace("form-action 'self'", `form-action 'self' ${input.families}`),
      }
    : page;
  return withRobotCheck(toFamilies, service.robotCheck !== undefined);
}

/** A name nobody has started an Atrium under. */
export function noAtriumPage(service: Service, origin: string): Page {
  return renderPage({
    title: `No Atrium here · ${service.name}`,
    style: STYLE,
    body: `<main class="page narrow"><header><div><h1>No Atrium here</h1>
<p>Nobody has started an Atrium at this address. Check the link you were given, or <a href="${escapeHtml(origin)}/">start your own</a>.</p></div></header></main>`,
  });
}

/** A name whose Atrium was deleted; it is never given to anyone else. */
export function deletedAtriumPage(service: Service): Page {
  return renderPage({
    title: `Atrium deleted · ${service.name}`,
    style: STYLE,
    body: `<main class="page narrow"><header><div><h1>This Atrium was deleted</h1>
<p>Its administrator deleted it, with everyone’s accounts and memories. The name is not given to anyone else.</p></div></header></main>`,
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
