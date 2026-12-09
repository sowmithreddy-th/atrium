/**
 * Locks the text a database keeps about people, so a copy of the file or of a backup cannot be
 * read without the key. AES-256-GCM with a fresh nonce for every value; each value is bound to
 * where it is kept (a memory's id, a setting's name), so a locked value moved to another row does
 * not open.
 *
 * It protects the file, not the running server: the server holds the key so it can sort facts and
 * answer while nobody is there, as every hosted service that holds your key does. Private memories
 * have a second lock inside this one, each member's own (core's `vault.ts`), which this key does not
 * open.
 *
 * It uses the Web Crypto API, which Node.js and Cloudflare Workers both provide: on Workers it
 * opens 500 values in about 5 ms of processor time, where node:crypto took 33 ms.
 */

/** Marks a locked value, and which way it was locked, so a later version can add another. */
const PREFIX = 'atr1:';
const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

/** Web Crypto's key type, named without the DOM library. */
type CryptoKey = Awaited<ReturnType<typeof crypto.subtle.importKey>>;

const text = new TextEncoder();
const words = new TextDecoder('utf-8', { fatal: true });

/** A new random key, written as base64. */
export function newKey(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(KEY_BYTES))).toString('base64');
}

/** True when a stored value was locked. */
export function isLocked(value: string): boolean {
  return value.startsWith(PREFIX);
}

export class FieldCipher {
  readonly #key: CryptoKey;

  private constructor(key: CryptoKey) {
    this.#key = key;
  }

  /** Takes the key as base64, the way `newKey` writes it and a key file holds it. */
  static async create(key: string): Promise<FieldCipher> {
    const bytes = Buffer.from(key.trim(), 'base64');
    if (bytes.length !== KEY_BYTES || bytes.toString('base64') !== key.trim()) {
      throw new Error(`An encryption key must be ${KEY_BYTES} bytes written as base64.`);
    }
    const cryptoKey = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ]);
    return new FieldCipher(cryptoKey);
  }

  /** Locks a value, bound to `place`. */
  async lock(value: string, place: string): Promise<string> {
    const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
    // Web Crypto returns the body followed by its tag; the stored form keeps the tag first.
    const sealed = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: nonce, additionalData: text.encode(place) },
        this.#key,
        text.encode(value),
      ),
    );
    const body = sealed.subarray(0, sealed.length - TAG_BYTES);
    const tag = sealed.subarray(sealed.length - TAG_BYTES);
    return PREFIX + Buffer.concat([nonce, tag, body]).toString('base64url');
  }

  /** Opens a locked value; throws if the key or the place is wrong, or the value was changed. */
  async open(value: string, place: string): Promise<string> {
    const bytes = Buffer.from(value.slice(PREFIX.length), 'base64url');
    if (bytes.length < NONCE_BYTES + TAG_BYTES) {
      throw new Error('A locked value is damaged.');
    }
    const nonce = bytes.subarray(0, NONCE_BYTES);
    const tag = bytes.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES);
    const body = bytes.subarray(NONCE_BYTES + TAG_BYTES);
    const opened = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: text.encode(place) },
      this.#key,
      Buffer.concat([body, tag]),
    );
    return words.decode(opened);
  }
}
