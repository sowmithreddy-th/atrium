import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Locks the text a database keeps about people, so a copy of the file or of a backup cannot be
 * read without the key. AES-256-GCM with a fresh nonce for every value; each value is bound to
 * where it is kept (a memory's id, a setting's name), so a locked value moved to another row does
 * not open.
 *
 * It protects the file, not the running server: the server holds the key so it can sort facts and
 * answer while nobody is there, as every hosted service that holds your key does.
 */

/** Marks a locked value, and which way it was locked, so a later version can add another. */
const PREFIX = 'atr1:';
const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

/** A new random key, written as base64. */
export function newKey(): string {
  return randomBytes(KEY_BYTES).toString('base64');
}

/** True when a stored value was locked. */
export function isLocked(value: string): boolean {
  return value.startsWith(PREFIX);
}

export class FieldCipher {
  readonly #key: Buffer;

  /** Takes the key as base64, the way `newKey` writes it and a key file holds it. */
  constructor(key: string) {
    const bytes = Buffer.from(key.trim(), 'base64');
    if (bytes.length !== KEY_BYTES || bytes.toString('base64') !== key.trim()) {
      throw new Error(`An encryption key must be ${KEY_BYTES} bytes written as base64.`);
    }
    this.#key = bytes;
  }

  /** Locks a value, bound to `place`. */
  lock(value: string, place: string): string {
    const nonce = randomBytes(NONCE_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.#key, nonce);
    cipher.setAAD(Buffer.from(place, 'utf8'));
    const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return PREFIX + Buffer.concat([nonce, cipher.getAuthTag(), body]).toString('base64url');
  }

  /** Opens a locked value; throws if the key or the place is wrong, or the value was changed. */
  open(value: string, place: string): string {
    const bytes = Buffer.from(value.slice(PREFIX.length), 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', this.#key, bytes.subarray(0, NONCE_BYTES));
    decipher.setAAD(Buffer.from(place, 'utf8'));
    decipher.setAuthTag(bytes.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES));
    return Buffer.concat([
      decipher.update(bytes.subarray(NONCE_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8');
  }
}
