import { type ClonaarMemory, type Member, type OpenKey, SESSION_TTL } from '@clonaar/core';
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { Page } from '../html.js';
import { readForm } from '../problems.js';

/** What the signed-in pages know about the request. */
/** `key` is the member's own key, when this browser holds a copy (see core's `vault.ts`). */
export type WebEnv = { Variables: { member: Member; session: string; key: OpenKey | undefined } };

/** Pages a sign-in may return to. Anything else returns to the member's own page. */
const RETURN_PATHS = new Set(['/account', '/admin']);

/** A message a page was about to show, such as `model-saved`; each page shows only its own. */
const NOTICE_WORD = /^[a-z][a-z-]{0,39}$/;

/**
 * Where a sign-in returns to: one of the pages above, keeping a `done` message it was sent with,
 * so "Saved." still shows after the sign-in it led to.
 */
export function returnPath(value: unknown): string {
  if (typeof value !== 'string') return '/account';
  const [path = '', query] = value.split('?', 2);
  // An assistant's sign-in, where the account service signed the browser in (see oauth/routes.ts).
  if (path === '/oauth/consent') {
    const request = query === undefined ? null : new URLSearchParams(query).get('request');
    return request && /^[A-Za-z0-9_-]{20,100}$/.test(request)
      ? `/oauth/consent?request=${request}`
      : '/account';
  }
  // An assistant's sign-in that starts only once the person is known (a home; see home.ts).
  if (path === '/oauth/authorize' && query !== undefined && query.length <= 4_000) {
    return `/oauth/authorize?${new URLSearchParams(query).toString()}`;
  }
  // A home's groups (see groups/routes.ts): the list, one group, and an invitation into one.
  if (path === '/groups') return path;
  const group = /^\/g\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\/join)?$/.exec(path);
  if (group) {
    if (!group[2]) return path;
    const invite = query === undefined ? null : new URLSearchParams(query).get('invite');
    return invite && /^atg_[A-Za-z0-9_-]{20,100}$/.test(invite)
      ? `${path}?invite=${invite}`
      : `/g/${group[1]}`;
  }
  if (!RETURN_PATHS.has(path)) return '/account';
  const done = query === undefined ? undefined : new URLSearchParams(query).get('done');
  return done && NOTICE_WORD.test(done) ? `${path}?done=${done}` : path;
}

/**
 * The browser side of web sessions, shared by every page a member signs in to. The browser holds
 * only a session cookie (HttpOnly, SameSite=Strict, and Secure with the `__Host-` prefix on
 * HTTPS). Every form carries a token derived from the session, and forms another site started are
 * refused. Pages carry no scripts.
 */
