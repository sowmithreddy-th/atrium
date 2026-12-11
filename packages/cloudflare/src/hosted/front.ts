import { checkFamilyName } from './names.js';
import { respond, signupPage } from './pages.js';
import { count, type HostedEnv, serviceOf } from './settings.js';

export const DEFAULT_SIGNUPS_PER_DAY = 3;

/** The front page: `GET /` shows the form, `POST /signup` starts an Atrium. */
export async function front(request: Request, env: HostedEnv): Promise<Response> {
  const url = new URL(request.url);
  const service = serviceOf(env);
  if (url.pathname === '/healthz') {
    return Response.json({ status: 'ok' });
  }
  if (url.pathname === '/' && request.method === 'GET') {
    return respond(signupPage(service, { families: familiesOf(url, service.domain) }));
  }
  if (url.pathname !== '/signup' || request.method !== 'POST') {
    return new Response('Not found\n', { status: 404 });
  }
  // A form from another site cannot start an Atrium in a visitor's name.
  if (!fromThisPage(request, url)) {
    return new Response('This form can only be sent from its own page.\n', { status: 403 });
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return respond(
      signupPage(service, {
        error: 'That form could not be read. Try again.',
        families: familiesOf(url, service.domain),
      }),
      400,
    );
  }
  const typed = String(form.get('name') ?? '');
  const again = (error: string, status = 400) =>
    respond(
      signupPage(service, {
        error,
        name: typed.slice(0, 30),
        families: familiesOf(url, service.domain),
      }),
      status,
    );

  const checked = checkFamilyName(typed);
  if ('problem' in checked) {
    return again(checked.problem);
  }
  const address = request.headers.get('cf-connecting-ip') ?? 'unknown';
  if (service.robotCheck && env.TURNSTILE_SECRET) {
    const human = await passedRobotCheck(
      env.TURNSTILE_SECRET,
      String(form.get('cf-turnstile-response') ?? ''),
      address,
    );
    if (!human) {
      return again('The check that you are a person did not pass. Try again.');
    }
  }
  const limits = env.SIGNUPS.get(env.SIGNUPS.idFromName(await hashOf(address)));
  const perDay = count(env.HOSTED_SIGNUPS_PER_DAY, DEFAULT_SIGNUPS_PER_DAY);
  if (!(await limits.take(perDay, new Date().toISOString().slice(0, 10)))) {
    return again(
      'Too many Atriums were started from your internet connection today. Try again tomorrow.',
      429,
    );
  }
  const claimed = await env.FAMILIES.get(env.FAMILIES.idFromName(checked.name)).claim(checked.name);
  if (claimed === 'taken') {
    return again(`${checked.name}.${service.domain} is taken. Choose another name.`);
  }
  const family = `${url.protocol}//${checked.name}.${service.domain}${url.port ? `:${url.port}` : ''}`;
  return Response.redirect(`${family}/setup?code=${encodeURIComponent(claimed.code)}`, 303);
}

/** Asks Cloudflare Turnstile whether the form came from a person. */
async function passedRobotCheck(secret: string, token: string, address: string): Promise<boolean> {
  if (!token) {
    return false;
  }
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token, remoteip: address }),
    });
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch {
    return false;
  }
}

async function hashOf(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * True when the form was sent from this site. Browsers say so in Sec-Fetch-Site, as the rest of
 * Atrium checks; the page sends no referrer, so a browser's Origin on its own form reads "null".
 * Without that header (an old browser), Origin must be this site when it names one.
 */
export function fromThisPage(request: Request, url: URL): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) {
    return site === 'same-origin';
  }
  const origin = request.headers.get('origin');
  return !origin || origin === 'null' || origin === url.origin;
}

/** Every family's address, as a page's form-action allows it: `https://*.<domain>`. */
export function familiesOf(url: URL, domain: string): string {
  return `${url.protocol}//*.${domain}${url.port ? `:${url.port}` : ''}`;
}
