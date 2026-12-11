import type { Placer } from '@atrium-ai/core';
import { SqliteStore } from '@atrium-ai/store-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CLIENT_POLICY } from './app.js';
import { createServer } from './server.js';

/**
 * An Atrium a service runs for its family (packages/cloudflare/src/hosted): the model and address
 * are the service's, the code comes with the sign-up, and the administrator can delete it all.
 */

const BASE = 'http://localhost';
const PASSWORD = 'apricots ripen in july';
const CODE = 'ABCD-EFGH-JKLM';

const placer: Placer = {
  async placeMany(statements) {
    return statements.map(() => ({ placement: 'shared', reasons: [] }));
  },
};

let store: SqliteStore;
let deleted: number;
let deletedFor: readonly string[];

beforeEach(async () => {
  store = await SqliteStore.open(':memory:');
  deleted = 0;
});
afterEach(() => store.close());

async function start() {
  return createServer({
    store,
    config: {
      environment: {
        serverName: 'smith.families.example',
        model: { provider: 'openai', id: 'gpt-5.4-mini', apiKey: 'sk-service-key' },
      },
      clientPolicy: DEFAULT_CLIENT_POLICY,
      adminToken: undefined,
    },
    version: '0.0.0-test',
    createPlacer: () => placer,
    checkModel: async () => ({ problem: 'The model is never checked on a hosted Atrium.' }),
    setupCode: CODE,
    hosted: {
      name: 'Test Cloud',
      deleteAtrium: async (people) => {
        deleted += 1;
        deletedFor = people;
      },
    },
    log: () => {},
  });
}

/** Keeps the session cookie, as a browser does. */
function browser(server: Awaited<ReturnType<typeof start>>) {
  let cookie = '';
  const send = async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('cookie', cookie);
    const response = await server.fetch(new Request(`${BASE}${path}`, { ...init, headers }));
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0] ?? '';
    return response;
  };
  const post = (path: string, fields: Record<string, string>) =>
    send(path, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'sec-fetch-site': 'same-origin',
      },
      body: new URLSearchParams(fields).toString(),
    });
  const submit = async (from: string, path: string, fields: Record<string, string>) => {
    const page = await (await send(from)).text();
    const form = /name="form" value="([^"]+)"/.exec(page)?.[1] ?? '';
    return post(path, { form, ...fields });
  };
  return { send, post, submit };
}

describe('a hosted Atrium', { timeout: 30_000 }, () => {
  it('sets up with the sign-up’s code, never asking for a model or a key', async () => {
    const server = await start();
    const admin = browser(server);
    const page = await (await admin.send(`/setup?code=${CODE}`)).text();
    expect(page).toContain('Filled in from your sign-up');
    expect(page).toContain('included with Test Cloud');
    expect(page).not.toContain('name="apiKey"');
    expect(page).toContain('data-busy-text="Setting up your Atrium…"');

    const done = await admin.post('/setup', {
      code: CODE,
      displayName: 'Priya',
      handle: 'priya',
      password: PASSWORD,
      confirm: PASSWORD,
    });
    expect(done.status).toBe(303);
    const settings = await (await admin.send('/admin')).text();
    expect(settings).toContain('included with Test Cloud');
    expect(settings).not.toContain('Change the model');
    expect(settings).toContain('Delete this Atrium');
  });

  it('deletes only when its name is typed', async () => {
    const server = await start();
    const admin = browser(server);
    await admin.post('/setup', {
      code: CODE,
      displayName: 'Priya',
      handle: 'priya',
      password: PASSWORD,
      confirm: PASSWORD,
    });

    const wrong = await admin.submit('/admin', '/admin/delete-atrium', { confirm: 'smith' });
    expect(wrong.status).toBe(400);
    expect(await wrong.text()).toContain('type its name, smith.families.example, exactly');
    expect(deleted).toBe(0);

    const right = await admin.submit('/admin', '/admin/delete-atrium', {
      confirm: 'Smith.Families.Example',
    });
    expect(right.status).toBe(200);
    expect(await right.text()).toContain('Your Atrium is deleted');
    expect(deleted).toBe(1);
    // The service is told whose lists it leaves.
    expect(deletedFor).toEqual(['priya']);
  });
});
