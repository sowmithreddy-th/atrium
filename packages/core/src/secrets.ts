import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** 256 random bits, URL-safe. */
export function secret(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * A secret that names where it belongs, `<secret>~<route>`, so a service that keeps each person's
 * data in its own place can send it there without looking anything up (a Slack token carries its
 * workspace the same way). Without a route it is a plain secret.
 */
export function routedSecret(route: string | undefined): string {
  return route ? `${secret()}~${route}` : secret();
}

/** The route a secret names (see `routedSecret`), if it names one. */
export function routeOf(value: string): string | undefined {
  const at = value.lastIndexOf('~');
  return at > 0 && at < value.length - 1 ? value.slice(at + 1) : undefined;
}

/** How a secret is stored: its SHA-256, never the secret itself. */
export function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Compares two strings in time that does not depend on where they differ. */
export function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
