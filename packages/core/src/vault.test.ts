import { describe, expect, it } from 'vitest';
import type { PersonId } from './person-id.js';
import {
  isMembersOwn,
  makeRecoveryKey,
  newVault,
  normalizeRecoveryKey,
  openCopy,
  sealFor,
} from './vault.js';

const MOM = 'mom@home.example' as PersonId;
const RAVI = 'ravi@home.example' as PersonId;
const NOW = new Date('2026-12-09T00:00:00Z');

describe('a member’s own key', () => {
  it('locks private text that only it opens, bound to its place', async () => {
    const { key } = await newVault(MOM, 'password-key', NOW);
    const locked = await key.lock('Has a heart condition', 'memory-1');
    expect(isMembersOwn(locked)).toBe(true);
    expect(locked).not.toContain('heart');
    expect(await key.open(locked, 'memory-1')).toBe('Has a heart condition');
    await expect(key.open(locked, 'memory-2')).rejects.toThrow();

    const other = await newVault(MOM, 'password-key', NOW);
    expect(await other.key.open(locked, 'memory-1')).toBeUndefined();
  });

  it('opens from the password or the recovery key, and from nothing else', async () => {
    const made = await newVault(MOM, 'password-key', NOW);
    expect(made.record.recoveryCopy).toBeUndefined();
    const { recoveryKey, copy } = await makeRecoveryKey(made.key);
    const record = { ...made.record, recoveryCopy: copy };
    expect(recoveryKey).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/);

    const byPassword = await openCopy(record, 'password', record.passwordCopy, 'password-key');
    expect(byPassword?.keyId).toBe(record.keyId);
    const typed = normalizeRecoveryKey(recoveryKey.toLowerCase().replace(/-/g, ' ')) ?? '';
    expect((await openCopy(record, 'recovery', record.recoveryCopy, typed))?.keyId).toBe(
      record.keyId,
    );

    expect(await openCopy(record, 'password', record.passwordCopy, 'wrong')).toBeUndefined();
    // A copy for one holder does not open as another's, nor for another member.
    expect(await openCopy(record, 'recovery', record.passwordCopy, 'password-key')).toBeUndefined();
    expect(
      await openCopy({ ...record, member: RAVI }, 'password', record.passwordCopy, 'password-key'),
    ).toBeUndefined();
  });

  it('gives each holder its own copy', async () => {
    const { record, key } = await newVault(MOM, 'password-key', NOW);
    const copy = await key.copyFor('session', 'ats_token');
    const opened = await openCopy(record, 'session', copy, 'ats_token');
    expect(await opened?.open(await key.lock('Saving for a ring', 'm'), 'm')).toBe(
      'Saving for a ring',
    );
    expect(await openCopy(record, 'session', copy, 'ats_other')).toBeUndefined();
  });

  it('lets something without the key seal a value that only the key opens', async () => {
    const { record, key } = await newVault(MOM, 'password-key', NOW);
    const sealed = await sealFor(record, 'Sees a therapist', 'memory-1');
    expect(isMembersOwn(sealed)).toBe(true);
    expect(sealed).not.toContain('therapist');
    expect(await key.open(sealed, 'memory-1')).toBe('Sees a therapist');
  });

  it('reads a recovery key however it is typed, and refuses what cannot be one', () => {
    expect(normalizeRecoveryKey('abcd efgh jkmn pqrs tvwx yz01 2345 6789')).toBe(
      'ABCDEFGHJKMNPQRSTVWXYZ0123456789',
    );
    expect(normalizeRecoveryKey('OIL0-0000-0000-0000-0000-0000-0000-0000')).toBe(
      '01100000000000000000000000000000',
    );
    expect(normalizeRecoveryKey('too short')).toBeUndefined();
    expect(normalizeRecoveryKey('UUUU-0000-0000-0000-0000-0000-0000-0000')).toBeUndefined();
  });
});
