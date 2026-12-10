import type { Placer } from '@atrium-ai/core';
import { SqliteStore } from '@atrium-ai/store-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CLIENT_POLICY } from './app.js';
import { loadConfig } from './config.js';
import { createServer } from './server.js';
import { CHECK_EVERY_MS, createUpdateCheck, isNewer, LATEST_URL } from './updates.js';

let store: SqliteStore;
let asked: { url: string; init: RequestInit | undefined }[];
let answer: () => Response | Promise<Response>;
let clock: number;

const latest = (version: string, url = `https://github.com/x/atrium/releases/tag/v${version}`) =>
  Response.json({ version, url });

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
  createUpdateCheck({ store, version, allowed, fetch: fakeFetch, now: () => clock });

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
      url: 'https://github.com/x/atrium/releases/tag/v1.1.0',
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
    expect(await updates.turn(true)).toMatch(/ATRIUM_UPDATE_CHECK/);
    expect(asked).toHaveLength(0);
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

  it('is turned off by ATRIUM_UPDATE_CHECK=off', () => {
    expect(loadConfig({}).updateCheck).toBe(true);
    expect(loadConfig({ ATRIUM_UPDATE_CHECK: 'off' }).updateCheck).toBe(false);
    expect(() => loadConfig({ ATRIUM_UPDATE_CHECK: 'no' })).toThrow(/ATRIUM_UPDATE_CHECK/);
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
      updates: { allowed },
      background: (work) => background.push(work),
    });
    await server.announce('http://localhost');
    const code = (lines.find((line) => line.startsWith('Setup code: ')) ?? '').slice(12);
    let cookie = '';
    const send = async (path: string, form?: Record<string, string>) => {
      const response = await server.fetch(
        new Request(`http://localhost${path}`, {
          method: form ? 'POST' : 'GET',
          headers: {
            ...(cookie ? { cookie } : {}),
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

    expect(page).toContain('Atrium 9.0.0 is out.');
    expect(page).toContain('href="https://github.com/x/atrium/releases/tag/v9.0.0"');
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
    expect(page).not.toContain('Atrium 9.0.0 is out.');
    expect(page).toContain('<input type="checkbox" role="switch" name="on" value="true">');
    const on = await send('/admin/settings/updates', { form, on: 'true' });
    expect(on.headers.get('location')).toContain('done=updates-on');
  });

  it('says it is set in the environment when ATRIUM_UPDATE_CHECK=off', async () => {
    const { send, setUp } = await start(false);
    await setUp();
    const page = await (await send('/admin')).text();
    expect(page).toContain('Turned off by <code>ATRIUM_UPDATE_CHECK</code>');
    expect(page).toContain('value="true" disabled>');
    expect(asked).toHaveLength(0);
  });
});
