import type { PersonId, Placer } from '@clonaar/core';
import { SqliteStore } from '@clonaar/store-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { keyReminder } from './admin/pages.js';
import { DEFAULT_CLIENT_POLICY } from './app.js';
import { type Encryption, keyIn } from './encryption.js';
import { checkModel, describeModelError } from './model.js';
import { PAGE_SCRIPT } from './page-script.js';
import { createServer } from './server.js';
import type { EnvironmentSettings, ModelSettings } from './settings.js';

const BASE = 'http://localhost';
const PASSWORD = 'apricots ripen in july';
const MODEL_KEY = 'sk-secret-model-key';

const placer: Placer = {
  async placeMany(statements) {
    return statements.map(() => ({ placement: 'shared', reasons: [] }));
  },
};

type Fetch = (request: Request) => Response | Promise<Response>;

/** A browser: keeps its cookie, follows nothing, and sends forms the way a browser does. */
class Browser {
  cookie = '';

  constructor(private readonly target: { fetch: Fetch }) {}

  get(path: string) {
    return this.send(path, { method: 'GET' });
  }

  post(path: string, fields: Record<string, string>) {
    return this.send(path, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'sec-fetch-site': 'same-origin',
      },
      body: new URLSearchParams(fields).toString(),
    });
  }

  /** Posts a form with the form token of the page at `from`. */
  async submit(from: string, path: string, fields: Record<string, string> = {}) {
    const page = await (await this.get(from)).text();
    const form = /name="form" value="([^"]+)"/.exec(page)?.[1] ?? '';
    return this.post(path, { form, ...fields });
  }

  private async send(path: string, init: RequestInit) {
    const headers = new Headers(init.headers);
    if (this.cookie) {
      headers.set('cookie', this.cookie);
    }
    const response = await this.target.fetch(new Request(`${BASE}${path}`, { ...init, headers }));
    const set = response.headers.get('set-cookie');
    if (set) {
      const [pair = ''] = set.split(';');
      this.cookie = pair.endsWith('=') ? '' : pair;
    }
    return response;
  }
}

let store: SqliteStore;
let lines: string[];
let checked: ModelSettings[];
let modelProblem: string | undefined;

async function start(
  environment: EnvironmentSettings = {},
  adminToken?: string,
  encryption?: Encryption,
) {
  return createServer({
    store,
    encryption,
    config: { environment, clientPolicy: DEFAULT_CLIENT_POLICY, adminToken },
    version: '0.0.0-test',
    createPlacer: () => placer,
    checkModel: async (model) => {
      checked.push(model);
      return modelProblem ? { problem: modelProblem } : { model };
    },
    log: (line) => lines.push(line),
  });
}

async function codeOf(server: Awaited<ReturnType<typeof start>>) {
  await server.announce(BASE);
  const line = lines.find((text) => text.startsWith('Setup code: ')) ?? '';
  return line.slice('Setup code: '.length);
}

const setupForm = (code: string, extra: Record<string, string> = {}) => ({
  code,
  serverName: 'smith-family',
  publicUrl: '',
  provider: 'openai',
  model: '',
  apiKey: MODEL_KEY,
  baseUrl: '',
  displayName: 'Priya',
  handle: 'priya',
  password: PASSWORD,
  confirm: PASSWORD,
  ...extra,
});

beforeEach(async () => {
  store = await SqliteStore.open(':memory:');
  lines = [];
  checked = [];
  modelProblem = undefined;
});

afterEach(() => store.close());

