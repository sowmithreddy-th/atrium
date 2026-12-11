import { front } from './front.js';
import { checkFamilyName } from './names.js';
import { type HostedEnv, serviceOf } from './settings.js';

/**
 * Atrium run for families, on one domain: the front page at `<domain>` starts a family's Atrium,
 * and `<name>.<domain>` is that family's whole server, in its own Durable Object.
 */
export { FamilyAtrium, SignupLimit } from './family.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const domain = serviceOf(env).domain;
    const host = url.hostname.toLowerCase();
    if (host === domain) {
      return front(request, env);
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
