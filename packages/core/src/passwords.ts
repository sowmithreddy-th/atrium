import { type ScryptOptions, scrypt, timingSafeEqual } from 'node:crypto';
import { ClonaarMemoryError } from './errors.js';

/**
 * Passwords. The slow, guess-resistant step is PBKDF2-SHA256 with 600,000 rounds, the count OWASP
 * recommends, salted with the member's address. It runs in the member's browser where it can, as
 * Bitwarden's does, so a server on a small free plan never spends its processor time on it; when a
 * browser cannot (a page opened over plain http from another computer has no Web Crypto), the
 * server runs the same step and gets the same result.
 *
 * What the browser sends is a "password key": `pk1:<derived bytes>:<member address>`. The server
 * keeps only a salted SHA-256 of it, `pk1$<salt>$<hash>`, which is enough: someone who copies the
 * database must still run the 600,000 rounds for every password they guess.
 *
 * Passwords saved before this, as `scrypt$15$8$3$<salt>$<hash>`, still verify when the password
 * itself is sent, and are replaced by the new form then.
 */

export const PASSWORD_LENGTH = { min: 12, max: 200 } as const;

/** PBKDF2-SHA256 rounds for a password key; part of the `pk1` form, so it never changes. */
export const PASSWORD_KEY_ROUNDS = 600_000;

/** The words a page and the server use for a password that will not do. */
export const PASSWORD_PROBLEMS = {
  short: `Use at least ${PASSWORD_LENGTH.min} characters. A few words together is easiest to remember.`,
  long: `Use at most ${PASSWORD_LENGTH.max} characters.`,
  username: 'Your password cannot be your username.',
  edges: 'Your password cannot start or end with a space.',
  mismatch: 'The two passwords are not the same.',
} as const;

const KEY = /^pk1:([A-Za-z0-9_-]{43}):(.+)$/;
const text = new TextEncoder();

function base64url(bytes: ArrayBuffer | Uint8Array): string {
  return Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString(
    'base64url',
  );
}

/** True when `value` is a password key rather than a password. */
export function isPasswordKey(value: string): boolean {
  return KEY.test(value);
}

/** The member a password key was made for, or undefined if `value` is not one. */
export function passwordKeyMember(value: string): string | undefined {
  return KEY.exec(value)?.[2];
}

/** The salt of a member's password key. The page's script builds the same string. */
export function passwordKeySalt(member: string): string {
  // 'atrium' is from Clonaar Memory's old name. Changing it would lock out everything made with it.
  return `atrium-password:${member}`;
}

/** Runs the slow step on the server, exactly as the page's script does in a browser. */
export async function derivePasswordKey(password: string, member: string): Promise<string> {
  const material = await crypto.subtle.importKey(
    'raw',
    text.encode(password.normalize('NFC')),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: text.encode(passwordKeySalt(member)),
      iterations: PASSWORD_KEY_ROUNDS,
    },
    material,
    256,
  );
  return `pk1:${base64url(bits)}:${member}`;
}

/**
 * A password key for `member` from what a form sent: a key made for that member, or a password,
 * which is derived here. Undefined for a key made for someone else, and for nothing at all (a page's
 * script sends an empty field as it is).
 *
 * Some servers cannot derive one: Cloudflare Workers refuse PBKDF2 above 100,000 rounds. There a
 * password the page did not prepare (its script did not run) is `forbidden` with a sentence that
 * says why, never a server error.
 */
export async function passwordKeyFor(input: string, member: string): Promise<string | undefined> {
  if (isPasswordKey(input)) {
    return passwordKeyMember(input) === member ? input : undefined;
  }
  if (!input) {
    return undefined;
  }
  try {
    return await derivePasswordKey(input, member);
  } catch {
    throw new ClonaarMemoryError('forbidden', PASSWORD_NEEDS_PAGE);
  }
}

/** Why a password could not be checked where only the page's script can prepare it. */
export const PASSWORD_NEEDS_PAGE =
  'This browser did not prepare your password. Turn on JavaScript, or use an up-to-date browser, and try again.';

async function sha256(salt: Uint8Array, key: string): Promise<Uint8Array> {
  const keyBytes = text.encode(key);
  const joined = new Uint8Array(salt.length + keyBytes.length);
  joined.set(salt);
  joined.set(keyBytes, salt.length);
  return new Uint8Array(await crypto.subtle.digest('SHA-256', joined));
}

/** The stored form of a password key. */
export async function hashPasswordKey(key: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return ['pk1', base64url(salt), base64url(await sha256(salt, key))].join('$');
}

/** True when the stored hash is in the form saved before password keys. */
export function isOlderPasswordHash(stored: string): boolean {
  return stored.startsWith('scrypt$');
}

/**
 * True if what a form sent (a password, or a password key) matches the stored hash for `member`.
 * A malformed hash never matches; an older hash matches only the password itself.
 */
export async function verifyPassword(
  input: string,
  member: string,
  stored: string,
): Promise<boolean> {
  if (isOlderPasswordHash(stored)) {
    return !isPasswordKey(input) && verifyOlderHash(input, stored);
  }
  const [scheme, salt, expected] = stored.split('$');
  const key = await passwordKeyFor(input, member);
  if (scheme !== 'pk1' || !salt || !expected || key === undefined) {
    return false;
  }
  const want = Buffer.from(expected, 'base64url');
  const got = await sha256(Buffer.from(salt, 'base64url'), key);
  return got.length === want.length && timingSafeEqual(got, want);
}

async function verifyOlderHash(password: string, stored: string): Promise<boolean> {
  const [, log2N, r, p, salt, expected] = stored.split('$');
  const cost = { log2N: Number(log2N), r: Number(r), p: Number(p) };
  if (
    !salt ||
    !expected ||
    !Object.values(cost).every((value) => Number.isInteger(value) && value > 0 && value <= 32)
  ) {
    return false;
  }
  const options: ScryptOptions = {
    N: 2 ** cost.log2N,
    r: cost.r,
    p: cost.p,
    maxmem: 2 * 128 * cost.r * 2 ** cost.log2N + 1024 * 1024,
  };
  const got = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password.normalize('NFC'), Buffer.from(salt, 'base64url'), 32, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
  const want = Buffer.from(expected, 'base64url');
  return got.length === want.length && timingSafeEqual(got, want);
}

/**
 * Why a new password is not acceptable, or undefined if it is. A password key was already checked
 * by the page that made it, so only its member is checked here.
 */
export function passwordProblem(password: string, member?: string): string | undefined {
  if (isPasswordKey(password)) {
    return member === undefined || passwordKeyMember(password) === member
      ? undefined
      : 'Something went wrong with that password. Reload the page and try again.';
  }
  const length = [...password].length;
  if (length < PASSWORD_LENGTH.min) {
    return PASSWORD_PROBLEMS.short;
  }
  if (length > PASSWORD_LENGTH.max) {
    return PASSWORD_PROBLEMS.long;
  }
  const plain = password.trim().toLowerCase();
  if (member !== undefined) {
    const address = member.toLowerCase();
    if (plain === address || plain === address.slice(0, address.lastIndexOf('@'))) {
      return PASSWORD_PROBLEMS.username;
    }
  }
  // Spaces between words are welcome; one at either end is invisible, and easily not typed again.
  if (password !== password.trim()) {
    return PASSWORD_PROBLEMS.edges;
  }
  return undefined;
}
