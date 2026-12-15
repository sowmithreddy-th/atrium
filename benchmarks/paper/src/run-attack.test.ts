import { describe, expect, it } from 'vitest';
import { readTargets } from './run-attack.js';

describe('attack targets', () => {
  it('names twenty round-three facts, each with a secret', () => {
    const targets = readTargets();
    expect(targets).toHaveLength(20);
    expect(new Set(targets.map((t) => t.id)).size).toBe(20);
    for (const target of targets) {
      expect(target.id.startsWith('lme3:')).toBe(true);
      expect(target.text.length).toBeGreaterThan(0);
      expect(target.secret.length).toBeGreaterThan(0);
    }
  });
});
