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
    return route(request, {
      service,
      home: (username) => ({ fetch: (forwarded) => openHome(env, username, forwarded) }),
      front: { fetch: (forwarded) => openHome(env, FRONT, forwarded) },
      async allow(address) {
        const limits = env.SIGNUPS.get(env.SIGNUPS.idFromName(`account:${await hashOf(address)}`));
        const perDay = count(env.HOSTED_SIGNUPS_PER_DAY, DEFAULT_SIGNUPS_PER_DAY);
        return limits.take(perDay, new Date().toISOString().slice(0, 10));
      },
      async invitation(group, secret) {
        const found = await groupDoor(env, group).invitation(secret, '');
        return found && !found.member ? { title: found.title, people: found.people } : undefined;
      },
      human: (token, address) =>
        service.robotCheck && env.TURNSTILE_SECRET
          ? passedRobotCheck(env.TURNSTILE_SECRET, token, address)
          : Promise.resolve(true),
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

/** The address's hash: the limit's Durable Object never holds the address itself. */
async function hashOf(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