export function createWebSessions(options: {
  clonaar: ClonaarMemory;
  publicUrl?: string | undefined;
  /** Where signing in happens, when not on this server's own page (a home's service). */
  signInUrl?: ((next: string) => string) | undefined;
}) {
  const { clonaar, publicUrl, signInUrl } = options;

  /**
   * HTTPS if this request came that way, or came to the public address, which is HTTPS behind a
   * proxy that ends TLS. A browser on `http://localhost` keeps its plain cookie, so saving a public
   * address does not sign it out.
   */
  const isSecure = (c: Context) => {
    const url = new URL(c.req.url);
    if (url.protocol === 'https:') {
      return true;
    }
    if (!publicUrl) {
      return false;
    }
    const target = new URL(publicUrl);
    return target.protocol === 'https:' && url.host === target.host;
  };
  const cookieName = (c: Context) => (isSecure(c) ? '__Host-clonaar-session' : 'clonaar-session');
  // A browser signed in while Clonaar Memory was called Atrium holds the cookie under this name.
  const oldCookieName = (c: Context) => (isSecure(c) ? '__Host-atrium-session' : 'atrium-session');

  async function current(c: Context): Promise<{ token: string; member: Member } | null> {
    const token = getCookie(c, cookieName(c)) ?? getCookie(c, oldCookieName(c));
    const id = token ? await clonaar.sessions.authenticate(token) : undefined;
    if (!token || !id) {
      return null;
    }
    try {
      return { token, member: await clonaar.getMember(id) };
    } catch {
      return null;
    }
  }

  function keep(c: Context, token: string) {
    setCookie(c, cookieName(c), token, {
      path: '/',
      httpOnly: true,
      secure: isSecure(c),
      sameSite: 'Strict',
      maxAge: SESSION_TTL.idle / 1000,
    });
  }

  function clear(c: Context) {
    deleteCookie(c, cookieName(c), { path: '/', secure: isSecure(c) });
    deleteCookie(c, oldCookieName(c), { path: '/', secure: isSecure(c) });
  }

  /** Signs a member in on this browser, ending nothing else. */
  async function start(c: Context, member: Member['id'], key?: OpenKey) {
    const session = await clonaar.sessions.startFor(member, key);
    keep(c, session.token);
  }

  /**
   * Requires a signed-in member; otherwise sends them to sign in and back: to `back`, or with
   * `'here'`, to the page they asked for (a GET; a form goes back to its page without its query).
   */
  const signedIn = (back: '/account' | '/admin' | 'here' = '/account') =>
    createMiddleware<WebEnv>(async (c, next) => {
      const session = await current(c);
      if (!session) {
        clear(c);
        const done = c.req.query('done');
        const url = new URL(c.req.url);
        const to =
          back === 'here'
            ? returnPath(c.req.method === 'GET' ? `${url.pathname}${url.search}` : url.pathname)
            : returnPath(done ? `${back}?done=${done}` : back);
        if (signInUrl) {
          return c.redirect(signInUrl(to), 303);
        }
        return c.redirect(
          to === '/account'
            ? '/account/sign-in'
            : `/account/sign-in?next=${encodeURIComponent(to)}`,
          303,
        );
      }
      c.set('member', session.member);
      c.set('session', session.token);
      c.set('key', await clonaar.vaults.withToken(session.token));
      await next();
    });

  return {
    current,
    keep,
    clear,
    start,
    signedIn,
    isSecure,
    formToken: (session: string) => clonaar.sessions.formToken(session),
    checkFormToken: (session: string, given: string) =>
      clonaar.sessions.checkFormToken(session, given),
  };
}

export type WebSessions = ReturnType<typeof createWebSessions>;

/** Pages are never stored by the browser or a proxy. */
export const noStore: MiddlewareHandler = async (c, next) => {
  await next();
  // A member's photo is asked for by its version, and keeps the caching it was given.
  if (!(c.res.headers.get('content-type') ?? '').startsWith('image/')) {
    c.res.headers.set('Cache-Control', 'no-store');
  }
};

/**
 * Refuses a form posted from another site before anything else runs. Browsers that do not send
 * Sec-Fetch-Site are still held by the SameSite cookie and the form token.
 */
export const sameSiteForms: MiddlewareHandler = async (c, next) => {
  const site = c.req.header('sec-fetch-site');
  if (c.req.method === 'POST' && site && site !== 'same-origin') {
    return c.text('Forms may only be sent from this site.', 403);
  }
  await next();
};

export function page(c: Context, content: Page, status: 200 | 400 | 401 | 403 | 404 | 429 = 200) {
  c.header('Content-Security-Policy', content.csp);
  return c.html(content.html, status);
}

/** A form's text fields; files and repeated names are ignored. */
export async function formFields(c: Context): Promise<Record<string, string>> {
  const raw = await readForm(c);
  const fields: Record<string, string> = {};
  for (const [name, value] of Object.entries(raw)) {
    if (typeof value === 'string') {
      fields[name] = value;
    }
  }
  return fields;
}

/** The address people use to reach this server: the public URL, or the one this request used. */
export function siteOrigin(c: Context, publicUrl: string | undefined): string {
  return publicUrl ?? new URL(c.req.url).origin;
}
