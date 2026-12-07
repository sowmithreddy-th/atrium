import { randomBytes, type ScryptOptions, scrypt, timingSafeEqual } from 'node:crypto';

/**
 * Password hashing with scrypt, at the cost OWASP recommends (N=2^15, r=8, p=3). The stored form
 * names its parameters, so they can be raised later without breaking existing passwords:
 * `scrypt$15$8$3$<salt>$<hash>`, salt and hash in base64url.
 */

const COST = { log2N: 15, r: 8, p: 3 } as const;
const KEY_LENGTH = 32;

export const PASSWORD_LENGTH = { min: 12, max: 200 } as const;

function derive(password: string, salt: Buffer, cost: { log2N: number; r: number; p: number }) {
  const options: ScryptOptions = {
    N: 2 ** cost.log2N,
    r: cost.r,
    p: cost.p,
    maxmem: 2 * 128 * cost.r * 2 ** cost.log2N + 1024 * 1024,
  };
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password.normalize('NFC'), salt, KEY_LENGTH, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return [
    'scrypt',
    COST.log2N,
    COST.r,
    COST.p,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$');
}

/** True if `password` matches the stored hash. A malformed hash never matches. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, log2N, r, p, salt, expected] = stored.split('$');
  const cost = { log2N: Number(log2N), r: Number(r), p: Number(p) };
  if (
    scheme !== 'scrypt' ||
    !salt ||
    !expected ||
    !Object.values(cost).every((value) => Number.isInteger(value) && value > 0 && value <= 32)
  ) {
    return false;
  }
  const want = Buffer.from(expected, 'base64url');
  const got = await derive(password, Buffer.from(salt, 'base64url'), cost);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Why a new password is not acceptable, or undefined if it is. */
export function passwordProblem(password: string, member?: string): string | undefined {
  const length = [...password].length;
  if (length < PASSWORD_LENGTH.min) {
    return `Use at least ${PASSWORD_LENGTH.min} characters. A few words together is easiest to remember.`;
  }
  if (length > PASSWORD_LENGTH.max) {
    return `Use at most ${PASSWORD_LENGTH.max} characters.`;
  }
  const plain = password.trim().toLowerCase();
  if (member !== undefined) {
    const address = member.toLowerCase();
    if (plain === address || plain === address.slice(0, address.lastIndexOf('@'))) {
      return 'Your password cannot be your username.';
    }
  }
  return undefined;
}
