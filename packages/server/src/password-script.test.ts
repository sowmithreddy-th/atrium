import { derivePasswordKey, passwordProblem } from '@atrium-memory/core';
import { describe, expect, it } from 'vitest';
import { deriveInPage, PAGE_CONFIG, PASSWORD_SCRIPT, problemInPage } from './password-script.js';

describe('the password script', { timeout: 30_000 }, () => {
  it('makes the same password key the server does, for any script and any address', async () => {
    for (const [password, member] of [
      ['tomatoes in the garden', 'mom@home.example'],
      ['Café crème brûlée 🍮', 'ravi@sharma-home.example:8443'],
      ['मेरा पासवर्ड बहुत लंबा है', 'priya@family.example.com'],
    ] as const) {
      // Typed as decomposed characters; both sides normalise first.
      const typed = password.normalize('NFD');
      expect(await deriveInPage(PAGE_CONFIG, typed, member)).toBe(
        await derivePasswordKey(password, member),
      );
    }
  });

  it('finds the same problems with a new password as the server', () => {
    const member = 'grandmother1@home.example';
    for (const password of [
      'short',
      'x'.repeat(201),
      'grandmother1',
      ' Grandmother1@home.example ',
      'tomatoes in the garden',
      ' tomatoes in the garden',
      'tomatoes in the garden ',
    ]) {
      expect(problemInPage(PAGE_CONFIG, password, member)).toBe(passwordProblem(password, member));
    }
  });

  it('is one script that parses and closes nothing early', () => {
    expect(() => new Function(PASSWORD_SCRIPT)).not.toThrow();
    expect(PASSWORD_SCRIPT).not.toMatch(/<\/script/i);
  });
});