describe('first-run setup', { timeout: 30_000 }, () => {
  it('states a known https address, and asks for one only on this computer', async () => {
    const server = await start();
    const code = await codeOf(server);
    const page = async (url: string) =>
      (await server.fetch(new Request(`${url}/setup?code=${code}`))).text();

    const hosted = await page('https://clonaar-memory.family.workers.dev');
    expect(hosted).toContain(
      'People and their assistants reach this server at <strong>https://clonaar-memory.family.workers.dev</strong>',
    );
    expect(hosted).toContain('value="https://clonaar-memory.family.workers.dev"');
    expect(hosted).not.toContain('Optional</span></label>\n    <input id="publicUrl"');

    const local = await page(BASE);
    expect(local).toContain('Web address <span class="meta">Optional</span>');
    expect(local).not.toContain('People and their assistants reach this server');
  });

  it('shows only the setup page until it is set up', async () => {
    const server = await start();
    const browser = new Browser(server);

    expect((await browser.get('/healthz')).status).toBe(200);
    const home = await browser.get('/account');
    expect(home.status).toBe(302);
    expect(home.headers.get('location')).toBe('/setup');
    const api = await browser.get('/v1/me');
    expect(api.status).toBe(503);
    expect((await api.json()).type).toMatch(/not_set_up/);
    expect((await browser.get('/setup')).status).toBe(200);
    await server.announce(BASE);
    expect(lines.join('\n')).toMatch(/not set up yet.*\/setup\?code=/);
  });

  it('recovers when the environment that named it and chose its model is removed', async () => {
    const model: ModelSettings = {
      provider: 'openai',
      id: 'llama3.1',
      baseURL: 'http://ollama:11434/v1',
    };
    const first = await start({ serverName: 'family.example', model });
    await new Browser(first).post('/setup', {
      code: await codeOf(first),
      displayName: 'Priya',
      handle: 'priya',
      password: PASSWORD,
      confirm: PASSWORD,
    });
    checked.length = 0;
    lines.length = 0;

    // Restarted with neither setting: the name comes back from its people, the model is asked for.
    const server = await start();
    expect(server.serverName).toBeUndefined();
    const code = await codeOf(server);
    expect(lines.join('\n')).toContain(
      'Clonaar Memory has no model to sort facts. To choose one, open',
    );
    const browser = new Browser(server);
    const home = await browser.get('/account');
    expect(home.headers.get('location')).toBe('/setup');
    // The setup page stays open, instead of sending everyone back to /account, round and round.
    const setup = await browser.get('/setup');
    expect(setup.status).toBe(200);
    const page = await setup.text();
    expect(page).toContain('Choose a model again');
    expect(page).toContain('<strong>family.example</strong> keeps its people and memories');
    expect(page).not.toContain('name="handle"');
    expect(page).not.toContain('name="password"');

    const wrong = await browser.post('/setup', {
      code: 'AAAA-AAAA-AAAA',
      provider: 'openai',
      apiKey: MODEL_KEY,
    });
    expect(await wrong.text()).toContain('That setup code is not right');
    modelProblem = 'The provider did not accept the API key.';
    const refused = await browser.post('/setup', { code, provider: 'openai', apiKey: MODEL_KEY });
    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain('did not accept the API key');
    expect((await browser.get('/account')).headers.get('location')).toBe('/setup');

    modelProblem = undefined;
    const done = await browser.post('/setup', { code, provider: 'openai', apiKey: MODEL_KEY });
    expect(done.headers.get('location')).toBe('/admin?done=model-saved#sorting');
    expect(server.serverName).toBe('family.example');
    // Nobody's account changed: Priya signs in as before, still the administrator, and the
    // "Saved." the setup page sent her with is still there after signing in.
    const toSignIn = await browser.get('/admin?done=model-saved');
    expect(toSignIn.headers.get('location')).toBe(
      '/account/sign-in?next=%2Fadmin%3Fdone%3Dmodel-saved',
    );
    const signInPage = await (await browser.get(toSignIn.headers.get('location') ?? '')).text();
    expect(signInPage).toContain('name="next" value="/admin?done=model-saved"');
    const signIn = await browser.post('/account/sign-in', {
      username: 'priya',
      password: PASSWORD,
      next: '/admin?done=model-saved',
    });
    expect(signIn.headers.get('location')).toBe('/admin?done=model-saved');
    const admin = await browser.get('/admin?done=model-saved');
    expect(admin.status).toBe(200);
    expect(await admin.text()).toContain('Saved. New facts are sorted with this model');
    expect((await browser.get('/setup')).headers.get('location')).toBe('/account');
    expect((await store.listMembers()).map((member) => member.id)).toEqual([
      'priya@family.example',
    ]);
  });

  it('needs the code from the log', async () => {
    const server = await start();
    const browser = new Browser(server);

    const wrong = await browser.post('/setup', setupForm('AAAA-AAAA-AAAA'));
    expect(wrong.status).toBe(400);
    const page = await wrong.text();
    expect(page).toContain('That setup code is not right');
    // What was typed comes back, except secrets.
    expect(page).toContain('value="smith-family"');
    expect(page).not.toContain(MODEL_KEY);
    expect(page).not.toContain(PASSWORD);
    expect(await store.listMembers()).toEqual([]);
  });

  it('sets up the server and signs the administrator in', async () => {
    const server = await start();
    const code = await codeOf(server);
    const browser = new Browser(server);

    const done = await browser.post('/setup', setupForm(code.toLowerCase().replaceAll('-', ' ')));
    expect(done.status).toBe(303);
    expect(done.headers.get('location')).toBe('/admin?done=welcome');
    expect(checked).toEqual([{ provider: 'openai', id: 'gpt-5.4-mini', apiKey: MODEL_KEY }]);

    const admin = await (await browser.get('/admin?done=welcome')).text();
    expect(admin).toContain('Clonaar Memory is ready');
    expect(admin).toContain('priya@smith-family');
    expect(admin).toContain('gpt-5.4-mini from OpenAI');
    expect(admin).not.toContain(MODEL_KEY);

    // Setup is over: the page is gone and the API answers.
    expect((await browser.get('/setup')).headers.get('location')).toBe('/account');
    expect((await browser.get('/v1/me')).status).toBe(401);

    // The settings outlive a restart, with no environment.
    const again = await start();
    expect(again.serverName).toBe('smith-family');
  });

  it('saves nothing when the model check fails, and says why', async () => {
    const server = await start();
    const code = await codeOf(server);
    modelProblem = 'The provider did not accept the API key.';

    const response = await new Browser(server).post('/setup', setupForm(code));
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('did not accept the API key');
    expect(await store.listMembers()).toEqual([]);
    expect(await store.getSettings()).toEqual({});
  });

  it('checks the password and username before anything else', async () => {
    const server = await start();
    const code = await codeOf(server);
    const browser = new Browser(server);

    const short = await browser.post(
      '/setup',
      setupForm(code, { password: 'short', confirm: 'short' }),
    );
    expect(await short.text()).toContain('at least 12 characters');
    const mismatch = await browser.post('/setup', setupForm(code, { confirm: `${PASSWORD}!` }));
    expect(await mismatch.text()).toContain('not the same');
    const handle = await browser.post('/setup', setupForm(code, { handle: 'Not Valid' }));
    expect(await handle.text()).toContain('Usernames use lowercase letters');
    expect(checked).toEqual([]);
  });

  it('uses what the environment fixes and asks only for the rest', async () => {
    const model: ModelSettings = {
      provider: 'openai',
      id: 'llama3.1',
      baseURL: 'http://ollama:11434/v1',
    };
    const server = await start({ serverName: 'family.example', model }, 'x'.repeat(32));
    const code = await codeOf(server);
    const browser = new Browser(server);

    // Already running: the API works with the admin token while no administrator exists.
    expect(lines.join('\n')).toContain('To add the first administrator');
    const page = await (await browser.get('/setup')).text();
    expect(page).toContain('family.example');
    expect(page).toContain('llama3.1 on your own server');
    expect(page).not.toContain('name="serverName"');
    expect(page).not.toContain('name="provider"');

    const done = await browser.post('/setup', {
      code,
      displayName: 'Priya',
      handle: 'priya',
      password: PASSWORD,
      confirm: PASSWORD,
    });
    expect(done.status).toBe(303);
    expect(checked).toEqual([]);
    expect((await store.listMembers()).map((member) => [member.id, member.admin])).toEqual([
      ['priya@family.example', true],
    ]);
  });
});

