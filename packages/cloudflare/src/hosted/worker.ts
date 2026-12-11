import { type AccountDoor, apex, type FamilyDoor } from './apex.js';
import { checkFamilyName } from './names.js';
import { count, type HostedEnv, serviceOf } from './settings.js';

/**
 * Atrium run for families and friends, on one domain: `<domain>` is the service's own site, where
 * each person has one account for every Atrium they are in, and `<name>.<domain>` is one group's
 * whole Atrium, in its own Durable Object.
 */
export { FamilyAtrium, HostedAccount, SignupLimit } from './family.js';

/** New accounts, and new Atriums, one internet address may make a day. */
// Not exported: the main module may export only handlers and classes (workerd refuses the rest).
const DEFAULT_SIGNUPS_PER_DAY = 3;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const service = serviceOf(env);
    const domain = service.domain;
    const host = url.hostname.toLowerCase();
    if (host === domain) {
      return apex(request, {
        service,
        account: (username) =>
          env.ACCOUNTS.get(env.ACCOUNTS.idFromName(username)) as unknown as AccountDoor,
        family: (name): FamilyDoor => {
          const stub = env.FAMILIES.get(env.FAMILIES.idFromName(name));
          return {
            claim: async (claimed) => (await stub.claim(claimed)) !== 'taken',
            setUp: (claimed, input) => stub.setUp(claimed, input),
            handOff: (handle, password, via) => stub.handOff(handle, password, via),
            signOutVia: (via) => stub.signOutVia([...via]),
            invitation: (token) => stub.invitation(token),
            acceptInvite: (token, input) => stub.acceptInvite(token, input),
          };
        },
        async allow(kind, address) {
          const limits = env.SIGNUPS.get(
            env.SIGNUPS.idFromName(`${kind}:${await hashOf(address)}`),
          );
          const perDay = count(env.HOSTED_SIGNUPS_PER_DAY, DEFAULT_SIGNUPS_PER_DAY);
          return limits.take(perDay, new Date().toISOString().slice(0, 10));
        },
        human: (token, address) =>
          service.robotCheck && env.TURNSTILE_SECRET
            ? passedRobotCheck(env.TURNSTILE_SECRET, token, address)
            : Promise.resolve(true),
      });
    }
    if (host === `www.${domain}`) {
      url.hostname = domain;
      return Response.redirect(url.toString(), 301);
    }
    if (host.endsWith(`.${domain}`)) {
      const checked = checkFamilyName(host.slice(0, -domain.length - 1));
      if ('name' in checked) {
        return env.FAMILIES.get(env.FAMILIES.idFromName(checked.name)).fetch(request);
      }
    }
    return new Response('Not found\n', { status: 404 });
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
