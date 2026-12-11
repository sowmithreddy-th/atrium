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
