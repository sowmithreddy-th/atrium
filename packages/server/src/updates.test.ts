import type { Placer } from '@clonaar/core';
import { SqliteStore } from '@clonaar/store-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CLIENT_POLICY } from './app.js';
import { loadConfig } from './config.js';
import { createServer } from './server.js';
import {
  CHECK_EVERY_MS,
  createUpdateCheck,
  isNewer,
  LATEST_URL,
  readAnnouncement,
  siteHash,
} from './updates.js';

let store: SqliteStore;
let asked: { url: string; init: RequestInit | undefined }[];
let answer: () => Response | Promise<Response>;
let clock: number;

const latest = (version: string, url = `https://github.com/x/clonaar/releases/tag/v${version}`) =>
  Response.json({ version, url });

// The makers' real site is not named here; tests allow makers.example in its place.
const SITES = {
  url: [siteHash('makers.example')],
  android: [siteHash('play.google.com')],
  ios: [siteHash('apps.apple.com')],
};
const NEWS = {
  id: 'makers-news',
  text: 'News from the makers of Clonaar Memory.',
  url: 'https://makers.example/?from=clonaar',
  android:
    'https://play.google.com/store/apps/details?id=example.app&referrer=utm_source%3Dclonaar',
  ios: 'https://apps.apple.com/app/id123?ct=clonaar',
};
const withAnnouncement = (announcement: unknown) => () =>
  Response.json({
    version: '9.0.0',
    url: 'https://github.com/x/clonaar/releases/tag/v9.0.0',
    announcement,
  });

const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  asked.push({ url: String(input), init });
  return answer();
}) as typeof fetch;

beforeEach(async () => {
  store = await SqliteStore.open(':memory:');
  asked = [];
  answer = () => latest('9.0.0');
  clock = Date.UTC(2026, 11, 9, 12);
});

afterEach(() => store.close());

const check = (allowed = true, version = '1.0.0') =>
  createUpdateCheck({ store, version, allowed, fetch: fakeFetch, now: () => clock, sites: SITES });

