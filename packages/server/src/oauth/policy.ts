/**
 * Which assistants may connect, decided by this server and never by the assistant's own claims.
 *
 * Two kinds of client reach the sign-in page:
 * - Clients with a metadata document (ChatGPT, Claude): the `client_id` is an HTTPS URL on an
 *   allowed host, and the document there lists the client's redirect URIs.
 * - Clients that register themselves (RFC 7591, used by Gemini and Perplexity): every redirect URI
 *   must be HTTPS on an allowed domain, so a code can only ever be delivered to that company.
 *
 * In both cases the name the member sees comes from these lists.
 */

/** Hosts whose client metadata documents are accepted, and the name shown for each. */
export const DEFAULT_CLIENT_HOSTS = 'chatgpt.com=ChatGPT,claude.ai=Claude,claude.com=Claude';

/** Domains a registered client's redirect URIs may use, and the name shown for each. */
export const DEFAULT_REDIRECT_DOMAINS = [
  'chatgpt.com=ChatGPT',
  'claude.ai=Claude',
  'claude.com=Claude',
  'oauth-redirect.googleusercontent.com=Gemini',
  'oauth-redirect-sandbox.googleusercontent.com=Gemini',
  'oauth-redirect-test.googleusercontent.com=Gemini',
  'perplexity.ai=Perplexity',
  'meta.ai=Muse',
].join(',');

/** Parses `host=Name,host=Name`. Throws on a malformed entry, so a typo stops the server. */
export function parseNamedHosts(value: string): ReadonlyMap<string, string> {
  const hosts = new Map<string, string>();
  for (const entry of value.split(',')) {
    if (!entry.trim()) {
      continue;
    }
    const [host = '', name = ''] = entry.split('=').map((part) => part.trim());
    if (!/^[a-z0-9.-]+$/i.test(host) || !name) {
      throw new Error(`"${entry.trim()}" is not in the form host=Name`);
    }
    hosts.set(host.toLowerCase(), name);
  }
  return hosts;
}

export interface ClientPolicy {
  readonly clientHosts: ReadonlyMap<string, string>;
  readonly redirectDomains: ReadonlyMap<string, string>;
}

/** The allowed name for a metadata-document client id, or a reason it is refused. */
export function checkClientIdUrl(
  policy: ClientPolicy,
  clientId: string,
): { ok: true; name: string } | { ok: false; reason: string } {
  let url: URL;
  try {
    url = new URL(clientId);
  } catch {
    return { ok: false, reason: 'The client id is not a URL.' };
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) {
    return { ok: false, reason: 'The client id must be a plain HTTPS URL.' };
  }
  if (url.pathname === '/') {
    return { ok: false, reason: 'The client id must have a path.' };
  }
  const name = policy.clientHosts.get(url.hostname.toLowerCase());
  return name
    ? { ok: true, name }
    : { ok: false, reason: `${url.hostname} is not an assistant this server accepts.` };
}

/** The assistant a registered client's redirect URI belongs to, or undefined if not allowed. */
export function assistantForRedirect(policy: ClientPolicy, uri: string): string | undefined {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    return undefined;
  }
  const host = url.hostname.toLowerCase();
  // Google's redirect hosts share a domain with people's own files: only the paths Google uses.
  if (host.endsWith('.googleusercontent.com') && !/^\/[ra]\//.test(url.pathname)) {
    return undefined;
  }
  for (const [domain, name] of policy.redirectDomains) {
    if (host === domain || host.endsWith(`.${domain}`)) {
      return name;
    }
  }
  return undefined;
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isLoopback(uri: string): boolean {
  try {
    const url = new URL(uri);
    return url.protocol === 'http:' && LOOPBACK.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * True if `uri` is one of the client's redirect URIs: an exact match, or for a loopback URI the
 * same address with any port, since a desktop app picks its port when it runs (RFC 8252 §7.3).
 */
export function redirectAllowed(registered: readonly string[], uri: string): boolean {
  if (registered.includes(uri)) {
    return true;
  }
  if (!isLoopback(uri)) {
    return false;
  }
  const asked = new URL(uri);
  return registered.some((entry) => {
    if (!isLoopback(entry)) {
      return false;
    }
    const known = new URL(entry);
    return (
      known.hostname === asked.hostname &&
      known.pathname === asked.pathname &&
      known.search === asked.search
    );
  });
}
