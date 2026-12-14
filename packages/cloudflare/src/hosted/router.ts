import { handleProblem, routeOf } from '@atrium-memory/core';
import { forgotPage, frontPage, respond, type Service, signInPage, signUpPage } from './pages.js';

/**
 * The service's one address, `<domain>`. Every person has their own home (a Durable Object, see
 * home.ts), and every secret a home gives out names it at the end (`<secret>~<username>`, core's
 * `routedSecret`): the session cookie, an assistant's tokens, its sign-in code, a key. So each
 * request goes to the home its secret names; one naming no home goes to the front home, which
 * holds nobody and answers what needs no person (the assistants' discovery documents, their
 * registration, and "sign in first").
 */

/** Something a request can be handed to: a home's Durable Object. */
export interface Place {
  fetch(request: Request): Promise<Response>;
}

export interface RouterDeps {
  readonly service: Service;
  home(username: string): Place;
  /** The home that holds nobody. */
  readonly front: Place;
  /** Counts one more new account for this internet address today; false past the day's limit. */
  allow(address: string): Promise<boolean>;
  /** Cloudflare Turnstile's answer for the form, true when the service runs no check. */
  human(token: string, address: string): Promise<boolean>;
  /** The group an invitation link leads to, while it works: what it is called, and who is in it. */
  invitation?(group: string, secret: string): Promise<Invited | undefined>;
}

/** An invitation, as the pages that sign someone up or in for it name it. */
export interface Invited {
  readonly title: string;
  readonly people: readonly string[];
}

/** A return path that opens an invitation: its group and secret. */
const JOIN =
  /^\/g\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\/join\?invite=(atg_[A-Za-z0-9_-]{20,100})$/;

const COOKIES = ['__Host-atrium-session', 'atrium-session'];

/** The home a secret names, when it names a real username. */
function homeOf(secret: string | undefined | null): string | undefined {
  if (!secret) return undefined;
  const route = routeOf(secret);
  return route && !handleProblem(route) ? route : undefined;
}

export async function route(request: Request, deps: RouterDeps): Promise<Response> {
  const { service } = deps;
  const url = new URL(request.url);
  const path = url.pathname;
  const address = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const query = (name: string) => url.searchParams.get(name) ?? undefined;
  const next = () => cleanNext(query('next'));
  /** The group the person was invited to, when they came from its link; never an error. */
  const invited = async (): Promise<Invited | undefined> => {
    const found = JOIN.exec(next() ?? '');
    if (!found?.[1] || !found[2] || !deps.invitation) return undefined;
    return deps.invitation(found[1], found[2]).catch(() => undefined);
  };

  if (path === '/healthz') {
    return Response.json({ status: 'ok' });
  }

  // The service's own pages.
  if (request.method === 'GET') {
    switch (path) {
      case '/':
        if (homeOf(sessionCookie(request))) {
          return redirect('/account');
        }
        return respond(frontPage(service, { deleted: query('done') === 'deleted' }));
      case '/sign-up':
        return respond(
          signUpPage(service, {
            error: query('error'),
            name: query('name'),
            username: query('username'),
            next: next(),
            invited: await invited(),
          }),
        );
      case '/sign-in':
        return respond(
          signInPage(service, {
            error: query('error'),
            username: query('username'),
            next: next(),
            invited: await invited(),
          }),
        );
      case '/forgot':
        return respond(forgotPage(service, { error: query('error'), username: query('username') }));
    }
  }

  // Signing up, in, or back in after a forgotten password: the home of the username typed.
  if (
    request.method === 'POST' &&
    (path === '/account/create' || path === '/account/sign-in' || path === '/account/forgot')
  ) {
    if (!fromThisSite(request, url)) {
      return new Response('This form can only be sent from its own page.\n', { status: 403 });
    }
    const form = await fields(request.clone());
    const username = (form.username ?? '').trim().toLowerCase();
    const again = (page: string, error: string, extra: Record<string, string> = {}) =>
      redirect(
        `${page}?${new URLSearchParams({ error, ...(username ? { username } : {}), ...extra })}`,
      );
    if (path === '/account/sign-in') {
      const back = cleanNext(form.next);
      return handleProblem(username)
        ? again('/sign-in', 'wrong', back ? { next: back } : {})
        : deps.home(username).fetch(request);
    }
    if ((form.password ?? '') !== (form.confirm ?? '')) {
      return path === '/account/create'
        ? again('/sign-up', 'mismatch', signUpFields(form))
        : again('/forgot', 'mismatch');
    }
    if (path === '/account/forgot') {
      return handleProblem(username)
        ? again('/forgot', 'wrong')
        : deps.home(username).fetch(request);
    }
    const name = (form.name ?? '').trim();
    if (!name || name.length > 100) {
      return again('/sign-up', 'name', signUpFields(form));
    }
    if (handleProblem(username)) {
      return again('/sign-up', 'username', signUpFields(form));
    }
    if (!(await deps.human(form['cf-turnstile-response'] ?? '', address))) {
      return again('/sign-up', 'robot', signUpFields(form));
    }
    if (!(await deps.allow(address))) {
      return again('/sign-up', 'limit', signUpFields(form));
    }
    return deps.home(username).fetch(request);
  }

  // Discovery and registration are the same for everyone.
  if (path.startsWith('/.well-known/') || path === '/oauth/register') {
    return deps.front.fetch(request);
  }

  // An assistant trading its sign-in code or refresh token: the home that gave it.
  if (request.method === 'POST' && path.startsWith('/oauth/')) {
    const form = await fields(request.clone());
    const home = homeOf(form.code) ?? homeOf(form.refresh_token) ?? homeOf(form.token);
    if (home) {
      return deps.home(home).fetch(request);
    }
  }

  // Everything else: the home its key or its browser's session names, or the front home.
  const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  const home = homeOf(bearer) ?? homeOf(sessionCookie(request));
  return home ? deps.home(home).fetch(request) : deps.front.fetch(request);
}

/** What the sign-up page keeps when it is shown again. */
function signUpFields(form: Record<string, string>): Record<string, string> {
  const name = (form.name ?? '').trim().slice(0, 100);
  const back = cleanNext(form.next);
  return { ...(name ? { name } : {}), ...(back ? { next: back } : {}) };
}

/** A return path a page may carry: a path on this site, not too long. The home checks it again. */
function cleanNext(value: string | undefined): string | undefined {
  return value?.startsWith('/') && !value.startsWith('//') && value.length <= 4_100
    ? value
    : undefined;
}

function sessionCookie(request: Request): string | undefined {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key && COOKIES.includes(key)) {
      const value = rest.join('=');
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return undefined;
}

function redirect(location: string): Response {
  return new Response(null, { status: 303, headers: { location, 'cache-control': 'no-store' } });
}

async function fields(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get('content-type') ?? '';
  if (
    !type.includes('application/x-www-form-urlencoded') &&
    !type.includes('multipart/form-data')
  ) {
    return {};
  }
  try {
    const data = await request.formData();
    const out: Record<string, string> = {};
    for (const [key, value] of data) {
      if (typeof value === 'string') out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * True when the form was sent from this site. Browsers say so in Sec-Fetch-Site; the pages send
 * no referrer, so a browser's Origin on its own form reads "null". Without that header (an old
 * browser), Origin must be this site when it names one.
 */
export function fromThisSite(request: Request, url: URL): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) {
    return site === 'same-origin';
  }
  const origin = request.headers.get('origin');
  return !origin || origin === 'null' || origin === url.origin;
}
