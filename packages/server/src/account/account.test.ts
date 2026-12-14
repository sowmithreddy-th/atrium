import type { PersonId } from '@clonaar/core';
import { type ClonaarMemory, challengeOf, createClonaarMemory, type Placer } from '@clonaar/core';
import { SqliteStore } from '@clonaar/store-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { PAGE_SCRIPT } from '../page-script.js';
import { PASSWORD_SCRIPT } from '../password-script.js';

const ADMIN = 'a'.repeat(40);
const BASE = 'http://localhost';

const placer: Placer = {
  async placeMany(statements) {
    return statements.map((text) => {
      if (text.includes('PIN')) {
        return { placement: 'never_store', reasons: [{ kind: 'never_store' }] };
      }
      if (text.includes('health')) {
        return {
          placement: 'private',
          reasons: [{ kind: 'sensitive_category', category: 'health' }],
        };
      }
      return { placement: 'shared', reasons: [] };
    });
  },
};

let store: SqliteStore;
let clonaar: ClonaarMemory;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  store = await SqliteStore.open(':memory:');
  clonaar = createClonaarMemory({ store, placer, serverName: 'home.example' });
  app = createApp({ clonaar, adminToken: ADMIN });
});

afterEach(() => store.close());

/** A browser: keeps its cookie, and sends forms the way a browser does from this site. */
class Browser {
  cookie = '';

  constructor(
    private readonly target: ReturnType<typeof createApp> = app,
    private readonly base = BASE,
  ) {}

  async get(path: string) {
    return this.send(path, { method: 'GET' });
  }

  async post(path: string, fields: Record<string, string>, site = 'same-origin') {
    return this.send(path, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': site },
      body: new URLSearchParams(fields).toString(),
    });
  }

  /** Posts a form found on the current page, with its hidden form token. */
  async submit(path: string, fields: Record<string, string> = {}) {
    const page = await (await this.get('/account')).text();
    const form = /name="form" value="([^"]+)"/.exec(page)?.[1] ?? '';
    return this.post(path, { form, ...fields });
  }

  async page() {
    return (await this.get('/account')).text();
  }

  /** Sends a file from the import form, with the page's form token, as a browser does. */
  async upload(path: string, file: string, name = 'memories.json', accept?: string) {
    const page = await (await this.get('/account')).text();
    const body = new FormData();
    body.set('form', /name="form" value="([^"]+)"/.exec(page)?.[1] ?? '');
    body.set('file', new File([file], name, { type: 'application/json' }));
    const headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' };
    if (accept) {
      headers.accept = accept;
    }
    return this.send(path, { method: 'POST', headers, body });
  }

  private async send(path: string, init: RequestInit) {
    const headers = new Headers(init.headers);
    if (this.cookie) {
      headers.set('cookie', this.cookie);
    }
    const response = await this.target.request(`${this.base}${path}`, { ...init, headers });
    const set = response.headers.get('set-cookie');
    if (set) {
      const [pair = ''] = set.split(';');
      this.cookie = pair.endsWith('=') ? '' : pair;
    }
    return response;
  }
}

async function addMember(handle: string) {
  await clonaar.addMember({ handle, displayName: handle === 'mom' ? 'Mom' : handle });
  return clonaar.issueToken(`${handle}@home.example`);
}

async function signedIn(handle: string) {
  const browser = new Browser();
  const response = await browser.post('/account/sign-in', { key: await addMember(handle) });
  expect(response.status).toBe(303);
  return browser;
}

describe('signing in', () => {
  it('sends visitors without a session to the sign-in page', async () => {
    const browser = new Browser();

    expect((await browser.get('/')).headers.get('location')).toBe('/account');
    const response = await browser.get('/account');
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/account/sign-in');

    const page = await browser.get('/account/sign-in');
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('Sign in to Clonaar Memory');
  });

  it('refuses a wrong key and sets no cookie', async () => {
    await addMember('mom');
    const browser = new Browser();

    const response = await browser.post('/account/sign-in', { key: 'atr_wrong' });

    expect(response.status).toBe(401);
    expect(await response.text()).toContain('That access key is not valid');
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('keeps a session cookie the page cannot read, never the key', async () => {
    const key = await addMember('mom');
    const browser = new Browser();

    const response = await browser.post('/account/sign-in', { key: ` ${key} ` });

    expect(response.headers.get('location')).toBe('/account');
    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^clonaar-session=ats_/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).not.toContain(key);
    expect(await browser.page()).toContain('<h1>Mom</h1>');
  });

  it('keeps a browser signed in from when Clonaar Memory was called Atrium', async () => {
    const key = await addMember('mom');
    const browser = new Browser();
    await browser.post('/account/sign-in', { key });
    browser.cookie = browser.cookie.replace(/^clonaar-session=/, 'atrium-session=');

    expect(browser.cookie).toMatch(/^atrium-session=ats_/);
    expect(await browser.page()).toContain('<h1>Mom</h1>');
  });

  it('uses a Secure __Host- cookie when the server is on HTTPS', async () => {
    const key = await addMember('mom');
    const secureApp = createApp({
      clonaar,
      adminToken: ADMIN,
      publicUrl: 'https://clonaar.example',
    });
    const browser = new Browser(secureApp, 'https://clonaar.example');

    const response = await browser.post('/account/sign-in', { key });

    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^__Host-clonaar-session=ats_/);
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('Path=/');
    expect(await browser.page()).toContain('<h1>Mom</h1>');
  });

  it('keeps a Secure cookie behind a proxy, and a plain one on another address', async () => {
    const key = await addMember('mom');
    const secureApp = createApp({
      clonaar,
      adminToken: ADMIN,
      publicUrl: 'https://clonaar.example',
    });

    // A proxy that ends TLS forwards plain HTTP for the public address.
    const proxied = await new Browser(secureApp, 'http://clonaar.example').post(
      '/account/sign-in',
      {
        key,
      },
    );
    expect(proxied.headers.get('set-cookie')).toMatch(/^__Host-clonaar-session=/);
    // The same server reached on localhost keeps working, with a plain cookie.
    const local = new Browser(secureApp, 'http://localhost:8080');
    const response = await local.post('/account/sign-in', { key });
    expect(response.headers.get('set-cookie')).toMatch(/^clonaar-session=/);
    expect(await local.page()).toContain('<h1>Mom</h1>');
  });

  it('skips the sign-in page for a member already signed in', async () => {
    const browser = await signedIn('mom');

    expect((await browser.get('/account/sign-in')).headers.get('location')).toBe('/account');
  });

  it('signs out, and the old cookie no longer opens the page', async () => {
    const browser = await signedIn('mom');
    const old = browser.cookie;

    const response = await browser.submit('/account/sign-out');

    expect(response.headers.get('location')).toBe('/account/sign-in');
    browser.cookie = old;
    expect((await browser.get('/account')).headers.get('location')).toBe('/account/sign-in');
  });

  it('ends web sessions when the administrator signs the member out everywhere', async () => {
    const browser = await signedIn('mom');

    await clonaar.revokeTokens('mom@home.example');

    expect((await browser.get('/account')).headers.get('location')).toBe('/account/sign-in');
  });
});

