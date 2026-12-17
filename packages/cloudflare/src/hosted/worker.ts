import { FRONT, groupDoor, openHome } from './objects.js';
import { route } from './router.js';
import { count, type HostedEnv, serviceOf } from './settings.js';

/**
 * Clonaar Memory run for families and friends, at one address: each person's account and memories in
 * their own home, groups as lists of people, and every request sent to the home its secret names
 * (router.ts).
 */
export { Clients, Group, PersonHome, SignupLimit } from './objects.js';

/** New accounts one internet address may make a day. */
// Not exported: the main module may export only handlers and classes (workerd refuses the rest).
const DEFAULT_SIGNUPS_PER_DAY = 3;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const service = serviceOf(env);
    const host = url.hostname.toLowerCase();
    if (host === `www.${service.domain}`) {
      url.hostname = service.domain;
      return Response.redirect(url.toString(), 301);
    }
    if (host !== service.domain) {
      return new Response('Not found\n', { status: 404 });
    }
    // Off the developer's own computer, sign-ups need the robot check and the address secret: without
    // them nobody is let in, rather than everyone (docs/hosting.md, Before launching).
    const local = isLocal(service.domain);
    return route(request, {
      service,
      home: (username) => ({ fetch: (forwarded) => openHome(env, username, forwarded) }),
      front: { fetch: (forwarded) => openHome(env, FRONT, forwarded) },
      async allow(address) {
        const secret = env.HOSTED_ADDRESS_SECRET || (local ? 'local' : undefined);
        if (!secret) {
          console.error('Sign-up refused: set the HOSTED_ADDRESS_SECRET secret (docs/hosting.md).');
          return false;
        }
        const limits = env.SIGNUPS.get(
          env.SIGNUPS.idFromName(`account:${await keyedHash(secret, address)}`),
        );
        const perDay = count(env.HOSTED_SIGNUPS_PER_DAY, DEFAULT_SIGNUPS_PER_DAY);
        return limits.take(perDay, new Date().toISOString().slice(0, 10));
      },
      async invitation(group, secret) {
        const found = await groupDoor(env, group).invitation(secret, '');
        return found && !found.member ? { title: found.title, people: found.people } : undefined;
      },
      human(token, address) {
        if (service.robotCheck && env.TURNSTILE_SECRET) {
          return passedRobotCheck(env.TURNSTILE_SECRET, token, address);
        }
        if (!local) {
          console.error('Sign-up refused: set up Turnstile for the domain (docs/hosting.md).');
        }
        return Promise.resolve(local);
      },
    });
  },
} satisfies ExportedHandler<HostedEnv>;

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

/**
 * The address, keyed with the service's own secret: the limit's Durable Object never holds the
 * address, and its name cannot be turned back into one by hashing every address there is, as a
 * plain hash of the few billion IPv4 addresses can.
 */
async function keyedHash(secret: string, text: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The developer's own computer, where `pnpm hosted:dev` runs without these secrets. */
function isLocal(domain: string): boolean {
  return domain === 'localhost' || domain === '127.0.0.1' || domain.endsWith('.localhost');
}
