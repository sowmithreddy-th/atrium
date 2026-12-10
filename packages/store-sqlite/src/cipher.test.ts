import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { FieldCipher, isLocked, newKey } from './cipher.js';

/** The way values were locked with node:crypto before the cipher moved to Web Crypto. */
function lockTheOldWay(key: string, value: string, place: string): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'base64'), nonce);
  cipher.setAAD(Buffer.from(place, 'utf8'));
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `atr1:${Buffer.concat([nonce, cipher.getAuthTag(), body]).toString('base64url')}`;
}

function openTheOldWay(key: string, value: string, place: string): string {
  const bytes = Buffer.from(value.slice('atr1:'.length), 'base64url');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(key, 'base64'),
    bytes.subarray(0, 12),
  );
  decipher.setAAD(Buffer.from(place, 'utf8'));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
}

describe('FieldCipher', () => {
  const place = 'memory:m1:text';
  const value = 'Loves Agatha Christie novels — and dosa 🌶️';

  it('locks and opens a value', async () => {
    const cipher = await FieldCipher.create(newKey());
    const locked = await cipher.lock(value, place);
    expect(isLocked(locked)).toBe(true);
    expect(locked).not.toContain('Christie');
    await expect(cipher.open(locked, place)).resolves.toBe(value);
  });

  it('opens values locked before it moved to Web Crypto, and they open its values', async () => {
    const key = newKey();
    const cipher = await FieldCipher.create(key);
    await expect(cipher.open(lockTheOldWay(key, value, place), place)).resolves.toBe(value);
    expect(openTheOldWay(key, await cipher.lock(value, place), place)).toBe(value);
  });

  it('refuses another place, another key, or a changed value', async () => {
    const cipher = await FieldCipher.create(newKey());
    const locked = await cipher.lock(value, place);
    await expect(cipher.open(locked, 'memory:m2:text')).rejects.toThrow();
    await expect((await FieldCipher.create(newKey())).open(locked, place)).rejects.toThrow();
    // One letter in the middle swapped for a different one (checking the letter it replaces).
    const at = Math.floor(locked.length / 2);
    const changed = `${locked.slice(0, at)}${locked[at] === 'A' ? 'B' : 'A'}${locked.slice(at + 1)}`;
    expect(changed).not.toBe(locked);
    await expect(cipher.open(changed, place)).rejects.toThrow();
    await expect(cipher.open('atr1:abc', place)).rejects.toThrow(/damaged/);
  });

  it('takes only a 32-byte key written as base64', async () => {
    await expect(FieldCipher.create('too short')).rejects.toThrow(/32 bytes/);
    expect(Buffer.from(newKey(), 'base64')).toHaveLength(32);
  });
});