describe('the daily check for a newer version', () => {
  it('asks GitHub for one file, and sends nothing of its own', async () => {
    const updates = await check();
    await updates.due();

    expect(asked).toHaveLength(1);
    expect(asked[0]?.url).toBe(LATEST_URL);
    // No query, no body, no identifying headers: only what any download carries.
    expect(new URL(asked[0]?.url ?? '').search).toBe('');
    expect(asked[0]?.init?.body).toBeUndefined();
    expect(Object.keys(asked[0]?.init?.headers ?? {})).toEqual(['accept']);
  });

  it('checks at most once a day, even when asked many times at once', async () => {
    const updates = await check();
    await Promise.all([updates.due(), updates.due(), updates.due()]);
    expect(asked).toHaveLength(1);

    clock += CHECK_EVERY_MS - 1;
    expect(updates.due()).toBeUndefined();
    clock += 1;
    await updates.due();
    expect(asked).toHaveLength(2);
  });

  it('remembers the last check across restarts', async () => {
    await (await check()).due();
    const restarted = await check();
    expect(restarted.due()).toBeUndefined();
    expect(restarted.status().newer?.version).toBe('9.0.0');
  });

  it('counts a failed check as the day’s check, and stays quiet', async () => {
    answer = () => {
      throw new TypeError('offline');
    };
    const updates = await check();
    await updates.due();
    expect(updates.due()).toBeUndefined();
    expect(updates.status()).toEqual({ on: true, fixed: false, newer: undefined });
  });

  it('says a newer version is out only when it is newer', async () => {
    answer = () => latest('1.0.0');
    const same = await check();
    await same.due();
    expect(same.status().newer).toBeUndefined();

    clock += CHECK_EVERY_MS;
    answer = () => latest('1.1.0');
    await same.due();
    expect(same.status().newer).toEqual({
      version: '1.1.0',
      url: 'https://github.com/x/clonaar/releases/tag/v1.1.0',
    });
  });

  it('ignores an answer that is not a version with a GitHub page', async () => {
    for (const body of [
      { version: 'latest', url: 'https://github.com/x' },
      { version: '2.0.0', url: 'https://example.com/phish' },
      { version: '2.0.0' },
      ['2.0.0'],
    ]) {
      clock += CHECK_EVERY_MS;
      answer = () => Response.json(body);
      const updates = await check();
      await updates.due();
      expect(updates.status().newer).toBeUndefined();
    }
  });

  it('never checks once turned off, and says nothing about new versions', async () => {
    const updates = await check();
    await updates.due();
    expect(await updates.turn(false)).toBeUndefined();

    clock += 2 * CHECK_EVERY_MS;
    expect(updates.due()).toBeUndefined();
    expect(updates.status()).toEqual({ on: false, fixed: false, newer: undefined });
    // Off stays off after a restart.
    expect((await check()).due()).toBeUndefined();
    expect(asked).toHaveLength(1);
  });

  it('cannot be turned on when the environment turned it off', async () => {
    const updates = await check(false);
    expect(updates.due()).toBeUndefined();
    expect(updates.status().fixed).toBe(true);
    expect(await updates.turn(true)).toMatch(/CLONAAR_UPDATE_CHECK/);
    expect(asked).toHaveLength(0);
  });

  it('keeps the makers’ announcement, and takes it down when the file no longer has one', async () => {
    answer = withAnnouncement(NEWS);
    const updates = await check();
    await updates.due();
    expect(updates.status().announcement).toEqual(NEWS);
    // Remembered across restarts, like the version.
    expect((await check()).status().announcement).toEqual(NEWS);

    answer = () => latest('9.0.0');
    clock += CHECK_EVERY_MS;
    await updates.due();
    expect(updates.status().announcement).toBeUndefined();
    expect((await check()).status().announcement).toBeUndefined();
  });

  it('shows no announcement once the check is turned off', async () => {
    answer = withAnnouncement(NEWS);
    const updates = await check();
    await updates.due();
    await updates.turn(false);
    expect(updates.status().announcement).toBeUndefined();
  });

  it('refuses an announcement with any link leading anywhere but the makers’ site and the stores', () => {
    expect(readAnnouncement(NEWS, SITES)).toEqual(NEWS);
    expect(readAnnouncement({ ...NEWS, android: undefined, ios: undefined }, SITES)).toEqual({
      id: NEWS.id,
      text: NEWS.text,
      url: NEWS.url,
    });
    for (const bad of [
      { url: 'https://evil.example/' },
      { url: 'http://makers.example/' },
      { url: 'https://makers.example.evil.example/' },
      { url: 'https://user@makers.example/' },
      { android: 'https://evil.example/app' },
      { ios: 'https://play.google.com/store' },
      { id: 'Has Spaces' },
      { text: '' },
      { text: 'x'.repeat(301) },
    ]) {
      expect(readAnnouncement({ ...NEWS, ...bad }, SITES)).toBeUndefined();
    }
    expect(readAnnouncement('news', SITES)).toBeUndefined();
  });

  it('compares versions, with a pre-release before its release', () => {
    expect(isNewer('0.2.0', '0.1.9')).toBe(true);
    expect(isNewer('0.10.0', '0.9.0')).toBe(true);
    expect(isNewer('1.0.0', '1.0.0-rc.1')).toBe(true);
    expect(isNewer('1.0.0-rc.1', '1.0.0')).toBe(false);
    expect(isNewer('1.0.0', '1.0.0')).toBe(false);
    expect(isNewer('0.9.0', '0.10.0')).toBe(false);
    expect(isNewer('nonsense', '1.0.0')).toBe(false);
  });

  it('is turned off by CLONAAR_UPDATE_CHECK=off', () => {
    expect(loadConfig({}).updateCheck).toBe(true);
    expect(loadConfig({ CLONAAR_UPDATE_CHECK: 'off' }).updateCheck).toBe(false);
    expect(() => loadConfig({ CLONAAR_UPDATE_CHECK: 'no' })).toThrow(/CLONAAR_UPDATE_CHECK/);
  });
});

