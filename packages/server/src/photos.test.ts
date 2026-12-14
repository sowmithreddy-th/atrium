import type { Placer } from '@atrium-memory/core';
import { SqliteStore } from '@atrium-memory/store-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CLIENT_POLICY } from './app.js';
import { createServer } from './server.js';

const BASE = 'http://localhost';
const PASSWORD = 'apricots ripen in july';
const CODE = 'ABCD-EFGH-JKLM';

const placer: Placer = {
  async placeMany(statements) {
    return statements.map(() => ({ placement: 'shared', reasons: [] }));
  },
};

function segment(marker: number, body: number[]): number[] {
  const length = body.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...body];
}

/** A phone's JPEG in shape: it carries where it was taken. */
const PHOTO = new Uint8Array([
  0xff,
  0xd8,
  ...segment(0xe0, [...new TextEncoder().encode('JFIF\0')]),
  ...segment(0xe1, [...new TextEncoder().encode('Exif\0\0GPS 51.5007N')]),
  ...segment(0xc0, [8, 0, 64, 0, 64, 1, 1, 0x11, 0]),
  ...segment(0xda, [1, 1, 0, 0, 63, 0]),
  0x12,
  0x34,
  0xff,
  0xd9,
]);

let store: SqliteStore;
beforeEach(async () => {
  store = await SqliteStore.open(':memory:');
});
afterEach(() => store.close());

async function signedInAdmin(photos = true) {
  const server = await createServer({
    store,
    config: {
      environment: {
        serverName: 'home.example',
        model: { provider: 'openai', id: 'gpt-5.4-mini', apiKey: 'sk-test' },
      },
      clientPolicy: DEFAULT_CLIENT_POLICY,
      adminToken: undefined,
    },
    version: '0.0.0-test',
    createPlacer: () => placer,
    checkModel: async (model) => ({ model }),
    setupCode: CODE,
    photos,
    log: () => {},
  });
  let cookie = '';
  const send = async (path: string, init: RequestInit = {}, signedIn = true) => {
    const headers = new Headers(init.headers);
    if (cookie && signedIn) headers.set('cookie', cookie);
    headers.set('sec-fetch-site', 'same-origin');
    const response = await server.fetch(new Request(`${BASE}${path}`, { ...init, headers }));
    const set = response.headers.get('set-cookie');
    if (set && signedIn) cookie = set.split(';')[0] ?? '';
    return response;
  };
  const token = async (from: string) =>
    /name="form" value="([^"]+)"/.exec(await (await send(from)).text())?.[1] ?? '';
  await send('/setup', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: CODE,
      displayName: 'Priya',
      handle: 'priya',
      password: PASSWORD,
      confirm: PASSWORD,
    }).toString(),
  });
  const upload = async (bytes: Uint8Array, type = 'image/jpeg') => {
    const body = new FormData();
    body.set('form', await token('/account'));
    body.set('photo', new File([bytes], 'photo.jpg', { type }));
    return send('/account/photo', { method: 'POST', body });
  };
  return { send, token, upload };
}

describe('photos', { timeout: 30_000 }, () => {
  it('shows a member’s photo beside their name, without where it was taken', async () => {
    const { send, upload } = await signedInAdmin();
    const saved = await upload(PHOTO);
    expect(saved.status).toBe(303);
    expect(saved.headers.get('location')).toContain('done=photo-saved');

    const page = await (await send('/account')).text();
    const src = /<img class="avatar large" src="([^"]+)"/.exec(page)?.[1] ?? '';
    expect(src).toMatch(/^\/account\/photos\/priya\?v=[0-9a-f]{16}$/);

    const photo = await send(src);
    expect(photo.status).toBe(200);
    expect(photo.headers.get('content-type')).toBe('image/jpeg');
    expect(photo.headers.get('cache-control')).toContain('private');
    const bytes = Buffer.from(await photo.arrayBuffer());
    expect(bytes.includes(Buffer.from('GPS'))).toBe(false);

    const admin = await (await send('/admin')).text();
    expect(admin).toContain(`src="${src.replaceAll('&', '&amp;')}"`);
  });

  it('serves photos only to people signed in here', async () => {
    const { send, upload } = await signedInAdmin();
    await upload(PHOTO);
    const outsider = await send('/account/photos/priya', {}, false);
    expect(outsider.headers.get('content-type') ?? '').not.toContain('image/');
  });

  it('refuses a file that is not a small JPEG, saying what to choose', async () => {
    const { send, upload } = await signedInAdmin();
    const refused = await upload(
      new TextEncoder().encode('<svg onload=alert(1)>'),
      'image/svg+xml',
    );
    expect(refused.headers.get('location')).toContain('error=photo-format');
    const page = await (await send('/account')).text();
    expect(page).not.toContain('<img class="avatar');
  });

  it('offers nothing when photos are turned off, and takes none', async () => {
    const { send, upload } = await signedInAdmin(false);
    const page = await (await send('/account')).text();
    expect(page).toContain('<h2 id="name">Your name</h2>');
    expect(page).not.toContain('name="photo"');
    expect((await upload(PHOTO)).status).toBe(404);
    expect((await send('/account/photos/priya')).status).toBe(404);
  });

  it('lets the member remove it, and the administrator take it down', async () => {
    const { send, token, upload } = await signedInAdmin();
    await upload(PHOTO);
    const removed = await send('/admin/members/priya/photo/remove', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ form: await token('/admin') }).toString(),
    });
    expect(removed.headers.get('location')).toContain('done=photo-removed');
    expect((await send('/account/photos/priya')).status).toBe(404);

    await upload(PHOTO);
    await send('/account/photo/remove', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ form: await token('/account') }).toString(),
    });
    expect((await send('/account/photos/priya')).status).toBe(404);
  });
});
