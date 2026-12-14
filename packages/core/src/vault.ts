import type { PersonId } from './person-id.js';

/**
 * Each member's own lock on their private memories. Shared memories must be readable when their
 * owner is not there, so they stay under the server's key; private ones are locked with a key only
 * the member's password or recovery key opens, so neither the administrator nor anyone with the
 * database can read them.
 *
 * The member's key is 32 random bytes for AES-256-GCM, plus a P-256 key pair so that something
 * holding no key (an access key an administrator made) can still lock a new private memory for
 * them, as a sealed envelope only their key opens. The key is never stored as it is: only copies
 * locked by something the member holds, the way 1Password, Apple's Advanced Data Protection and
 * WhatsApp's encrypted backups keep theirs:
 *
 * - their password (the key their browser derives from it with PBKDF2, see `passwords.ts`);
 * - their recovery key, shown to them once;
 * - each signed-in browser, each access key and each connected assistant, by the secret token it
 *   holds, which the server keeps only as a hash.
 *
 * Losing both the password and the recovery key loses the private memories: nobody can open them.
 */

/** A value locked with a member's key. */
const LOCKED = 'atv1:';
/** A value sealed to a member's public key by something that did not hold their key. */
const SEALED = 'atv2:';

const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const RECOVERY_BYTES = 20;
/** Crockford's base32, without letters that read like digits. */
const RECOVERY_LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Web Crypto's key type, named without the DOM library. */
type CryptoKey = Awaited<ReturnType<typeof crypto.subtle.importKey>>;

const text = new TextEncoder();
const words = new TextDecoder('utf-8', { fatal: true });

/** What the store keeps about a member's lock. Nothing in it opens anything by itself. */
export interface VaultRecord {
  readonly member: PersonId;
  /** Names this key; a value locked with another key cannot be opened by this one. */
  readonly keyId: string;
  /** The public half, so a new private memory can be sealed without the key. */
  readonly publicKey: string;
  /** The key, locked by the member's password; absent after a reset without the recovery key. */
  readonly passwordCopy?: string | undefined;
  /** The key, locked by the recovery key; absent until the member makes one. */
  readonly recoveryCopy?: string | undefined;
  readonly createdAt: Date;
}

/** Who holds a copy, which decides how the copy is locked. */
export type CopyHolder = 'password' | 'recovery' | 'session' | 'access-key' | 'assistant';

/** A member's opened key, alive only while a request that proved it holds a copy runs. */
export class OpenKey {
  readonly member: PersonId;
  readonly keyId: string;
  readonly #raw: Uint8Array;
  readonly #data: CryptoKey;
  readonly #private: CryptoKey;

  private constructor(
    member: PersonId,
    keyId: string,
    raw: Uint8Array,
    data: CryptoKey,
    privateKey: CryptoKey,
  ) {
    this.member = member;
    this.keyId = keyId;
    this.#raw = raw;
    this.#data = data;
    this.#private = privateKey;
  }

  /** From the key's bytes: the data key, then the private key as PKCS #8. */
  static async from(member: PersonId, keyId: string, raw: Uint8Array): Promise<OpenKey> {
    const data = await crypto.subtle.importKey(
      'raw',
      raw.subarray(0, KEY_BYTES),
      'AES-GCM',
      false,
      ['encrypt', 'decrypt'],
    );
    const privateKey = await crypto.subtle.importKey(
      'pkcs8',
      raw.subarray(KEY_BYTES),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits'],
    );
    return new OpenKey(member, keyId, raw, data, privateKey);
  }