describe('the page', () => {
  it('lets everyone here read each other at once, and asks first only for who chose it', async () => {
    const mom = await signedIn('mom');
    const ravi = await signedIn('ravi');
    const people = (page: string) =>
      page.slice(page.indexOf('id="people"'), page.indexOf('id="reads"'));
    // One row per person: the <li> holding their address.
    const row = (page: string, id: string) => {
      const list = page.slice(page.indexOf('People on this server'));
      const at = list.indexOf(`<span class="meta">${id}</span>`);
      return at < 0 ? '' : list.slice(list.lastIndexOf('<li>', at), list.indexOf('</li>', at));
    };

    // Nothing to do: both can read each other's shared memories from the start.
    const before = people(await mom.page());
    expect(before).toContain('name="readers" value="everyone" checked');
    expect(before).toContain('People on this server');
    expect(row(before, 'ravi@home.example')).toContain('Reads you · you can ask about them');
    expect(row(before, 'ravi@home.example')).not.toContain('Ask to read');

    // The switch lists who reads you now, ticked, to keep (on Mom's page, Ravi).
    expect(before).toContain('Keep these people reading you');
    expect(before).toMatch(/name="keep:ravi@home\.example" value="1" checked/);
    // Ravi chooses to approve his readers, keeping nobody: Mom now asks first, and Ravi chooses.
    const chose = await ravi.submit('/account/readers', { readers: 'approved', choosing: '1' });
    expect(chose.headers.get('location')).toBe('/account?done=readers-approved#people');
    // Picking Everyone again says what will change before Save, so the choice visibly does something.
    const ravisPage = await ravi.page();
    expect(ravisPage).toContain('class="change to-everyone"');
    expect(ravisPage).not.toContain('fieldset class="keep"');
    const asking = people(await mom.page());
    expect(row(asking, 'ravi@home.example')).toContain('they approve who reads them');
    expect(row(asking, 'ravi@home.example')).toContain('name="person" value="ravi@home.example"');

    await mom.submit('/account/people/request', { person: 'ravi@home.example' });
    expect(people(await mom.page())).toContain('Withdraw request');
    const ravis = people(await ravi.page());
    expect(row(ravis, 'mom@home.example')).toContain('Asks to read you');
    expect(row(ravis, 'mom@home.example')).toContain('Approve');
    // Whoever is asking comes first in the list.
    expect(ravis.indexOf('Asks to read you')).toBeLessThan(
      ravis.indexOf('<li>', ravis.indexOf('People on this server')) + 400,
    );
    await ravi.submit('/account/people/mom%40home.example/approve');
    const after = people(await mom.page());
    expect(row(after, 'ravi@home.example')).toContain('you can ask about them');
    expect(row(after, 'ravi@home.example')).not.toContain('Ask to read');
    expect(
      (await ravi.submit('/account/readers', { readers: 'nobody' })).headers.get('location'),
    ).toBe('/account?error=invalid#people');
  });

  it('puts a copy button beside every address and set of words to paste', async () => {
    app = createApp({ clonaar, adminToken: ADMIN, publicUrl: 'https://clonaar.example.com' });
    const mom = new Browser(app, 'https://clonaar.example.com');
    await mom.post('/account/sign-in', { key: await addMember('mom') });
    const page = await mom.page();

    for (const id of ['chatgpt', 'claude', 'gemini', 'perplexity']) {
      expect(page).toContain(`data-copy="connector-${id}"`);
      expect(page).toContain(`data-copy="standing-${id}"`);
    }
    // Connecting comes first: it is how facts reach Clonaar Memory.
    expect(page.indexOf('id="assistants"')).toBeLessThan(page.indexOf('id="add"'));
  });

  it('runs only its own script, keeps forms on this server and is never cached', async () => {
    const browser = await signedIn('mom');

    const response = await browser.get('/account');
    const csp = response.headers.get('content-security-policy') ?? '';
    const html = await response.text();

    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    const nonce = /script-src 'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeDefined();
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).toContain(`<script nonce="${nonce}">${PAGE_SCRIPT}${PASSWORD_SCRIPT}</script>`);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('walks a new member through getting started, and lets them hide it', async () => {
    const mom = await signedIn('mom');
    const fresh = await mom.page();
    expect(fresh).toContain('<h2 id="start">Get started</h2>');
    // Signing in with a key counts as having connected one.
    expect(fresh).toContain('1 of 2 done');
    expect(fresh).toContain('href="#add">Add facts</a>');
    expect(fresh).not.toContain('Invite your people');
    // There is no one to approve: being on the same server is enough.
    expect(fresh).not.toContain('Connect with someone');

    const hidden = await mom.submit('/account/guide/hide');
    expect(hidden.headers.get('location')).toBe('/account?done=guide-hidden#start');
    const after = await (await mom.get('/account?done=guide-hidden')).text();
    expect(after).not.toContain('Get started');
    expect(after).toContain('The getting-started steps are hidden.');
  });

  it('says what to try next once every step is done, until it is hidden', async () => {
    const mom = await signedIn('mom');
    await mom.submit('/account/memories', { statements: 'Loves gardening' });
    const done = await mom.page();
    expect(done).toContain('<h2 id="start">You are set up</h2>');
    expect(done).toContain('2 of 2 done');
    expect(done).toContain('ask your assistant about someone here');
    expect(done).not.toContain('class="guide-steps"');

    await mom.submit('/account/guide/hide');
    expect(await mom.page()).not.toContain('id="start"');
  });

  it('asks an administrator to invite people first', async () => {
    await clonaar.addMember({ handle: 'boss', displayName: 'Boss', admin: true });
    const boss = new Browser();
    await boss.post('/account/sign-in', {
      key: await clonaar.issueToken('boss@home.example' as never),
    });
    const page = await boss.page();
    expect(page).toContain('Invite your people');
    expect(page).toContain('1 of 3 done');
    await addMember('mom');
    expect(await boss.page()).toContain('2 of 3 done');
  });

  it('sums up the page at the top and links to each part', async () => {
    const mom = await signedIn('mom');
    await mom.submit('/account/memories', {
      statements: 'Loves gardening\nSees a doctor about her health',
    });
    await clonaar.setReaders('mom@home.example', 'approved');
    await signedIn('ravi').then((ravi) =>
      ravi.submit('/account/people/request', { person: 'mom' }),
    );
    const page = await mom.page();
    expect(page).toMatch(
      /class="tile-value">2<\/span><span class="tile-label">Memories<\/span><span class="tile-detail">1 shared · 1 private/,
    );
    expect(page).toMatch(
      /class="tile alert-tile" href="#people"><span class="tile-value">1<\/span><span class="tile-label">Person asking/,
    );
    for (const id of ['add', 'questions', 'memories', 'people', 'reads', 'assistants', 'name']) {
      expect(page).toContain(`href="#${id}"`);
      expect(page).toContain(`id="${id}"`);
    }
    // Name, password and blocks sit under one Settings link, each still a part of its own.
    expect(page).toContain('href="#name">Settings</a>');
    for (const id of ['password', 'blocked']) {
      expect(page).toContain(`id="${id}"`);
    }
    expect(page).toContain('<div class="brand">');
  });

  it('adds memories and says how each was placed', async () => {
    const browser = await signedIn('mom');

    const response = await browser.submit('/account/memories', {
      statements: 'Loves gardening\r\n\r\nSees a doctor about her health\nMy PIN is 4821',
    });

    expect(response.headers.get('location')).toBe('/account?saved=1.1.1.0#add');
    const page = await browser.get(response.headers.get('location') ?? '');
    const html = await page.text();
    expect(html).toContain('Saved: 1 shared, 1 kept private, 1 not saved');
    expect(html).toContain('Loves gardening');
    expect(html).toContain('It is about health, which is kept private.');
    expect(html).not.toContain('4821');

    // Saying it again adds nothing, and the page says so.
    const again = await browser.submit('/account/memories', { statements: 'loves gardening' });
    expect(again.headers.get('location')).toBe('/account?saved=0.0.0.1#add');
    expect(await (await browser.get('/account?saved=0.0.0.1')).text()).toContain(
      'Nothing new: that is already saved.',
    );
  });

  it('sets a changed fact aside under Replaced, and restores it', async () => {
    const browser = await signedIn('mom');
    const [old] = await clonaar.remember('mom@home.example' as PersonId, ['Lives in Pune']);
    const [now] = await clonaar.remember('mom@home.example' as PersonId, ['Moved to Delhi']);
    const oldId = old?.status === 'stored' ? old.memory.id : '';
    const newId = now?.status === 'stored' ? now.memory.id : '';
    await store.setReplaced(oldId, { by: newId, at: new Date('2026-12-10T10:00:00Z') });

    const page = await (await browser.get('/account?saved=1.0.0.0.1')).text();
    expect(page).toContain(
      'Saved: 1 shared. One changes what you saved before, so the earlier fact is now under Replaced in Your memories, where you can restore it.',
    );
    const aside = page.slice(page.indexOf('id="replaced"'));
    expect(page.indexOf('id="replaced"')).toBeGreaterThan(0);
    expect(aside).toContain('<summary>Replaced (1)</summary>');
    expect(aside).toContain('Replaced by “Moved to Delhi”');
    expect(page.slice(0, page.indexOf('id="replaced"'))).not.toContain('Lives in Pune');

    const restored = await browser.submit(`/account/memories/${oldId}/restore`);
    expect(restored.headers.get('location')).toBe('/account?done=memory-restored#memories');
    const after = await browser.page();
    expect(after).not.toContain('id="replaced"');
    expect(after).toContain('Lives in Pune');
  });

  it('asks one question at a time: save or skip brings the next one not answered', async () => {
    const browser = await signedIn('mom');
    const section = (page: string) =>
      page.slice(page.indexOf('id="questions"'), page.indexOf('id="memories"'));
    const first = section(await browser.page());
    expect(first).toContain('id="questions">Questions for you</h2>');
    expect(first).toContain('20 questions');
    expect(first).toContain('What food do you love — and what won&#39;t you eat?');
    // Only one question's answer box is on the page.
    expect(first.match(/action="\/account\/questions\//g)).toHaveLength(1);

    // Skip asks the next one, and nothing is saved.
    const skipped = section(await (await browser.get('/account?after=food_love_avoid')).text());
    expect(skipped).not.toContain('What food do you love');
    expect(skipped).toContain('What would you rather not be given');
    expect(await clonaar.listMemories('mom@home.example')).toHaveLength(0);

    // Saving returns to the questions, asking the one after it.
    const saved = await browser.submit('/account/questions/never_gift', {
      answer: 'Scented candles, I have a cupboard full',
    });
    expect(saved.headers.get('location')).toBe('/account?saved=1.0.0&after=never_gift#questions');
    const after = section(await (await browser.get(saved.headers.get('location') ?? '')).text());
    expect(after).toContain('Saved. Next question:');
    expect(after).toContain('1 of 20 answered');
    expect(after).not.toContain('<p class="question-text">What would you rather not be given');
    expect((await clonaar.listMemories('mom@home.example')).map((m) => m.text)).toEqual([
      'What would you rather not be given — or already have too much of? Scented candles, I have a cupboard full',
    ]);
    // The answer waits folded below, says where it went, and its button returns here.
    expect(after).toContain('<summary>Your answers (1)</summary>');
    expect(after).toContain('Scented candles, I have a cupboard full');
    expect(after).toContain(
      '<strong>Shared</strong>: the people who can read you can see this answer.',
    );
    const [memory] = await clonaar.listMemories('mom@home.example');
    const moved = await browser.submit(`/account/memories/${memory?.id}/placement`, {
      placement: 'private',
      section: 'questions',
    });
    expect(moved.headers.get('location')).toBe('/account?done=memory-private#questions');
    expect(section(await browser.page())).toContain('<strong>Private</strong>: You chose this.');
  });

  it('changes an answer from the list, keeps a reason, and refuses what is never stored', async () => {
    const browser = await signedIn('mom');
    const first = await browser.submit('/account/questions/pick_gift_kind', {
      answer: 'An experience',
      reason: 'I have enough things',
    });
    expect(first.headers.get('location')).toBe(
      '/account?saved=1.0.0&after=pick_gift_kind#questions',
    );
    const page = await browser.page();
    expect(page).toContain('An experience, because I have enough things');
    expect(page).toContain('href="/account?q=pick_gift_kind#questions">Change</a>');

    // "Change" asks that question again, with the answer filled in and Back instead of Skip.
    const change = await (await browser.get('/account?q=pick_gift_kind')).text();
    expect(change).toContain('value="An experience" required checked');
    expect(change).toContain('<a class="skip" href="/account?q=#questions">Back</a>');
    await browser.submit('/account/questions/pick_gift_kind', { answer: 'A surprise' });
    expect((await clonaar.listMemories('mom@home.example')).map((m) => m.text)).toEqual([
      'The best gift for you — something useful, an experience, or a surprise? A surprise',
    ]);

    const refused = await browser.submit('/account/questions/rule_of_thumb', {
      answer: 'My PIN opens everything',
    });
    expect(refused.headers.get('location')).toBe(
      '/account?saved=0.0.1&after=rule_of_thumb#questions',
    );
    expect(await (await browser.get(refused.headers.get('location') ?? '')).text()).toContain(
      'That answer was not saved: it held something Clonaar Memory never keeps',
    );
    const missing = await browser.submit('/account/questions/nope', { answer: 'x' });
    expect(missing.headers.get('location')).toBe('/account?error=not_found#questions');
  });

  it('says so when every question is answered, and a last one cannot be skipped', async () => {
    const browser = await signedIn('mom');
    const { QUESTIONS } = await import('@clonaar/core');
    const [last, ...rest] = [...QUESTIONS].reverse();
    for (const question of rest) {
      await browser.submit(`/account/questions/${question.id}`, {
        answer: question.options?.[0] ?? 'Something ordinary',
      });
    }
    const one = await browser.page();
    expect(one).toContain(`<p class="question-text">${last?.text.replace("'", '&#39;')}`);
    expect(one).toContain('The last one left');
    await browser.submit(`/account/questions/${last?.id}`, {
      answer: last?.options?.[0] ?? 'Something ordinary',
    });
    const all = await browser.page();
    expect(all).toContain('You have answered every question.');
    expect(all).toContain('All 20 answered');
  });

  it('downloads every memory with its placement, and only the member’s own', async () => {
    const mom = await signedIn('mom');
    await mom.submit('/account/memories', {
      statements: 'Loves gardening\nSees a doctor about her health',
    });
    const ravi = await signedIn('ravi');
    await ravi.submit('/account/memories', { statements: 'Plays chess' });

    const response = await mom.get('/account/export');

    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('content-disposition')).toMatch(
      /^attachment; filename="clonaar-memory-mom-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    const file = (await response.json()) as {
      format: string;
      version: number;
      member: { id: string };
      memories: { text: string; placement: string; placedBy: string }[];
    };
    expect(file).toMatchObject({ format: 'clonaar-memories', version: 2 });
    expect(file.member.id).toBe('mom@home.example');
    expect(file.memories.map((memory) => [memory.text, memory.placement]).sort()).toEqual([
      ['Loves gardening', 'shared'],
      ['Sees a doctor about her health', 'private'],
    ]);
    expect((await new Browser().get('/account/export')).status).not.toBe(200);
  });

  it('downloads the same memories as text, to paste into any assistant', async () => {
    const mom = await signedIn('mom');
    await mom.submit('/account/memories', {
      statements: 'Loves gardening\nSees a doctor about her health',
    });

    const response = await mom.get('/account/export?as=text');

    expect(response.headers.get('content-type')).toContain('text/plain');
    expect(response.headers.get('content-disposition')).toMatch(/\.txt"$/);
    const text = await response.text();
    expect(text).toContain('Shared with the people who may read them:\n- Loves gardening\n');
    expect(text).toContain('Private:\n- Sees a doctor about her health\n');
  });

  it('imports a memories file from another server, checking every memory again', async () => {
    const mom = await signedIn('mom');
    await mom.submit('/account/memories', { statements: 'Loves gardening' });
    const file = JSON.stringify({
      format: 'clonaar-memories',
      version: 2,
      exportedAt: '2026-12-01T00:00:00Z',
      member: { id: 'mom@elsewhere.example', name: 'Mom' },
      memories: [
        { text: 'Loves gardening', placement: 'shared', placedBy: 'filter' },
        { text: 'Plays chess', placement: 'shared', placedBy: 'filter' },
        { text: 'Sees a doctor about her health', placement: 'shared', placedBy: 'filter' },
        { text: 'Her PIN is 1234', placement: 'shared', placedBy: 'owner' },
        { text: 'Likes quiet mornings', placement: 'private', placedBy: 'filter' },
      ],
    });

    const response = await mom.upload('/account/import', file);

    expect(response.headers.get('location')).toBe('/account?imported=1.2.1.1#memories');
    const page = await (await mom.get(response.headers.get('location') ?? '')).text();
    expect(page).toContain('Imported: 1 shared, 2 kept private, 1 not saved');
    expect(page).toContain('1 already here.');
    const kept = await clonaar.listMemories('mom@home.example' as never);
    expect(kept.map((memory) => [memory.text, memory.placement]).sort()).toEqual([
      ['Likes quiet mornings', 'private'],
      ['Loves gardening', 'shared'],
      ['Plays chess', 'shared'],
      ['Sees a doctor about her health', 'private'],
    ]);
  });

  it('takes a long file in parts from the page’s script, each answered as data', async () => {
    const mom = await signedIn('mom');
    const page = await mom.get('/account');
    // The page may send requests back to this server, and the form says how many memories a part holds.
    expect(page.headers.get('content-security-policy')).toContain("connect-src 'self'");
    const html = await page.text();
    // Without it, every button that updates the page in place waited on "One moment…" for ever.
    expect(html).toContain('data-swap=');
    expect(html).toContain('data-import-parts="50"');
    expect(html).toContain('data-import-progress');

    const part = (texts: string[]) =>
      JSON.stringify({
        format: 'clonaar-memories',
        version: 2,
        memories: texts.map((text) => ({ text, placement: 'shared', placedBy: 'filter' })),
      });
    const first = await mom.upload(
      '/account/import',
      part(['Plays chess', 'Likes quiet mornings']),
      'part.json',
      'application/json',
    );
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ shared: 2, private: 0, refused: 0, alreadyThere: 0 });
    // A later part sees what earlier ones added.
    const second = await mom.upload(
      '/account/import',
      part(['Plays chess', 'Grows tomatoes']),
      'part.json',
      'application/json',
    );
    expect(await second.json()).toEqual({ shared: 1, private: 0, refused: 0, alreadyThere: 1 });
    // A part that cannot be read says why, in the page's own words.
    const broken = await mom.upload('/account/import', 'not json', 'part.json', 'application/json');
    expect(broken.status).toBe(400);
    expect(await broken.json()).toMatchObject({
      problem: 'import-unreadable',
      message: expect.stringContaining('not a memories file'),
    });
  });

  it('shows the newest few of each kind, and all of them on their own page', async () => {
    const mom = await signedIn('mom');
    const facts = Array.from({ length: 7 }, (_, i) => `Fact number ${i + 1}`);
    await clonaar.remember('mom@home.example', facts);

    const page = await mom.page();
    const section = page.slice(page.indexOf('id="memories"'), page.indexOf('id="people"'));
    expect(section).toContain('Fact number 7');
    expect(section).toContain('Fact number 3');
    expect(section).not.toContain('Fact number 2');
    expect(section).toContain('href="/account/memories/shared">See all 7 shared memories');
    expect(section).not.toContain('/account/memories/private');

    const all = await (await mom.get('/account/memories/shared')).text();
    for (const fact of facts) {
      expect(all).toContain(fact);
    }
    expect(all).toContain('7 in all, newest first.');
  });

  it('searches every word, in any order, and its buttons come back to the search', async () => {
    const mom = await signedIn('mom');
    await clonaar.remember('mom@home.example', [
      'Loves Agatha Christie novels',
      'Reads novels by the sea',
      'Grows tomatoes',
    ]);

    const found = await (await mom.get('/account/memories/shared?q=novels%20christie')).text();
    expect(found).toContain('1 of 3 match “novels christie”');
    expect(found).toContain('Loves Agatha Christie novels');
    expect(found).not.toContain('Grows tomatoes');
    expect(found).not.toContain('Reads novels by the sea');

    const id = (await clonaar.listMemories('mom@home.example')).find((m) =>
      m.text.startsWith('Loves Agatha'),
    )?.id;
    const moved = await mom.submit(`/account/memories/${encodeURIComponent(id ?? '')}/placement`, {
      placement: 'private',
      back: '/account/memories/shared?q=novels+christie',
    });
    expect(moved.headers.get('location')).toBe(
      '/account/memories/shared?q=novels+christie&done=memory-private',
    );
    const after = await (await mom.get(moved.headers.get('location') ?? '')).text();
    expect(after).toContain('Made private');
    expect(after).toContain('Nothing matches.');
  });

  it('sends a button back only to a memories page, whatever the form says', async () => {
    const mom = await signedIn('mom');
    await clonaar.remember('mom@home.example', ['Grows tomatoes']);
    const id = (await clonaar.listMemories('mom@home.example'))[0]?.id ?? '';
    const path = `/account/memories/${encodeURIComponent(id)}/placement`;

    for (const back of [
      'https://elsewhere.example/',
      '//elsewhere.example',
      '/admin',
      '/account/memories/other',
    ]) {
      const response = await mom.submit(path, { placement: 'shared', back });
      expect(response.headers.get('location')).toBe('/account?done=memory-shared#memories');
    }
    const odd = await mom.submit(path, {
      placement: 'shared',
      back: '/account/memories/shared?page=2&next=https://x',
    });
    expect(odd.headers.get('location')).toBe('/account/memories/shared?page=2&done=memory-shared');
    expect((await mom.get('/account/memories/everything')).headers.get('location')).toBe(
      '/account#memories',
    );
  });

  it('shows a long list a page at a time', async () => {
    const mom = await signedIn('mom');
    await clonaar.remember(
      'mom@home.example',
      Array.from({ length: 50 }, (_, i) => `Older fact ${i}`),
    );
    await clonaar.remember(
      'mom@home.example',
      Array.from({ length: 50 }, (_, i) => `Middle fact ${i}`),
    );
    await clonaar.remember(
      'mom@home.example',
      Array.from({ length: 20 }, (_, i) => `Newest fact ${i}`),
    );

    const first = await (await mom.get('/account/memories/shared')).text();
    expect(first).toContain('Page 1 of 2');
    expect(first).toContain('href="/account/memories/shared?page=2">Older');
    const second = await (await mom.get('/account/memories/shared?page=2')).text();
    expect(second.match(/<li>/g)?.length).toBe(20);
    expect(second).toContain('href="/account/memories/shared">Newer');
    expect(await (await mom.get('/account/memories/shared?page=99')).text()).toContain(
      'Page 2 of 2',
    );
  });

  it('lets a member delete their own account with their password, but not the only administrator', async () => {
    const password = (id: string) => `pk1:${'k'.repeat(43)}:${id}`;
    await clonaar.addMember({ handle: 'boss', displayName: 'Boss', admin: true });
    await clonaar.accounts.setPassword(
      'boss@home.example' as PersonId,
      password('boss@home.example'),
    );
    const ben = await signedIn('ben');
    await clonaar.accounts.setPassword(
      'ben@home.example' as PersonId,
      password('ben@home.example'),
    );
    const page = await ben.page();
    expect(page).toContain('Delete your account');
    expect(page).toContain('You leave this server.');

    const wrong = await ben.submit('/account/delete', {
      password: password('someone@home.example'),
    });
    expect(wrong.headers.get('location')).toBe(
      '/account?error=delete-wrong-password#delete-account',
    );
    const right = await ben.submit('/account/delete', { password: password('ben@home.example') });
    expect(right.headers.get('location')).toBe('/account/sign-in?done=deleted');
    expect((await clonaar.listMembers()).map((m) => m.id)).not.toContain('ben@home.example');

    const boss = new Browser();
    await boss.post('/account/sign-in', { key: await clonaar.issueToken('boss@home.example') });
    const only = await boss.submit('/account/delete', { password: password('boss@home.example') });
    expect(only.headers.get('location')).toBe('/account?error=delete-only-admin#delete-account');
    expect((await clonaar.listMembers()).map((m) => m.id)).toContain('boss@home.example');
  });

  it('shows the first people of a long list, and all of them on their own page', async () => {
    const mom = await signedIn('mom');
    for (const handle of ['ann', 'ben', 'cal', 'dee', 'eve', 'fay', 'gus']) {
      await clonaar.addMember({ handle, displayName: handle });
    }

    const page = await mom.page();
    const people = page.slice(page.indexOf('id="people"'), page.indexOf('id="reads"'));
    expect(people).toContain('<a href="/account/people">See all 7 people</a>');

    const all = await (await mom.get('/account/people')).text();
    expect(all).toContain('7 people on this server.');
    expect(all).toContain('gus');
  });

  it('moves memories between two servers through the page', async () => {
    const mom = await signedIn('mom');
    await mom.submit('/account/memories', {
      statements: 'Loves gardening\nSees a doctor about her health',
    });
    const file = await (await mom.get('/account/export')).text();

    const otherStore = await SqliteStore.open(':memory:');
    try {
      const other = createClonaarMemory({ store: otherStore, placer, serverName: 'away.example' });
      await other.addMember({ handle: 'mom', displayName: 'Mom' });
      const away = new Browser(createApp({ clonaar: other, adminToken: ADMIN }));
      await away.post('/account/sign-in', { key: await other.issueToken('mom@away.example') });

      const response = await away.upload('/account/import', file);

      expect(response.headers.get('location')).toBe('/account?imported=1.1.0.0#memories');
      expect((await other.listMemories('mom@away.example' as never)).length).toBe(2);
    } finally {
      otherStore.close();
    }
  });

  it('says plainly when a file cannot be imported, and imports nothing', async () => {
    const mom = await signedIn('mom');

    const notJson = await mom.upload('/account/import', 'Loves gardening');
    const newer = await mom.upload(
      '/account/import',
      JSON.stringify({ format: 'clonaar-memories', version: 99, memories: [] }),
    );
    const damaged = await mom.upload(
      '/account/import',
      JSON.stringify({
        format: 'clonaar-memories',
        version: 2,
        memories: [{ placement: 'shared' }],
      }),
    );

    expect(notJson.headers.get('location')).toBe('/account?error=import-unreadable#memories');
    expect(newer.headers.get('location')).toBe('/account?error=import-newer#memories');
    expect(damaged.headers.get('location')).toBe('/account?error=import-unreadable#memories');
    const page = await (await mom.get(notJson.headers.get('location') ?? '')).text();
    expect(page).toContain('That is not a memories file');
    expect(await clonaar.listMemories('mom@home.example' as never)).toEqual([]);
  });

  it('refuses an import without the page’s form token', async () => {
    const mom = await signedIn('mom');
    const body = new FormData();
    body.set('file', new File(['{}'], 'memories.json'));

    const response = await app.request(`${BASE}/account/import`, {
      method: 'POST',
      headers: { cookie: mom.cookie, 'sec-fetch-site': 'same-origin' },
      body,
    });

    expect(response.headers.get('location')).toBe('/account?error=expired#memories');
  });

  it('shows what members wrote as text, never as markup', async () => {
    const browser = await signedIn('mom');

    await browser.submit('/account/memories', { statements: '<img src=x onerror=alert(1)>' });

    const html = await browser.page();
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img');
  });

  it('moves a memory and deletes it', async () => {
    const browser = await signedIn('mom');
    await browser.submit('/account/memories', { statements: 'Loves gardening' });
    const [memory] = await clonaar.listMemories('mom@home.example');
    const id = memory?.id ?? '';

    const moved = await browser.submit(`/account/memories/${id}/placement`, {
      placement: 'private',
    });
    expect(moved.headers.get('location')).toBe('/account?done=memory-private#memories');
    expect((await clonaar.listMemories('mom@home.example'))[0]?.placement).toBe('private');
    expect(await browser.page()).toContain('You chose this.');

    await browser.submit(`/account/memories/${id}/delete`);
    await expect(clonaar.listMemories('mom@home.example')).resolves.toEqual([]);
  });

  it('cannot touch another member’s memory', async () => {
    const mom = await signedIn('mom');
    const ravi = await signedIn('ravi');
    await mom.submit('/account/memories', { statements: 'Loves gardening' });
    const [memory] = await clonaar.listMemories('mom@home.example');

    const response = await ravi.submit(`/account/memories/${memory?.id}/delete`);

    expect(response.headers.get('location')).toMatch(/^\/account\?error=/);
    await expect(clonaar.listMemories('mom@home.example')).resolves.toHaveLength(1);
  });

  it('runs approvals end to end', async () => {
    const mom = await signedIn('mom');
    const ravi = await signedIn('ravi');
    await mom.submit('/account/memories', { statements: 'Loves gardening' });
    await mom.submit('/account/readers', { readers: 'approved' });

    await ravi.submit('/account/people/request', { person: 'mom' });
    expect(await mom.page()).toContain('ravi@home.example');
    await mom.submit('/account/people/ravi%40home.example/approve');
    expect((await clonaar.peopleToAsk('ravi@home.example')).map((m) => m.id)).toEqual([
      'mom@home.example',
    ]);
    await clonaar.ask('ravi@home.example', { about: 'mom' });
    expect(await mom.page()).toContain('<strong>1</strong> question answered from what you share');

    await ravi.submit('/account/people/mom%40home.example/leave');
    await expect(clonaar.accessOverview('ravi@home.example')).resolves.toMatchObject({
      reading: [],
    });

    await ravi.submit('/account/people/request', { person: 'mom' });
    await mom.submit('/account/people/ravi%40home.example/remove');
    await expect(clonaar.accessOverview('mom@home.example')).resolves.toMatchObject({
      requests: [],
    });
  });

  it('stops someone reading at once when they are removed after switching to approval', async () => {
    const mom = await signedIn('mom');
    await signedIn('ravi');
    await mom.submit('/account/memories', { statements: 'Loves gardening' });
    await expect(clonaar.ask('ravi@home.example', { about: 'mom' })).resolves.toMatchObject({
      memories: [{ text: 'Loves gardening' }],
    });

    // The page's own form: Ravi reads her now, so he is listed ticked, and kept.
    await mom.submit('/account/readers', {
      readers: 'approved',
      choosing: '1',
      'keep:ravi@home.example': '1',
    });
    await expect(clonaar.ask('ravi@home.example', { about: 'mom' })).resolves.toMatchObject({
      memories: [{ text: 'Loves gardening' }],
    });
    await mom.submit('/account/people/ravi%40home.example/remove');

    await expect(clonaar.ask('ravi@home.example', { about: 'mom' })).rejects.toMatchObject({
      code: 'not_available',
    });
    expect(await mom.page()).not.toContain('Reads you');
  });

  it('shows how many questions what a member shares answered, never who asked or what', async () => {
    const mom = await signedIn('mom');
    const ravi = await signedIn('ravi');
    await mom.submit('/account/memories', {
      statements: 'Loves gardening\nLoves crime novels\nHas a health check on Friday',
    });
    await ravi.submit('/account/people/request', { person: 'mom' });
    await mom.submit('/account/people/ravi%40home.example/approve');
    await clonaar.ask('ravi@home.example', { about: 'mom', question: 'a birthday present' });
    const novels = (await clonaar.listMemories('mom@home.example')).find(
      (memory) => memory.text === 'Loves crime novels',
    );
    await clonaar.forget('mom@home.example', novels?.id ?? '');

    const page = await mom.page();
    const reads = page.slice(page.indexOf('id="reads"'), page.indexOf('id="password"'));
    expect(reads).toContain('Your private memories are never sent.');
    expect(reads).toContain('<strong>1</strong> question answered from what you share');
    expect(reads).not.toContain('ravi');
    expect(reads).not.toContain('gardening');
    expect(reads).not.toContain('birthday');

    const theirs = await ravi.page();
    const ravisCount = theirs.slice(theirs.indexOf('id="reads"'), theirs.indexOf('id="password"'));
    expect(ravisCount).toContain('No one’s assistant has asked about you');
    expect(theirs).not.toContain('Never saw');
  });

  it('blocks and unblocks, and says when a person cannot be reached', async () => {
    const mom = await signedIn('mom');
    await signedIn('ravi');

    const missing = await mom.submit('/account/people/request', { person: 'nobody' });
    expect(missing.headers.get('location')).toBe('/account?error=not_available#people');
    expect(await (await mom.get('/account?error=not_available')).text()).toContain(
      'That person cannot be reached.',
    );

    // A name nobody has, and herself, each say why in plain words.
    const unknown = await mom.submit('/account/blocks', { person: 'nobody' });
    expect(unknown.headers.get('location')).toBe('/account?error=block-unknown#blocked');
    expect(await (await mom.get('/account?error=block-unknown')).text()).toContain(
      'There is no one with that username on this server.',
    );
    const self = await mom.submit('/account/blocks', { person: 'mom' });
    expect(self.headers.get('location')).toBe('/account?error=block-self#blocked');
    // The box suggests the people here as you type.
    expect(await mom.page()).toContain('<option value="ravi@home.example">');

    await mom.submit('/account/blocks', { person: 'ravi' });
    await expect(clonaar.listBlocks('mom@home.example')).resolves.toHaveLength(1);
    await mom.submit('/account/blocks/ravi%40home.example/remove');
    await expect(clonaar.listBlocks('mom@home.example')).resolves.toEqual([]);
  });

  it('lists connected assistants and disconnects them', async () => {
    const key = await addMember('mom');
    const mom = new Browser();
    await mom.post('/account/sign-in', { key });
    const verifier = 'v'.repeat(43);
    const request = await clonaar.connections.begin({
      clientId: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
      clientName: 'Claude',
      redirectUri: 'https://claude.ai/api/mcp/auth_callback',
      codeChallenge: challengeOf(verifier),
      resource: `${BASE}/mcp`,
    });
    const { code } = await clonaar.connections.approve(request, { key });
    await clonaar.connections.exchangeCode({
      code,
      clientId: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
      redirectUri: 'https://claude.ai/api/mcp/auth_callback',
      codeVerifier: verifier,
    });
    const [connection] = await clonaar.connections.list('mom@home.example');

    expect(await mom.page()).toContain('Claude');
    await mom.submit(`/account/assistants/${connection?.id}/remove`);
    await expect(clonaar.connections.list('mom@home.example')).resolves.toEqual([]);
  });

  it('gives each assistant its own steps', async () => {
    const offline = await (await signedIn('mom')).page();
    for (const name of ['ChatGPT', 'Claude', 'Gemini', 'Perplexity']) {
      expect(offline).toContain(`<summary class="plain">${name}<`);
    }
    // Clonaar Memory remembers people; coding tools are not offered.
    for (const name of ['Claude Code', 'Cursor', 'VS Code']) {
      expect(offline).not.toContain(name);
    }
    expect(offline).toContain('<summary>Using another app?</summary>');
    expect(offline).toContain('this server is not on the internet yet');
    expect(offline).not.toContain('/mcp');

    const publicUrl = 'https://clonaar.example.com';
    app = createApp({ clonaar, adminToken: ADMIN, publicUrl });
    const ravi = new Browser(app, publicUrl);
    await ravi.post('/account/sign-in', { key: await addMember('ravi') });
    const online = await ravi.page();
    expect(online).toContain('Add custom connector');
    expect(online).toContain('value="https://clonaar.example.com/mcp"');
    expect(online).not.toContain('not on the internet yet');
  });

  it('shows the key inside the steps for another app', async () => {
    const mom = await signedIn('mom');
    const steps = await (await mom.submit('/account/keys')).text();
    expect(steps).toContain('<h1>Connect another app</h1>');
    expect(steps).toContain('mcpServers');
    expect(steps).toContain('id="standing-other"');
    const key = /Bearer (atr_[\w-]+)/.exec(steps)?.[1] ?? '';
    await expect(clonaar.authenticate(key)).resolves.toBe('mom@home.example');
  });

  it('shows what each assistant saved, and where every memory came from', async () => {
    const mom = await signedIn('mom');
    await mom.submit('/account/keys');
    const quiet = await mom.page();
    expect(quiet).toContain('What your assistants saved');
    expect(quiet).toContain('Nothing in the last 14 days.');

    const MOM = 'mom@home.example' as never;
    await clonaar.remember(MOM, ['Loves jazz', 'Plays chess'], {
      kind: 'assistant',
      name: 'Cursor',
    });
    await clonaar.remember(MOM, ['Grows tomatoes'], { kind: 'assistant', name: 'Claude' });
    await mom.submit('/account/memories', { statements: 'Walks every morning' });
    const busy = await mom.page();
    expect(busy).toContain('3 memories in the last 14 days that you still keep.');
    expect(busy).toMatch(/Cursor<span class="meta">2 memories, the last on/);
    expect(busy).toMatch(/Claude<span class="meta">1 memory, the last on/);
    expect(busy).toMatch(/Loves jazz.*UTC<\/time> by Cursor/s);
    expect(busy).toMatch(/Walks every morning.*UTC<\/time> on this page/s);
    expect(busy.match(/class="bar /g)).toHaveLength(14);
  });

  it('offers the standing instructions in every assistant’s steps', async () => {
    app = createApp({ clonaar, adminToken: ADMIN, publicUrl: 'https://clonaar.example.com' });
    const mom = new Browser(app, 'https://clonaar.example.com');
    await mom.post('/account/sign-in', { key: await addMember('mom') });
    const page = await mom.page();
    for (const id of ['chatgpt', 'claude', 'gemini', 'perplexity']) {
      expect(page).toContain(`id="standing-${id}"`);
    }
    const another = await (await mom.submit('/account/keys')).text();
    expect(another).toContain('id="standing-other"');
    expect(another).toContain('save_memories');
  });

  it('shows only its own fixed messages, whatever the address says', async () => {
    const browser = await signedIn('mom');

    for (const query of ['error=toString', 'done=__proto__', 'done=<b>hi</b>', 'saved=1.2']) {
      const html = await (await browser.get(`/account?${query}`)).text();
      expect(html).not.toContain('role="alert"');
      expect(html).not.toContain('role="status"');
    }
  });
});

describe('forged forms', () => {
  it('refuses a form without the session’s form token', async () => {
    const browser = await signedIn('mom');

    const response = await browser.post('/account/memories', { statements: 'Loves gardening' });

    expect(response.headers.get('location')).toBe('/account?error=expired#add');
    await expect(clonaar.listMemories('mom@home.example')).resolves.toEqual([]);
  });

  it('refuses another session’s form token', async () => {
    const mom = await signedIn('mom');
    const momsOtherTab = new Browser();
    momsOtherTab.cookie = mom.cookie;
    const ravi = await signedIn('ravi');
    const ravisPage = await ravi.page();
    const ravisForm = /name="form" value="([^"]+)"/.exec(ravisPage)?.[1] ?? '';

    await momsOtherTab.post('/account/memories', { form: ravisForm, statements: 'Hacked' });

    await expect(clonaar.listMemories('mom@home.example')).resolves.toEqual([]);
  });

  it('refuses a form another site sent, even with the right token', async () => {
    const browser = await signedIn('mom');
    const page = await browser.page();
    const form = /name="form" value="([^"]+)"/.exec(page)?.[1] ?? '';

    const response = await browser.post(
      '/account/memories',
      { form, statements: 'Loves gardening' },
      'cross-site',
    );

    expect(response.status).toBe(403);
    await expect(clonaar.listMemories('mom@home.example')).resolves.toEqual([]);
  });

  it('refuses a sign-in another site sent', async () => {
    const key = await addMember('mom');
    const browser = new Browser();

    const response = await browser.post('/account/sign-in', { key }, 'cross-site');

    expect(response.status).toBe(403);
    expect(browser.cookie).toBe('');
  });

  it('does not sign out from a form without the token', async () => {
    const browser = await signedIn('mom');

    await browser.post('/account/sign-out', {});

    expect((await browser.get('/account')).status).toBe(200);
  });
});