describe('administration', { timeout: 30_000 }, () => {
  async function setUp() {
    const server = await start();
    const code = await codeOf(server);
    const admin = new Browser(server);
    await admin.post('/setup', setupForm(code));
    return { server, admin };
  }

  async function invite(admin: Browser) {
    const response = await admin.submit('/admin', '/admin/invite');
    const page = await response.text();
    const link = /value="(http:\/\/localhost\/join\/[^"]+)"/.exec(page)?.[1] ?? '';
    return { response, page, path: link.slice(BASE.length) };
  }

  /** An invitation, opened by Mom, who joins as mom. */
  async function momJoins(server: { fetch: Fetch }, admin: Browser) {
    const { path } = await invite(admin);
    await new Browser(server).post(path, {
      password: PASSWORD,
      confirm: PASSWORD,
      name: 'Mom',
      username: 'mom',
    });
  }

  it('invites someone who chooses their own password', async () => {
    const { server, admin } = await setUp();
    const { page, path } = await invite(admin);

    // Nothing to type: the link is for whoever the administrator sends it to.
    expect(page).toContain('Send this link to the person you are inviting');
    expect(page).toContain('They open it, choose their name, username and password');
    expect(path).toMatch(/^\/join\/cml_/);
    // One press copies the link, and on a phone one more sends it in any app.
    expect(page).toContain('data-copy="link"');
    expect(page).toContain('data-share="link"');
    // This test server has no web address: the link opens only here, and the page says so.
    expect(page).toContain('This link opens only on this computer');
    expect(await (await admin.get('/admin')).text()).toContain(
      'Clonaar Memory has no web address yet',
    );

    const mom = new Browser(server);
    // Opening the link, as a chat app's preview does, uses nothing up.
    expect((await mom.get(path)).status).toBe(200);
    const welcome = await (await mom.get(path)).text();
    // Their name and username are theirs to choose: the boxes start empty.
    expect(welcome).toContain('Choose your name and username');
    expect(welcome).toContain(
      'name="name" required maxlength="100" autocomplete="name" value="" placeholder="Priya Sharma"',
    );
    expect(welcome).not.toContain('invited.');
    // The stand-in username is never theirs to keep.
    const kept = await mom.post(path, { password: PASSWORD, confirm: PASSWORD, name: 'Mom' });
    expect(kept.status).toBe(400);
    expect(await kept.text()).toContain('Choose your username.');
    // Before choosing a password, Mom is told where she will sign in afterwards.
    expect(welcome).toContain('You sign in with this at <strong>localhost</strong>');

    const joined = await mom.post(path, {
      password: PASSWORD,
      confirm: PASSWORD,
      name: 'Mom',
      username: 'mom',
    });
    expect(joined.headers.get('location')).toBe('/account?done=welcome');
    const own = await (await mom.get('/account?done=welcome')).text();
    expect(own).toContain('Welcome to Clonaar Memory');
    expect(own).not.toContain('Administration');
    // The invitation works once, so her first page gives her the address to come back to.
    expect(own).toContain('Keep this address');
    expect(own).toContain('value="http://localhost/account"');
    expect(own).toContain('data-copy="clonaar-memory-address"');
    expect(await (await mom.get('/account')).text()).not.toContain('Keep this address');

    // The link worked once.
    const used = await new Browser(server).get(path);
    expect(used.status).toBe(404);
    // Opening the old link again leads her to sign-in.
    expect(await used.text()).toContain(
      '<a class="button primary" href="/account/sign-in">Sign in</a>',
    );
    // Mom signs in with her username from then on.
    const again = new Browser(server);
    const signIn = await again.post('/account/sign-in', {
      username: 'mom',
      password: PASSWORD,
      next: '/account',
    });
    expect(signIn.headers.get('location')).toBe('/account');
    // And cannot open the administration page.
    expect((await again.get('/admin')).status).toBe(403);

    const people = await (await admin.get('/admin')).text();
    expect(people).toContain('Has joined');
  });

  it('lets the person choose their own name and username when they join', async () => {
    const { server, admin } = await setUp();
    const { path } = await invite(admin);
    const ravi = await invite(admin);
    await new Browser(server).post(ravi.path, {
      password: PASSWORD,
      confirm: PASSWORD,
      name: 'Ravi',
      username: 'ravi',
    });
    const sasha = new Browser(server);

    const page = await (await sasha.get(path)).text();
    expect(page).toMatch(
      /<input id="username" name="username" required[^>]*value="" placeholder="priya">/,
    );
    expect(page).not.toContain('readonly value=');
    // The page makes the password key for the username typed, not the one the link was made with.
    expect(page).toContain('data-username="username" data-server="smith-family"');
    expect(page).not.toContain('data-member=');
    // Browsers compile a pattern with the v flag, anchored; one they cannot compile checks nothing.
    const pattern = /pattern="([^"]+)"/.exec(page)?.[1] ?? '';
    const allowed = new RegExp(`^(?:${pattern})$`, 'v');
    expect(['Sasha', 'sasha.k', 'a', 'sasha.k_2'].every((name) => allowed.test(name))).toBe(true);
    expect(
      ['sasha smith', '-sasha', 'sasha.', 'sa@sha', 'sasha-k'].some((name) => allowed.test(name)),
    ).toBe(false);

    const fields = { password: PASSWORD, confirm: PASSWORD };
    const taken = await sasha.post(path, { ...fields, name: 'Sasha Smith', username: 'ravi' });
    expect(taken.status).toBe(400);
    const takenPage = await taken.text();
    expect(takenPage).toContain('The username ravi is taken. Choose another.');
    // What they typed stays, so they change only the username.
    expect(takenPage).toContain('value="Sasha Smith"');
    expect(takenPage).toContain('value="ravi"');

    const invalid = await sasha.post(path, { ...fields, name: 'Sasha', username: 'sasha smith' });
    expect(await invalid.text()).toContain('Usernames use lowercase letters');
    const noName = await sasha.post(path, { ...fields, name: '  ', username: 'sasha' });
    expect(await noName.text()).toContain('Use a name of 1 to 100 characters.');
    // Nothing changed yet: the link still works.
    expect((await new Browser(server).get(path)).status).toBe(200);

    const joined = await sasha.post(path, { ...fields, name: ' Sasha Smith ', username: 'Sasha' });
    expect(joined.headers.get('location')).toBe('/account?done=welcome');
    const own = await (await sasha.get('/account')).text();
    expect(own).toContain('<h1>Sasha Smith</h1><p>sasha@smith-family</p>');
    // The link the administrator made moved with them: their history still shows it.
    expect(own).toContain('Priya made a link for you to choose a password.');
    expect((await store.listMembers()).map((member) => member.id).sort()).toEqual([
      'priya@smith-family',
      'ravi@smith-family',
      'sasha@smith-family',
    ]);

    // From then on they sign in with the username they chose.
    const back = new Browser(server);
    const signIn = await back.post('/account/sign-in', {
      username: 'sasha',
      password: PASSWORD,
      next: '/account',
    });
    expect(signIn.headers.get('location')).toBe('/account');
    const people = await (await admin.get('/admin')).text();
    expect(people).toContain('Sasha Smith');
    expect(people).not.toContain('mom@smith-family');
  });

  it('keeps the username once someone has joined: a reset link changes neither name', async () => {
    const { server, admin } = await setUp();
    const { path } = await invite(admin);
    await new Browser(server).post(path, {
      password: PASSWORD,
      confirm: PASSWORD,
      name: 'Mom',
      username: 'mom',
    });

    const reset = await (await admin.submit('/admin', '/admin/members/mom/link')).text();
    expect(reset).toContain('Their username is <strong>mom</strong>.');
    const link = /value="http:\/\/localhost(\/join\/[^"]+)"/.exec(reset)?.[1] ?? '';
    const page = await (await new Browser(server).get(link)).text();
    expect(page).toContain('Welcome to Clonaar Memory, Mom');
    expect(page).toContain('readonly value="mom"');
    expect(page).not.toContain('name="name"');

    const next = 'a brand new password';
    await new Browser(server).post(link, {
      password: next,
      confirm: next,
      name: 'Someone Else',
      username: 'someone',
    });
    expect(
      (await store.listMembers()).find((member) => member.id === 'mom@smith-family'),
    ).toMatchObject({ displayName: 'Mom' });
  });

  it('lets a member change their name on their page, but not their username', async () => {
    const { server, admin } = await setUp();
    const { path } = await invite(admin);
    const mom = new Browser(server);
    await mom.post(path, { password: PASSWORD, confirm: PASSWORD, name: 'Mom', username: 'mom' });

    const page = await (await mom.get('/account')).text();
    expect(page).toContain('<h2 id="name">Your name and photo</h2>');
    expect(page).toContain('Your username, mom, stays the same');

    const saved = await mom.submit('/account', '/account/name', { name: 'Anita Smith' });
    expect(saved.headers.get('location')).toBe('/account?done=name-saved#name');
    const after = await (await mom.get('/account?done=name-saved')).text();
    expect(after).toContain('Everyone on this server now sees your new name.');
    expect(after).toContain('<h1>Anita Smith</h1><p>mom@smith-family</p>');

    const empty = await mom.submit('/account', '/account/name', { name: '   ' });
    expect(empty.headers.get('location')).toBe('/account?error=name-length#name');
    const long = await mom.submit('/account', '/account/name', { name: 'x'.repeat(101) });
    expect(long.headers.get('location')).toBe('/account?error=name-length#name');
    expect(await (await mom.get('/account?error=name-length')).text()).toContain(
      'Use a name of 1 to 100 characters.',
    );
    expect((await store.getMember('mom@smith-family' as PersonId))?.displayName).toBe(
      'Anita Smith',
    );
  });

  it('lists invitations as links, not people, until someone joins, and cancels one', async () => {
    const { server, admin } = await setUp();
    const first = await invite(admin);
    await invite(admin);
    const people = await (await admin.get('/admin')).text();
    expect(people).toContain('Create invite link');
    expect(people).not.toContain('id="handle"');
    expect(people.match(/Invite link, not used yet/g)).toHaveLength(2);
    expect(people).toContain('the link works until');
    // An invitation has no name, address or sign-in to show.
    expect(people).not.toContain('Invited person');
    expect(people).not.toMatch(/<span class="meta">invited\.[a-z0-9]+@/);

    // Nobody else can see an invitation, or ask about it.
    const mom = new Browser(server);
    await mom.post(first.path, {
      password: PASSWORD,
      confirm: PASSWORD,
      name: 'Mom',
      username: 'mom',
    });
    const after = await (await admin.get('/admin')).text();
    expect(after.match(/Invite link, not used yet/g)).toHaveLength(1);
    expect(after).toContain('mom@smith-family');
    const momPage = await (await mom.get('/account')).text();
    expect(momPage).toContain('Priya');
    expect(momPage).not.toContain('Invited person');
    expect(momPage).not.toContain('invited.');

    // Cancelling ends the link.
    const standIn = /\/admin\/members\/(invited\.[a-z0-9]+)\/remove/.exec(after)?.[1] ?? '';
    const cancelled = await admin.submit('/admin', `/admin/members/${standIn}/remove`);
    expect(cancelled.headers.get('location')).toBe('/admin?done=invitation-cancelled#people');
    const gone = await (await admin.get('/admin?done=invitation-cancelled')).text();
    expect(gone).toContain('The invitation is cancelled');
    expect(gone).not.toContain('Invite link, not used yet');
  });

  it('sends a reset link that ends the old password', async () => {
    const { server, admin } = await setUp();
    const { path } = await invite(admin);
    await new Browser(server).post(path, {
      password: PASSWORD,
      confirm: PASSWORD,
      name: 'Mom',
      username: 'mom',
    });

    const reset = await admin.submit('/admin', '/admin/members/mom/link');
    const page = await reset.text();
    expect(page).toContain('chooses a new password');
    const link = /value="http:\/\/localhost(\/join\/[^"]+)"/.exec(page)?.[1] ?? '';
    const next = 'a brand new password';
    await new Browser(server).post(link, { password: next, confirm: next });

    const old = await new Browser(server).post('/account/sign-in', {
      username: 'mom',
      password: PASSWORD,
    });
    expect(old.status).toBe(401);
    const fresh = await new Browser(server).post('/account/sign-in', {
      username: 'mom',
      password: next,
    });
    expect(fresh.status).toBe(303);
  });

  it('shows the person every reset link, so an administrator cannot secretly sign in as them', async () => {
    const { server, admin } = await setUp();
    const { path } = await invite(admin);
    const mom = new Browser(server);
    await mom.post(path, { password: PASSWORD, confirm: PASSWORD, name: 'Mom', username: 'mom' });
    // Joining with the invitation is not a reset: no warning, only the history.
    let page = await (await mom.get('/account')).text();
    expect(page).not.toContain('Your password was changed with a reset link');
    expect(page).toContain(
      '<details class="more" id="sign-ins"><summary>Sign-in history</summary>',
    );
    expect(page).toContain('Priya made a link for you to choose a password.');

    // Priya makes a reset link and uses it herself, signing in as Mom.
    const reset = await (await admin.submit('/admin', '/admin/members/mom/link')).text();
    const link = /value="http:\/\/localhost(\/join\/[^"]+)"/.exec(reset)?.[1] ?? '';
    const next = 'priya chose this one';
    await new Browser(server).post(link, { password: next, confirm: next });

    // Mom was signed out; back in, the page tells her at the top and in her history.
    expect((await mom.get('/account')).status).toBe(303);
    const back = new Browser(server);
    await back.post('/account/sign-in', { username: 'mom', password: next, next: '/account' });
    page = await (await back.get('/account')).text();
    expect(page).toContain('Your password was changed with a reset link on');
    expect(page).toContain('If that was not you, someone else signed in as you.');
    expect(page.match(/Priya made a link for you to choose a password\./g)).toHaveLength(2);
    expect(page.match(/Your password was set with that link/g)).toHaveLength(2);
    expect(page).toContain('Nobody, not even an administrator, can remove these lines.');
    // A recent reset opens the history by itself, where the warning's link lands.
    expect(page).toContain('<details class="more" id="sign-ins" open>');
  });

  it('puts only an action’s own message where the person acted, never a standing warning', async () => {
    const { server, admin } = await setUp();
    // A standing warning, such as the encryption key's, is drawn without the mark, so it stays put.
    expect(keyReminder({ source: 'file' })).toContain('<p class="notice alert" role="alert">');
    expect(keyReminder({ source: 'file' })).not.toContain('data-result');
    const { response } = await invite(admin);
    expect(response.status).toBe(200);
    await momJoins(server, admin);
    const done = await admin.submit('/admin', '/admin/members/mom/sign-out');
    const after = await (await admin.get(done.headers.get('location') ?? '')).text();
    expect(after).toMatch(/<p class="notice" role="status" data-result>Signed out everywhere\./);
    expect(PAGE_SCRIPT).toContain('main > .notice[data-result]');
  });

  it('shows a person a page for an address that does not exist, and an app a problem', async () => {
    const { server } = await setUp();
    const person = await server.fetch(
      new Request(`${BASE}/acount`, { headers: { accept: 'text/html,application/xhtml+xml' } }),
    );
    expect(person.status).toBe(404);
    const html = await person.text();
    expect(html).toContain('There is no page here');
    expect(html).toContain('href="/account"');
    const app = await server.fetch(new Request(`${BASE}/acount`));
    expect(app.status).toBe(404);
    expect(await app.json()).toMatchObject({ code: 'not_found' });
  });

  it('gives every page a tab icon drawn in the page, and says when a slow step is working', async () => {
    const { admin } = await setUp();
    const response = await admin.get('/account');
    const html = await response.text();
    expect(html).toContain('<link rel="icon" href="data:image/svg+xml,');
    expect(response.headers.get('content-security-policy')).toContain('img-src data:');
    expect(html).toContain('data-busy-text="Sorting your facts…"');
    expect(html).toContain('data-busy-text="Saving your answer…"');
    expect(PAGE_SCRIPT).toContain("button.setAttribute('aria-busy', 'true')");
  });

  it('locks private memories with the person’s own key, which a reset link cannot open', async () => {
    const { server, admin } = await setUp();
    // The administrator's own page, right after setup: their lock is open, and asks for a recovery key.
    expect(await (await admin.get('/account')).text()).toContain('Make your recovery key');

    const { path } = await invite(admin);
    const mom = new Browser(server);
    await mom.post(path, { password: PASSWORD, confirm: PASSWORD, name: 'Mom', username: 'mom' });
    let page = await (await mom.get('/account')).text();
    // It is the first getting-started step, and its own reminder waits until the steps are hidden.
    expect(page).toContain('<strong>Make your recovery key</strong>');
    expect(page).toContain('action="/account/recovery-key" class="step-post"');
    expect(page).not.toContain('One more step: make your recovery key');
    await mom.submit('/account', '/account/guide/hide');
    page = await (await mom.get('/account')).text();
    expect(page).toContain('One more step: make your recovery key');

    const shown = await (await mom.submit('/account', '/account/recovery-key')).text();
    const recoveryKey = /<p id="recovery-key" class="recovery">([^<]+)</.exec(shown)?.[1] ?? '';
    expect(recoveryKey).toMatch(/^([0-9A-Z]{4}-){7}[0-9A-Z]{4}$/);
    // 'I have saved it' returns to the page, which says the key is made.
    expect(shown).toContain('<input type="hidden" name="done" value="recovery-key-saved">');
    expect(await (await mom.get('/account?done=recovery-key-saved')).text()).toContain(
      'Your recovery key is made.',
    );
    expect(await (await mom.get('/account')).text()).not.toMatch(/make your recovery key/i);

    await mom.submit('/account', '/account/memories', { statements: 'Sees a heart specialist' });
    const momId = (await store.listMembers()).find((member) => member.displayName === 'Mom')?.id;
    if (!momId) throw new Error('no Mom');
    const [saved] = await store.listMemories(momId);
    await mom.submit('/account', `/account/memories/${saved?.id}/placement`, {
      placement: 'private',
    });
    // As stored: unreadable without Mom's key.
    const [raw] = await store.listMemories(momId);
    expect(raw?.placement).toBe('private');
    expect(raw?.text).not.toContain('heart');
    expect(await (await mom.get('/account')).text()).toContain('Sees a heart specialist');

    // Priya makes a reset link and uses it herself: she gets in, but not to the private memory.
    const reset = await (await admin.submit('/admin', '/admin/members/mom/link')).text();
    const link = /value="http:\/\/localhost(\/join\/[^"]+)"/.exec(reset)?.[1] ?? '';
    expect(await (await new Browser(server).get(link)).text()).toContain('Recovery key');
    const priya = new Browser(server);
    const next = 'priya chose this one';
    await priya.post(link, { password: next, confirm: next });
    page = await (await priya.get('/account')).text();
    expect(page).not.toContain('heart specialist');
    expect(page).toContain('Your private memories are locked');
    expect(page).toContain('A private memory, locked with your own key');
    const guess = await priya.submit('/account', '/account/unlock', {
      password: next,
      recovery: '0000-0000-0000-0000-0000-0000-0000-0000',
    });
    expect(guess.headers.get('location')).toContain('error=recovery-wrong');
    expect(await (await priya.get('/account')).text()).not.toContain('heart specialist');

    // Mom, with her recovery key, opens it again.
    const back = new Browser(server);
    await back.post('/account/sign-in', { username: 'mom', password: next, next: '/account' });
    const opened = await back.submit('/account', '/account/unlock', {
      password: next,
      recovery: recoveryKey,
    });
    expect(opened.headers.get('location')).toContain('done=unlocked');
    page = await (await back.get('/account')).text();
    expect(page).toContain('Sees a heart specialist');
    expect(page).not.toContain('Your private memories are locked');
    // From now on her password opens it at every sign-in.
    const later = new Browser(server);
    await later.post('/account/sign-in', { username: 'mom', password: next, next: '/account' });
    expect(await (await later.get('/account')).text()).toContain('Sees a heart specialist');
  });

  it('makes and removes administrators, but never the last one', async () => {
    const { server, admin } = await setUp();
    await momJoins(server, admin);

    await admin.submit('/admin', '/admin/members/mom/admin', { admin: 'true' });
    expect((await store.listMembers()).filter((member) => member.admin)).toHaveLength(2);
    await admin.submit('/admin', '/admin/members/mom/admin', { admin: 'false' });
    // Not on yourself.
    const self = await admin.submit('/admin', '/admin/members/priya/admin', { admin: 'false' });
    expect(self.headers.get('location')).toBe('/admin?error=invalid#people');
    expect((await store.listMembers()).filter((member) => member.admin)).toHaveLength(1);
  });

  it('removes a member with what was theirs', async () => {
    const { server, admin } = await setUp();
    await momJoins(server, admin);

    const removed = await admin.submit('/admin', '/admin/members/mom/remove');
    expect(removed.headers.get('location')).toBe('/admin?done=member-removed#people');
    expect((await store.listMembers()).map((member) => member.id)).toEqual(['priya@smith-family']);
  });

  it('changes the address and the model, checking the model first', async () => {
    const { server, admin } = await setUp();

    const address = await admin.submit('/admin', '/admin/settings/address', {
      publicUrl: 'https://clonaar.example.com/',
    });
    expect(address.headers.get('location')).toBe('/admin?done=address-saved#server');
    // Assistants can sign in now: the address turned on the sign-in routes.
    const metadata = await server.fetch(
      new Request(`${BASE}/.well-known/oauth-authorization-server`),
    );
    expect(metadata.status).toBe(200);
    const bad = await admin.submit('/admin', '/admin/settings/address', {
      publicUrl: 'http://x.example',
    });
    expect(bad.status).toBe(400);
    expect(await bad.text()).toContain('value="http://x.example" autofocus');

    // Leaving the key empty keeps the saved one.
    const model = await admin.submit('/admin', '/admin/settings/model', {
      provider: 'openai',
      model: 'gpt-5.4',
      apiKey: '',
    });
    expect(model.headers.get('location')).toBe('/admin?done=model-saved#server');
    expect(checked.at(-1)).toEqual({ provider: 'openai', id: 'gpt-5.4', apiKey: MODEL_KEY });

    modelProblem = 'The provider does not know that model.';
    const refused = await admin.submit('/admin', '/admin/settings/model', {
      provider: 'anthropic',
      model: 'claude-x',
      apiKey: 'sk-ant',
    });
    const page = await refused.text();
    expect(page).toContain('does not know that model');
    // The problem sits beside the open form, with what was typed, but never the key.
    expect(page).toContain('<details class="more" open><summary>Change the model</summary>');
    expect(page).toContain('value="anthropic" selected');
    expect(page).toContain('value="claude-x"');
    expect(page).not.toContain('sk-ant');
    expect((await store.getSettings()).model).toBe('gpt-5.4');
  });

  it('offers the encryption key until a copy is saved, and only to administrators', async () => {
    const key = Buffer.alloc(32, 9).toString('base64');
    const server = await start({}, undefined, {
      source: 'file',
      path: '/data/clonaar-memory.key',
      key,
    });
    const admin = new Browser(server);
    await admin.post('/setup', setupForm(await codeOf(server)));

    const before = await (await admin.get('/admin')).text();
    expect(before).toContain('Save a copy of the encryption key');
    expect(before).toContain('<code>/data/clonaar-memory.key</code>');
    expect(before).toContain('Nobody has saved a copy yet');
    expect(before).not.toContain(key);

    // Showing the key is not saving it: the reminder stays until a copy is saved.
    const shown = await admin.submit('/admin', '/admin/key');
    expect(shown.headers.get('cache-control')).toContain('no-store');
    const page = await shown.text();
    expect(page).toContain(key);
    expect(page).toContain('action="/admin/key/file"');
    expect(await (await admin.get('/admin')).text()).toContain('Nobody has saved a copy yet');

    // The file says what it is and how to put it back; the server reads it back as its key.
    const download = await admin.submit('/admin', '/admin/key/file');
    expect(download.headers.get('content-disposition')).toBe(
      'attachment; filename="smith-family.key"',
    );
    expect(download.headers.get('cache-control')).toContain('no-store');
    const file = await download.text();
    expect(file).toMatch(/^# The encryption key of the server "smith-family"/);
    expect(file).toContain('clonaar-memory.key');
    expect(keyIn(file)).toBe(key);

    const after = await (await admin.get('/admin')).text();
    expect(after).not.toContain('Save a copy of the encryption key');
    expect(after).toContain('A copy was last saved on');

    // Or "I have saved it", for a copy kept in a password manager.
    const saved = await admin.submit('/admin', '/admin/key/saved');
    expect(saved.headers.get('location')).toBe('/admin?done=key-saved#key');

    const { path } = await invite(admin);
    const mom = new Browser(server);
    await mom.post(path, { password: PASSWORD, confirm: PASSWORD, name: 'Mom', username: 'mom' });
    const refused = await mom.post('/admin/key', {});
    expect(refused.status).toBe(403);
    expect(await refused.text()).not.toContain(key);
  });

  it('shows no key section for a database kept only in memory', async () => {
    const { admin } = await setUp();
    expect(await (await admin.get('/admin')).text()).not.toContain('Encryption key');
  });

  it('lets an administrator use their own key on the admin API', async () => {
    const { server, admin } = await setUp();
    const keyPage = await (await admin.submit('/account', '/account/keys')).text();
    const key = /Bearer (cmk_[\w-]+)/.exec(keyPage)?.[1] ?? '';
    expect(keyPage).toContain('<h1>Connect another app</h1>');
    expect(keyPage).toContain('value="http://localhost/mcp"');

    const api = (token: string) =>
      server.fetch(
        new Request(`${BASE}/v1/admin/members`, { headers: { authorization: `Bearer ${token}` } }),
      );
    expect((await api(key)).status).toBe(200);

    const { path } = await invite(admin);
    const mom = new Browser(server);
    await mom.post(path, { password: PASSWORD, confirm: PASSWORD, name: 'Mom', username: 'mom' });
    const momKey = /value="(cmk_[^"]+)"/.exec(
      await (await mom.submit('/account', '/account/keys')).text(),
    )?.[1];
    expect((await api(momKey ?? '')).status).toBe(401);

    // Revoking keys ends them, and leaves the browser signed in.
    await admin.submit('/account', '/account/keys/revoke');
    expect((await api(key)).status).toBe(401);
    expect((await admin.get('/account')).status).toBe(200);
  });

  it('changes a password and signs out other browsers', async () => {
    const { server, admin } = await setUp();
    const other = new Browser(server);
    await other.post('/account/sign-in', { username: 'priya', password: PASSWORD });
    expect((await other.get('/account')).status).toBe(200);

    const wrong = await admin.submit('/account', '/account/password', {
      current: 'not my password at all',
      password: 'a new long password',
      confirm: 'a new long password',
    });
    expect(wrong.headers.get('location')).toBe('/account?error=wrong-password#password');

    const changed = await admin.submit('/account', '/account/password', {
      current: PASSWORD,
      password: 'a new long password',
      confirm: 'a new long password',
    });
    expect(changed.headers.get('location')).toBe('/account?done=password-changed#password');
    expect((await admin.get('/account')).status).toBe(200);
    expect((await other.get('/account')).status).toBe(303);
  });

  it('stops guessing the current password from a browser left signed in', async () => {
    const { admin } = await setUp();
    const guess = (current: string) =>
      admin.submit('/account', '/account/password', {
        current,
        password: 'a new long password',
        confirm: 'a new long password',
      });
    for (let i = 0; i < 5; i++) {
      expect((await guess(`guess number ${i}`)).headers.get('location')).toBe(
        '/account?error=wrong-password#password',
      );
    }
    // Locked now, even for the right password, as signing in is.
    const locked = await guess(PASSWORD);
    expect(locked.headers.get('location')).toBe('/account?error=rate_limited#password');
    const page = await (await admin.get('/account?error=rate_limited')).text();
    expect(page).toContain('Too many wrong passwords.');
  });
});

describe('pieces', () => {
  it('says plainly when the model’s server cannot be reached', async () => {
    const checked = await checkModel({
      provider: 'openai',
      id: 'llama3.1',
      baseURL: 'http://127.0.0.1:1/v1',
    });
    expect('problem' in checked && checked.problem).toContain('could not reach the model’s server');
    // On the same computer, the usual reason is Docker.
    expect('problem' in checked && checked.problem).toContain('host.docker.internal');
  });

  it('never repeats a provider’s error text, which can hold the key', () => {
    const error = Object.assign(new Error(`Incorrect API key provided: ${MODEL_KEY}`), {
      status: 401,
    });
    const message = describeModelError(error);
    expect(message).toContain('did not accept the API key');
    expect(message).not.toContain(MODEL_KEY);
    expect(describeModelError(Object.assign(new Error('x'), { status: 404 }))).toContain('model');
    expect(describeModelError(Object.assign(new Error('x'), { status: 429 }))).toContain('credit');
    expect(describeModelError(new Error(MODEL_KEY))).not.toContain(MODEL_KEY);
  });
});