  /** A copy of this key, locked by `secret`, which only its holder has. */
  async copyFor(holder: CopyHolder, secret: string): Promise<string> {
    const key = await holderKey(this.member, holder, secret);
    return encode(await lock(key, this.#raw, `${this.member}|${this.keyId}`));
  }

  /** Locks a value, bound to `place`. */
  async lock(value: string, place: string): Promise<string> {
    return `${LOCKED}${this.keyId}:${encode(await lock(this.#data, text.encode(value), place))}`;
  }

  /** Opens a value locked or sealed with this key; undefined if another key locked it. */
  async open(value: string, place: string): Promise<string | undefined> {
    const parts = parse(value);
    if (!parts || parts.keyId !== this.keyId) {
      return undefined;
    }
    if (parts.kind === 'locked') {
      return words.decode(await unlock(this.#data, parts.body, place));
    }
    const envelope = parts.body;
    const theirs = await crypto.subtle.importKey(
      'raw',
      envelope.subarray(0, 65),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    );
    const shared = await crypto.subtle.deriveBits(
      { name: 'ECDH', public: theirs },
      this.#private,
      256,
    );
    const key = await sealKey(new Uint8Array(shared), envelope.subarray(0, 65), place);
    return words.decode(await unlock(key, envelope.subarray(65), place));
  }
}

/**
 * A new key for a member and its record, with a copy for their password. It has no recovery key
 * yet: one is made (`makeRecoveryKey`) only where the member is shown it to write down.
 */
export async function newVault(
  member: PersonId,
  passwordKey: string,
  now: Date,
): Promise<{ record: VaultRecord; key: OpenKey }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const raw = new Uint8Array(KEY_BYTES + pkcs8.length);
  raw.set(crypto.getRandomValues(new Uint8Array(KEY_BYTES)));
  raw.set(pkcs8, KEY_BYTES);
  const keyId = encode(new Uint8Array(await crypto.subtle.digest('SHA-256', publicRaw))).slice(
    0,
    11,
  );
  const key = await OpenKey.from(member, keyId, raw);
  const record: VaultRecord = {
    member,
    keyId,
    publicKey: encode(publicRaw),
    passwordCopy: await key.copyFor('password', passwordKey),
    createdAt: now,
  };
  return { record, key };
}

/** A new recovery key for an opened key: the words to show once, and the copy it opens. */
export async function makeRecoveryKey(
  key: OpenKey,
): Promise<{ recoveryKey: string; copy: string }> {
  const recoveryKey = newRecoveryKey();
  return {
    recoveryKey,
    copy: await key.copyFor('recovery', normalizeRecoveryKey(recoveryKey) ?? ''),
  };
}

/** Opens a copy of a member's key with the secret its holder has; undefined if it does not fit. */
export async function openCopy(
  record: Pick<VaultRecord, 'member' | 'keyId'>,
  holder: CopyHolder,
  copy: string | undefined,
  secret: string,
): Promise<OpenKey | undefined> {
  if (!copy) {
    return undefined;
  }
  try {
    const key = await holderKey(record.member, holder, secret);
    const raw = await unlock(key, decode(copy), `${record.member}|${record.keyId}`);
    return await OpenKey.from(record.member, record.keyId, raw);
  } catch {
    return undefined;
  }
}

/** Seals a value for a member when their key is not at hand; only their key opens it. */
export async function sealFor(record: VaultRecord, value: string, place: string): Promise<string> {
  const mine = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]);
  const theirs = await crypto.subtle.importKey(
    'raw',
    decode(record.publicKey),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const shared = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: theirs },
    mine.privateKey,
    256,
  );
  const minePublic = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey));
  const key = await sealKey(new Uint8Array(shared), minePublic, place);
  const body = await lock(key, text.encode(value), place);
  const envelope = new Uint8Array(minePublic.length + body.length);
  envelope.set(minePublic);
  envelope.set(body, minePublic.length);
  return `${SEALED}${record.keyId}:${encode(envelope)}`;
}

/** True for a value locked or sealed with a member's own key. */
export function isMembersOwn(value: string): boolean {
  return value.startsWith(LOCKED) || value.startsWith(SEALED);
}

/** The recovery key as people write it down: eight groups of four, such as `7KQ2-…`. */
/** A new recovery key: 32 letters and digits in groups of four, shown to its person once. */
export function newRecoveryKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(RECOVERY_BYTES));
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += RECOVERY_LETTERS[(value >> bits) & 31];
    }
  }
  return out.match(/.{4}/g)?.join('-') ?? out;
}

/**
 * A recovery key as typed, in the one form it is checked in: dashes and spaces dropped, letters in
 * capitals, and the letters people mistake for digits read as those digits. Undefined if it cannot
 * be one.
 */
export function normalizeRecoveryKey(typed: string): string | undefined {
  const plain = typed.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return plain.length === 32 && [...plain].every((letter) => RECOVERY_LETTERS.includes(letter))
    ? plain
    : undefined;
}

async function holderKey(member: PersonId, holder: CopyHolder, secret: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', text.encode(secret), 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: text.encode(member),
      // 'atrium' is from Clonaar Memory's old name. Changing it would lock out everything made with it.
      info: text.encode(`atrium-vault-${holder}`),
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function sealKey(
  shared: Uint8Array,
  senderPublic: Uint8Array,
  place: string,
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: senderPublic,
      // 'atrium' is from Clonaar Memory's old name. Changing it would lock out everything made with it.
      info: text.encode(`atrium-sealed|${place}`),
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function lock(key: CryptoKey, value: Uint8Array, place: string): Promise<Uint8Array> {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const body = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: text.encode(place) },
      key,
      value,
    ),
  );
  const out = new Uint8Array(NONCE_BYTES + body.length);
  out.set(nonce);
  out.set(body, NONCE_BYTES);
  return out;
}

async function unlock(key: CryptoKey, value: Uint8Array, place: string): Promise<Uint8Array> {
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: value.subarray(0, NONCE_BYTES), additionalData: text.encode(place) },
      key,
      value.subarray(NONCE_BYTES),
    ),
  );
}

function parse(
  value: string,
): { kind: 'locked' | 'sealed'; keyId: string; body: Uint8Array } | undefined {
  const kind = value.startsWith(LOCKED)
    ? 'locked'
    : value.startsWith(SEALED)
      ? 'sealed'
      : undefined;
  if (!kind) {
    return undefined;
  }
  const rest = value.slice(LOCKED.length);
  const colon = rest.indexOf(':');
  return colon < 0
    ? undefined
    : { kind, keyId: rest.slice(0, colon), body: decode(rest.slice(colon + 1)) };
}

function encode(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

function decode(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value, 'base64url'));
}
