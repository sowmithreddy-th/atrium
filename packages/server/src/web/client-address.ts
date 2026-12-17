import type { Context } from 'hono';

/**
 * The address a request came from, for counting wrong passwords per address (core `accounts`).
 * Cloudflare names it in `cf-connecting-ip`. Under Node it is the connection's own address, or,
 * when that connection is a proxy on the same machine or network (Caddy, a hosting service's load
 * balancer), the last address that proxy added to `x-forwarded-for`. A caller can make up either
 * header where no proxy replaces it; that only gives them a fresh count for their own guesses, and
 * every member's count across all addresses still bounds them.
 */
export function clientAddress(c: Context): string | undefined {
  const cloudflare = c.req.header('cf-connecting-ip')?.trim();
  if (cloudflare) {
    return cloudflare;
  }
  const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined;
  const socket = unwrap(env?.incoming?.socket?.remoteAddress);
  const forwarded = c.req
    .header('x-forwarded-for')
    ?.split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .at(-1);
  if (forwarded && (socket === undefined || isLocal(socket))) {
    return unwrap(forwarded);
  }
  return socket;
}

function unwrap(address: string | undefined): string | undefined {
  return address?.startsWith('::ffff:') ? address.slice(7) : address;
}

function isLocal(address: string): boolean {
  return (
    address === '::1' ||
    /^(127\.|10\.|192\.168\.|169\.254\.)/.test(address) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(address) ||
    /^f[cd][0-9a-f]{2}:/i.test(address) ||
    /^fe80:/i.test(address)
  );
}
