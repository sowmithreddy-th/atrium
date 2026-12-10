import { describe, expect, it } from 'vitest';
import { returnPath } from './session.js';

describe('returnPath', () => {
  it('returns to the account or admin page, keeping a message', () => {
    expect(returnPath('/admin')).toBe('/admin');
    expect(returnPath('/admin?done=model-saved')).toBe('/admin?done=model-saved');
    expect(returnPath('/account?done=name-saved')).toBe('/account?done=name-saved');
  });

  it('sends anything else to the account page, and drops anything but a plain message', () => {
    for (const value of [
      undefined,
      5,
      '',
      '//evil.example',
      'https://evil.example/admin',
      '/setup',
    ]) {
      expect(returnPath(value)).toBe('/account');
    }
    expect(returnPath('/admin?done=<script>')).toBe('/admin');
    expect(returnPath('/admin?done=a%22b')).toBe('/admin');
    expect(returnPath('/admin?next=/evil')).toBe('/admin');
  });
});
