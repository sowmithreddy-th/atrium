import { AtriumError, type Placer } from '@atrium-ai/core';
import { describe, expect, it, vi } from 'vitest';
import { front } from './front.js';
import { meteredPlacer, nextMonthStart, type Tally } from './meter.js';
import { checkFamilyName } from './names.js';
import { signupPage } from './pages.js';
import type { HostedEnv } from './settings.js';

function tally(): Tally & { values: Map<string, unknown> } {
  const values = new Map<string, unknown>();
  return {
    values,
    get: (key) => values.get(key),
    put: (key, value) => void values.set(key, value),
  };
}

const placer: Placer = {
  placeMany: async (texts) => texts.map(() => ({ placement: 'shared' as const, reasons: [] })),
  relateMany: async (texts) => texts.map(() => ({ relation: 'updates' as const, index: 0 })),
  selectRelevant: async () => [0],
};

describe('family names', () => {
  it('takes a plain name, in lowercase', () => {
    expect(checkFamilyName(' Smith-Family ')).toEqual({ name: 'smith-family' });
    expect(checkFamilyName('Smith  Family')).toEqual({ name: 'smith-family' });
  });

  it.each([
    'ab',
    'a'.repeat(31),
    '-smith',
    'smith-',
    'xn--smith',
    'smith.family',
    'smíth',
    'www',
    'admin',
    '',
  ])('refuses %j with a sentence', (input) => {
    expect(checkFamilyName(input)).toHaveProperty('problem');
  });
});

describe('the fair-use limit', () => {
  const now = () => new Date('2026-12-11T10:00:00Z');

  it('sorts facts until the month’s limit, then refuses with when it starts again', async () => {
    const counts = tally();
    const metered = meteredPlacer(placer, { tally: counts, limit: 3, service: 'Test', now });
    await metered.placeMany(['a', 'b']);
    await metered.placeMany(['c']);
    expect(counts.values.get('usage:2026-12')).toBe(3);
    const refused = metered.placeMany(['d']);
    await expect(refused).rejects.toBeInstanceOf(AtriumError);
    await expect(refused).rejects.toMatchObject({ code: 'rate_limited' });
    await expect(refused).rejects.toThrow('Saving starts again on 1 January.');
  });

  it('keeps reading past the limit, without the model', async () => {
    const counts = tally();
    counts.put('usage:2026-12', 5);
    const select = vi.fn(async () => [0]);
    const metered = meteredPlacer(
      { ...placer, selectRelevant: select },
      { tally: counts, limit: 5, service: 'Test', now },
    );
    expect(await metered.selectRelevant?.('q', ['f'], 3)).toBeUndefined();
    expect(await metered.relateMany?.(['x'], ['y'])).toEqual([{ relation: 'separate' }]);
    expect(select).not.toHaveBeenCalled();
  });

  it('starts again each month', async () => {
    const counts = tally();
    counts.put('usage:2026-11', 99);
    const metered = meteredPlacer(placer, { tally: counts, limit: 5, service: 'Test', now });
    await expect(metered.placeMany(['a'])).resolves.toHaveLength(1);
    expect(nextMonthStart(new Date('2026-01-31T23:00:00Z'))).toBe('1 February');
  });
});

/** A stand-in for the Worker's bindings: families and limits answer as the Durable Objects do. */
function hostedEnv(options: { taken?: string[]; signupsLeft?: number } = {}) {
  const claimed: string[] = [];
  let left = options.signupsLeft ?? 3;
  const env = {
    HOSTED_DOMAIN: 'families.example',
    HOSTED_NAME: 'Test Cloud',
    FAMILIES: {
      idFromName: (name: string) => name,
      get: (name: string) => ({
        claim: async () => {
          if (options.taken?.includes(name) || claimed.includes(name)) {
            return 'taken';
          }
          claimed.push(name);
          return { code: 'ABCD-EFGH-JKLM' };
        },
      }),
    },
    SIGNUPS: {
      idFromName: (hash: string) => hash,
      get: () => ({ take: async () => left-- > 0 }),
    },
  } as unknown as HostedEnv;
  return { env, claimed };
}

function signup(name: string, origin = 'https://families.example') {
  return new Request('https://families.example/signup', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ name }),
  });
}

describe('starting an Atrium', () => {
  it('claims the name and sends the family to their own setup page', async () => {
    const { env, claimed } = hostedEnv();
    const response = await front(signup('Smith-Family'), env);
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(
      'https://smith-family.families.example/setup?code=ABCD-EFGH-JKLM',
    );
    expect(claimed).toEqual(['smith-family']);
  });

  it('says when a name is taken, keeping what was typed', async () => {
    const { env } = hostedEnv({ taken: ['smith'] });
    const response = await front(signup('smith'), env);
    expect(response.status).toBe(400);
    const html = await response.text();
    expect(html).toContain('smith.families.example is taken');
    expect(html).toContain('value="smith"');
  });

  it('takes the form a browser sends from the page itself', async () => {
    const { env, claimed } = hostedEnv();
    const request = new Request('https://families.example/signup', {
      method: 'POST',
      headers: {
        origin: 'null',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ name: 'smith' }),
    });
    expect((await front(request, env)).status).toBe(303);
    expect(claimed).toEqual(['smith']);
  });

  it('refuses a form a browser sends from another site', async () => {
    const { env, claimed } = hostedEnv();
    const request = new Request('https://families.example/signup', {
      method: 'POST',
      headers: {
        'sec-fetch-site': 'cross-site',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ name: 'smith' }),
    });
    expect((await front(request, env)).status).toBe(403);
    expect(claimed).toEqual([]);
  });

  it('refuses a form sent from another site', async () => {
    const { env, claimed } = hostedEnv();
    const response = await front(signup('smith', 'https://elsewhere.example'), env);
    expect(response.status).toBe(403);
    expect(claimed).toEqual([]);
  });

  it('stops one connection starting many Atriums a day', async () => {
    const { env, claimed } = hostedEnv({ signupsLeft: 1 });
    expect((await front(signup('first'), env)).status).toBe(303);
    const response = await front(signup('second'), env);
    expect(response.status).toBe(429);
    expect(claimed).toEqual(['first']);
  });

  it('refuses a name the service keeps, before counting it', async () => {
    const { env, claimed } = hostedEnv({ signupsLeft: 1 });
    expect((await front(signup('admin'), env)).status).toBe(400);
    expect((await front(signup('family'), env)).status).toBe(303);
    expect(claimed).toEqual(['family']);
  });

  it('lets the browser follow the form to the new family address, and nowhere else', async () => {
    const { env } = hostedEnv();
    const page = await front(new Request('https://families.example/'), env);
    expect(page.headers.get('content-security-policy')).toContain(
      "form-action 'self' https://*.families.example;",
    );
    const local = await front(new Request('http://families.example:8788/'), env);
    expect(local.headers.get('content-security-policy')).toContain(
      "form-action 'self' http://*.families.example:8788;",
    );
  });

  it('shows the form, with the robot check let in only when it is set up', async () => {
    const { env } = hostedEnv();
    const plain = await front(new Request('https://families.example/'), env);
    expect(plain.status).toBe(200);
    expect(plain.headers.get('content-security-policy')).not.toContain('challenges.cloudflare.com');
    const page = signupPage({
      name: 'Test',
      domain: 'families.example',
      robotCheck: 'site-key',
      monthlyFacts: 3000,
    });
    expect(page.html).toContain('up to 3,000 facts a month');
    expect(page.csp).toContain('frame-src https://challenges.cloudflare.com');
    expect(page.html).toContain('data-sitekey="site-key"');
  });
});