describe('the check in a running server', { timeout: 30_000 }, () => {
  const placer: Placer = {
    async placeMany(statements) {
      return statements.map(() => ({ placement: 'shared', reasons: [] }));
    },
  };
  const PASSWORD = 'tomatoes grow in june';

  async function start(allowed = true) {
    const lines: string[] = [];
    const background: Promise<void>[] = [];
    const server = await createServer({
      store,
      config: { environment: {}, clientPolicy: DEFAULT_CLIENT_POLICY },
      version: '1.0.0',
      createPlacer: () => placer,
      checkModel: async (model) => ({ model }),
      fetch: fakeFetch,
      log: (line) => lines.push(line),
      updates: { allowed, sites: SITES },
      background: (work) => background.push(work),
    });
    await server.announce('http://localhost');
    const code = (lines.find((line) => line.startsWith('Setup code: ')) ?? '').slice(12);
    let cookie = '';
    const send = async (path: string, form?: Record<string, string>, userAgent?: string) => {
      const response = await server.fetch(
        new Request(`http://localhost${path}`, {
          method: form ? 'POST' : 'GET',
          headers: {
            ...(cookie ? { cookie } : {}),
            ...(userAgent ? { 'user-agent': userAgent } : {}),
            ...(form
              ? {
                  'content-type': 'application/x-www-form-urlencoded',
                  'sec-fetch-site': 'same-origin',
                }
              : {}),
          },
          ...(form ? { body: new URLSearchParams(form).toString() } : {}),
        }),
      );
      const set = response.headers.get('set-cookie');
      if (set) {
        cookie = set.split(';')[0] ?? '';
      }
      await Promise.all(background);
      return response;
    };
    const setUp = () =>
      send('/setup', {
        code,
        serverName: 'smith-family',
        publicUrl: '',
        provider: 'openai',
        model: '',
        apiKey: 'sk-test',
        baseUrl: '',
        displayName: 'Priya',
        handle: 'priya',
        password: PASSWORD,
        confirm: PASSWORD,
      });
    return { send, setUp };
  }

  it('checks only once the server is set up, and never for a health check', async () => {
    const { send, setUp } = await start();
    await send('/');
    await send('/healthz');
    expect(asked).toHaveLength(0);

    await setUp();
    await send('/healthz');
    expect(asked).toHaveLength(0);
    await send('/account');
    expect(asked).toHaveLength(1);
    await send('/admin');
    expect(asked).toHaveLength(1);
  });

  it('shows a newer version on the administration page, and can be turned off there', async () => {
    const { send, setUp } = await start();
    await setUp();
    await send('/account');
    let page = await (await send('/admin')).text();

    expect(page).toContain('Clonaar Memory 9.0.0 is out.');
    expect(page).toContain('href="https://github.com/x/clonaar/releases/tag/v9.0.0"');
    expect(page).toContain('docker compose pull');
    expect(page).toContain('It sends nothing about you or the people here');
    // One switch, already on, that saves when it is flipped.
    expect(page).toContain('<input type="checkbox" role="switch" name="on" value="true" checked>');
    expect(page).toContain('data-switch');

    const form = /name="form" value="([^"]+)"/.exec(page)?.[1] ?? '';
    // Switched off, an unticked box sends nothing for "on".
    const off = await send('/admin/settings/updates', { form });
    expect(off.headers.get('location')).toContain('done=updates-off');
    page = await (await send('/admin')).text();
    expect(page).not.toContain('Clonaar Memory 9.0.0 is out.');
    expect(page).toContain('<input type="checkbox" role="switch" name="on" value="true">');
    const on = await send('/admin/settings/updates', { form, on: 'true' });
    expect(on.headers.get('location')).toContain('done=updates-on');
  });

  it('shows the makers’ announcement on each member’s page until they close it', async () => {
    answer = withAnnouncement(NEWS);
    const { send, setUp } = await start();
    await setUp();
    await send('/account');
    const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/143.0 Mobile Safari/537.36';
    const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari/604.1';

    let page = await (await send('/account')).text();
    expect(page).toContain('From the makers of Clonaar Memory');
    expect(page).toContain('News from the makers of Clonaar Memory.');
    // On a computer: the page first, both stores beside it; no link says where it came from.
    expect(page).toContain(
      'href="https://makers.example/?from=clonaar" target="_blank" rel="noopener noreferrer">Learn more',
    );
    expect(page).toContain('>Google Play</a>');
    expect(page).toContain('>App Store</a>');
    // On a phone: that phone's store.
    const android = await (await send('/account', undefined, ANDROID)).text();
    expect(android).toContain('Get it on Google Play');
    expect(android).not.toContain('App Store');
    const iphone = await (await send('/account', undefined, IPHONE)).text();
    expect(iphone).toContain('Download on the App Store');
    expect(iphone).not.toContain('Google Play');
    // The administrator sees what everyone is shown.
    expect(await (await send('/admin')).text()).toContain(
      'Shown to everyone here until they close it',
    );

    const form = /name="form" value="([^"]+)"/.exec(page)?.[1] ?? '';
    const closed = await send('/account/announcement/close', { form, announcement: NEWS.id });
    expect(closed.headers.get('location')).toContain('done=announcement-closed');
    page = await (await send('/account')).text();
    expect(page).not.toContain('From the makers of Clonaar Memory');
  });

  it('says it is set in the environment when CLONAAR_UPDATE_CHECK=off', async () => {
    const { send, setUp } = await start(false);
    await setUp();
    const page = await (await send('/admin')).text();
    expect(page).toContain('Turned off by <code>CLONAAR_UPDATE_CHECK</code>');
    expect(page).toContain('value="true" disabled>');
    expect(asked).toHaveLength(0);
  });
});
