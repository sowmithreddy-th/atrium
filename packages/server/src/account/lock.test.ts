import type { Memory, PersonId } from '@atrium-memory/core';
import { describe, expect, it } from 'vitest';
import { lockNotice, unlockLine } from './lock.js';

const AT = new Date('2026-12-10T10:00:00Z');

function memory(id: string, locked: boolean): Memory {
  return {
    id,
    owner: 'mom@home.example' as PersonId,
    text: locked ? '' : 'A fact',
    placement: 'private',
    placedBy: 'filter',
    reasons: [],
    ...(locked ? { locked: true } : {}),
    createdAt: AT,
    updatedAt: AT,
  };
}

const NOT_OPENED = { status: 'open', opened: false, hasRecoveryKey: true } as const;

describe('opening private memories in a browser that cannot', () => {
  it('asks for the password in one line where the locked memories are, not at the top', () => {
    const memories = [memory('a', true), memory('b', true), memory('c', false)];
    const line = unlockLine('token', 'mom@home.example', NOT_OPENED, memories);
    expect(line).toContain('2 private memories are locked in this browser');
    expect(line).toContain('action="/account/unlock"');
    expect(line).toContain('name="password"');
    expect(line).not.toContain('name="recovery"');
    expect(lockNotice('token', 'mom@home.example', NOT_OPENED)).toBe('');
  });

  it('says nothing when nothing is locked or the browser holds the key', () => {
    expect(unlockLine('token', 'mom', NOT_OPENED, [memory('c', false)])).toBe('');
    expect(unlockLine('token', 'mom', { ...NOT_OPENED, opened: true }, [memory('a', true)])).toBe(
      '',
    );
    // After a password reset the recovery key is needed, and that warning stays at the top.
    const reset = { status: 'locked', opened: false, hasRecoveryKey: true } as const;
    expect(unlockLine('token', 'mom', reset, [memory('a', true)])).toBe('');
    expect(lockNotice('token', 'mom', reset)).toContain('Your private memories are locked');
  });
});
