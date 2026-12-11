import { describe, expect, it } from 'vitest';
import { Account, type AccountStorage, attempt } from './account.js';
import { type AccountDoor, type ApexDeps, apex, type FamilyDoor, thenPath } from './apex.js';

const SITE = 'https://atrium.example';

/** A whole service in memory: accounts, Atriums, and the day's limits. */
function service(options: { perDay?: number } = {}) {
  const accounts = new Map<string, Map<string, unknown>>();
  const account = (username: string): AccountDoor => {
    let values = accounts.get(username);
    if (!values) {
      values = new Map();
      accounts.set(username, values);
    }
    const store = values;
    const storage: AccountStorage = {
      get: (key) => store.get(key),
      put: (key, value) => void store.set(key, structuredClone(value)),
      delete: (key) => void store.delete(key),
      list: (prefix) => [...store].filter(([key]) => key.startsWith(prefix)),
    };
    const it = new Account(storage, 'atrium.example');
    return {
      create: (input) => attempt(() => it.create(input)),
      signIn: (key) => attempt(() => it.signIn(key)),
      session: (token) => it.session(token),
      signOut: (token) => it.signOut(token),
      sessionIds: async () => it.sessionIds(),
      groups: async () => it.groups(),
      newCredential: (host) => attempt(() => it.newCredential(host)),
      addGroup: (token, name, credential) =>
        attempt(async () => {
          await it.addGroup(token, name, credential);
          return null;
        }),
      credential: (token, name) => attempt(async () => (await it.credential(token, name)) ?? null),
      removeGroup: async (name) => it.removeGroup(name),
      hasRecoveryKey: async () => it.hasRecoveryKey(),
      makeRecoveryKey: (token) => attempt(() => it.makeRecoveryKey(token)),
      changePassword: (token, current, next) =>
        attempt(() => it.changePassword(token, current, next)),
      recover: (key, next) => attempt(() => it.recover(key, next)),
      remove: (token, key) => attempt(() => it.remove(token, key).then(() => null)),
    };
  };

  /** Each Atrium: who is in it with which password, and its open invitations. */
  const families = new Map<
    string,
    { members: Map<string, string>; invites: Set<string>; admin: string }
  >();
  const codes = new Map<string, string>();
  /** Each group's signed-in browsers, by the account sign-in they came from. */
  const signedInVia = new Map<string, Set<string>>();
  const family = (name: string): FamilyDoor => ({
    claim: async () => {
      if (families.has(name)) return false;
      families.set(name, { members: new Map(), invites: new Set(), admin: '' });
      return true;
    },
    setUp: async (_name, input) => {
      const group = families.get(name);
      if (!group) return { problem: 'No such Atrium.' };
      group.members.set(input.handle, input.password);
      group.admin = input.handle;
      return { member: `${input.handle}@${name}.atrium.example` };
    },
    handOff: async (handle, password, via) => {
      if (families.get(name)?.members.get(handle) !== password) return undefined;
      const code = `code-${codes.size}`;
      codes.set(code, `${handle}@${name}`);
      const live = signedInVia.get(name) ?? new Set<string>();
      live.add(via);
      signedInVia.set(name, live);
      return code;
    },
    signOutVia: async (via) => {
      const live = signedInVia.get(name);
      let count = 0;
      for (const id of via) if (live?.delete(id)) count += 1;
      return count;
    },
    invitation: async (token) => families.get(name)?.invites.has(token) === true,
    acceptInvite: async (token, input) => {
      const group = families.get(name);
      if (!group?.invites.has(token)) return 'gone';
      if (group.members.has(input.handle)) {
        return { problem: `The username ${input.handle} is taken. Choose another.` };
      }
      group.invites.delete(token);
      group.members.set(input.handle, input.password);
      return { member: `${input.handle}@${name}.atrium.example` };
    },
  });

  let left = options.perDay ?? 100;
  const deps: ApexDeps = {
    service: { name: 'Test Cloud', domain: 'atrium.example', monthlyFacts: 3000 },
    account,
    family,
    allow: async () => left-- > 0,
    human: async () => true,
  };
  return { deps, families, codes, signedInVia };
}

/** A browser on the service's site: one cookie, and a page script that prepares passwords. */
function browser(deps: ApexDeps) {
  let cookie = '';
  const send = async (path: string, form?: Record<string, string>) => {
    const headers = new Headers({ 'sec-fetch-site': 'same-origin' });
    if (cookie) headers.set('cookie', cookie);
    const response = await apex(
      new Request(`${SITE}${path}`, {
        method: form ? 'POST' : 'GET',
        headers,
        ...(form ? { body: new URLSearchParams(form) } : {}),
      }),
      deps,
    );
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0] ?? '';
    return response;
  };
  return { send, cookie: () => cookie };
}

/** What the page's script sends for a password: a key for `<username>@atrium.example`. */
const passwordFor = (username: string, seed: string) =>
  `pk1:${Buffer.from(seed.padEnd(32, '.')).subarray(0, 32).toString('base64url')}:${username}@atrium.example`;

async function signedUp(deps: ApexDeps, username: string, name = 'Priya', then?: string) {
  const person = browser(deps);
  const password = passwordFor(username, `${username} password`);
  const made = await person.send('/sign-up', {
    name,
    username,
    password,
    confirm: password,
    ...(then ? { then } : {}),
  });
  return { person, password, made };
}

describe('the service’s own site', () => {
  it('makes an account, shows the recovery key once, then the person’s Atriums', async () => {
    const { deps } = service();
    const { person, made } = await signedUp(deps, 'priya');
    expect(made.status).toBe(200);
    const page = await made.text();
    expect(page).toContain('Save your recovery key');
    expect(page).toMatch(/[0-9A-Z]{4}-[0-9A-Z]{4}-/);
    expect(person.cookie()).toMatch(/^__Host-atrium-account=priya\./);

    const home = await (await person.send('/')).text();
    expect(home).toContain('Hello, Priya');
    expect(home).toContain('You are not in an Atrium yet');
    expect(home).not.toContain('You have no recovery key yet');
  });

  it('gives each username to one person only, and checks it the way every Atrium does', async () => {
    const { deps } = service();
    await signedUp(deps, 'priya');
    const again = await signedUp(deps, 'priya', 'Another Priya');
    expect(again.made.status).toBe(400);
    expect(await again.made.text()).toContain('The username priya is taken. Choose another.');
    for (const username of ['priya-k', 'admin', 'a'.repeat(31)]) {
      const refused = await signedUp(deps, username);
      expect(refused.made.status).toBe(400);
    }
  });

  it('starts an Atrium with its maker as administrator, and signs them in there', async () => {
    const { deps, families, codes } = service();
    const { person } = await signedUp(deps, 'priya');
    const started = await person.send('/start', { name: 'Smith-Family' });
    expect(started.status).toBe(303);
    const location = new URL(started.headers.get('location') ?? '');
    expect(location.origin).toBe('https://smith-family.atrium.example');
    expect(location.pathname).toBe('/account/continue');
    expect(location.searchParams.get('next')).toBe('/admin');
    expect(codes.get(location.searchParams.get('code') ?? '')).toBe('priya@smith-family');
    expect(families.get('smith-family')?.admin).toBe('priya');

    const taken = await person.send('/start', { name: 'smith-family' });
    expect(await taken.text()).toContain('smith-family.atrium.example is taken');
    const home = await (await person.send('/')).text();
    expect(home).toContain('/continue?group=smith-family');
  });

  it('opens an Atrium the person is in, and refuses one they are not in', async () => {
    const { deps } = service();
    const { person } = await signedUp(deps, 'priya');
    await person.send('/start', { name: 'smith' });
    const back = await person.send('/continue?group=smith&next=%2Faccount');
    expect(back.headers.get('location')).toContain('https://smith.atrium.example/account/continue');
    const other = browser(deps);
    expect((await other.send('/continue?group=smith')).headers.get('location')).toBe(
      `/sign-in?then=${encodeURIComponent('/continue?group=smith')}`,
    );
    const { person: ravi } = await signedUp(deps, 'ravi', 'Ravi');
    const refused = await ravi.send('/continue?group=smith');
    expect(refused.status).toBe(403);
  });

  it('joins with an invitation: the same username in every group', async () => {
    const { deps, families } = service();
    const { person: priya } = await signedUp(deps, 'priya');
    await priya.send('/start', { name: 'smith' });
    await priya.send('/start', { name: 'college' });
    const { person: ravi } = await signedUp(deps, 'ravi', 'Ravi');
    // Ravi starts in his own group, then is invited to both of Priya's.
    families.get('smith')?.invites.add('atl_smithinvite0123456789abcdef');
    families.get('college')?.invites.add('atl_collegeinvite0123456789abcd');

    const invited = await ravi.send('/join?group=smith&invite=atl_smithinvite0123456789abcdef');
    const page = await invited.text();
    expect(page).toContain('You will join as <strong>Ravi</strong>');
    expect(page).toContain('your username <strong>ravi</strong>');
    const joined = await ravi.send('/join', {
      group: 'smith',
      invite: 'atl_smithinvite0123456789abcdef',
    });
    expect(joined.headers.get('location')).toContain(
      'https://smith.atrium.example/account/continue',
    );
    await ravi.send('/join', { group: 'college', invite: 'atl_collegeinvite0123456789abcd' });
    expect([...(families.get('smith')?.members.keys() ?? [])]).toContain('ravi');
    expect([...(families.get('college')?.members.keys() ?? [])]).toContain('ravi');
    const home = await (await ravi.send('/')).text();
    expect(home).toContain('/continue?group=smith');
    expect(home).toContain('/continue?group=college');

    // A used invitation is gone.
    const used = await ravi.send('/join?group=smith&invite=atl_smithinvite0123456789abcdef');
    expect(used.status).toBe(404);
  });

  it('lets someone who was removed join again with a new invitation', async () => {
    const { deps, families } = service();
    const { person: priya } = await signedUp(deps, 'priya');
    await priya.send('/start', { name: 'smith' });
    const { person: ravi } = await signedUp(deps, 'ravi', 'Ravi');
    families.get('smith')?.invites.add('atl_first0123456789abcdefghijkl');
    await ravi.send('/join', { group: 'smith', invite: 'atl_first0123456789abcdefghijkl' });
    // Removed by the administrator; his list has not caught up.
    families.get('smith')?.members.delete('ravi');

    families.get('smith')?.invites.add('atl_again0123456789abcdefghijkl');
    const invited = await ravi.send('/join?group=smith&invite=atl_again0123456789abcdefghijkl');
    expect(invited.status).toBe(200);
    expect(await invited.text()).toContain('You will join as <strong>Ravi</strong>');
    const joined = await ravi.send('/join', {
      group: 'smith',
      invite: 'atl_again0123456789abcdefghijkl',
    });
    expect(joined.headers.get('location')).toContain(
      'https://smith.atrium.example/account/continue',
    );
    expect(families.get('smith')?.members.has('ravi')).toBe(true);
  });

  it('brings someone without an account through making one, back to the invitation', async () => {
    const { deps, families } = service();
    const { person: priya } = await signedUp(deps, 'priya');
    await priya.send('/start', { name: 'smith' });
    families.get('smith')?.invites.add('atl_smithinvite0123456789abcdef');
    const join = '/join?group=smith&invite=atl_smithinvite0123456789abcdef';

    const stranger = browser(deps);
    const landing = await (await stranger.send(join)).text();
    expect(landing).toContain('Join smith’s Atrium');
    expect(landing).toContain(`name="then" value="${join.replaceAll('&', '&amp;')}"`);
    const { made } = await signedUp(deps, 'sasha', 'Sasha', join);
    expect(await made.text()).toContain(`href="${join.replaceAll('&', '&amp;')}"`);
  });

  it('signs in with the password, and locks a username after five wrong ones', async () => {
    const { deps } = service();
    const { password } = await signedUp(deps, 'priya');
    const person = browser(deps);
    const wrong = await person.send('/sign-in', {
      username: 'priya',
      password: passwordFor('priya', 'not it'),
    });
    expect(wrong.status).toBe(401);
    expect(await wrong.text()).toContain('That username and password do not match.');
    const unknown = await person.send('/sign-in', {
      username: 'nobody',
      password: passwordFor('nobody', 'x'),
    });
    expect(await unknown.text()).toContain('That username and password do not match.');
    const right = await person.send('/sign-in', { username: 'Priya', password });
    expect(right.status).toBe(303);
    expect(right.headers.get('location')).toBe('/');
  });

  it('signs a browser out of its Atriums when it signs out of the account', async () => {
    const { deps, signedInVia } = service();
    const { person } = await signedUp(deps, 'priya');
    await person.send('/start', { name: 'smith' });
    const laptop = signedInVia.get('smith');
    expect(laptop?.size).toBe(1);
    // Another browser opens the same Atrium.
    const phone = browser(deps);
    await phone.send('/sign-in', {
      username: 'priya',
      password: passwordFor('priya', 'priya password'),
    });
    await phone.send('/continue?group=smith');
    expect(signedInVia.get('smith')?.size).toBe(2);

    await person.send('/sign-out', {});
    // Only the laptop's sign-in ended there; the phone stays in.
    expect(signedInVia.get('smith')?.size).toBe(1);
    expect((await phone.send('/continue?group=smith')).headers.get('location')).toContain(
      'smith.atrium.example/account/continue',
    );
  });

  it('signs out when sent from one of its Atriums, and asks first when sent from anywhere else', async () => {
    const { deps, signedInVia } = service();
    const { person } = await signedUp(deps, 'priya');
    await person.send('/start', { name: 'smith' });
    const cookie = person.cookie();
    const arrive = (site: string) =>
      apex(new Request(`${SITE}/sign-out`, { headers: { cookie, 'sec-fetch-site': site } }), deps);

    // A link on another site cannot sign anyone out: it asks.
    const asked = await arrive('cross-site');
    expect(asked.status).toBe(200);
    expect(await asked.text()).toContain('Sign out of Test Cloud?');
    expect(signedInVia.get('smith')?.size).toBe(1);

    // "Sign out" in an Atrium arrives same-site: signed out of the account and of the Atrium.
    const out = await arrive('same-site');
    expect(out.headers.get('location')).toBe('/');
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(signedInVia.get('smith')?.size).toBe(0);
    expect(
      await (await apex(new Request(`${SITE}/`, { headers: { cookie } }), deps)).text(),
    ).toContain('Create your account');
  });

  it('signs every other browser out of its Atriums when the password changes', async () => {
    const { deps, signedInVia } = service();
    const { person, password } = await signedUp(deps, 'priya');
    await person.send('/start', { name: 'smith' });
    const phone = browser(deps);
    await phone.send('/sign-in', { username: 'priya', password });
    await phone.send('/continue?group=smith');
    expect(signedInVia.get('smith')?.size).toBe(2);

    const next = passwordFor('priya', 'a new one');
    await person.send('/account/password', { current: password, password: next, confirm: next });
    expect(signedInVia.get('smith')?.size).toBe(0);
    // This browser opens it again through its new sign-in; the phone has to sign in.
    expect((await person.send('/continue?group=smith')).status).toBe(303);
    expect(signedInVia.get('smith')?.size).toBe(1);
    expect((await phone.send('/continue?group=smith')).headers.get('location')).toMatch(
      /^\/sign-in/,
    );
  });

  it('refuses forms sent from another site', async () => {
    const { deps } = service();
    const response = await apex(
      new Request(`${SITE}/sign-in`, {
        method: 'POST',
        headers: { 'sec-fetch-site': 'cross-site' },
        body: new URLSearchParams({ username: 'priya', password: 'x' }),
      }),
      deps,
    );
    expect(response.status).toBe(403);
  });

  it('lets forms lead to a group’s address, and nowhere else', async () => {
    const { deps } = service();
    const page = await apex(new Request(`${SITE}/`), deps);
    expect(page.headers.get('content-security-policy')).toContain(
      "form-action 'self' https://*.atrium.example;",
    );
    const local = await apex(new Request('http://atrium.example:8788/'), deps);
    expect(local.headers.get('content-security-policy')).toContain(
      "form-action 'self' http://*.atrium.example:8788;",
    );
  });

  it('stops one connection making many accounts a day', async () => {
    const { deps } = service({ perDay: 1 });
    expect((await signedUp(deps, 'first')).made.status).toBe(200);
    expect((await signedUp(deps, 'second')).made.status).toBe(429);
  });

  it('returns after sign-in only to an Atrium or an invitation on this site', () => {
    expect(thenPath('/continue?group=smith&next=/admin')).toBe(
      '/continue?group=smith&next=%2Fadmin',
    );
    expect(thenPath('/join?group=smith&invite=atl_abcdefghijklmnopqrstuv')).toBe(
      '/join?group=smith&invite=atl_abcdefghijklmnopqrstuv',
    );
    for (const value of [
      'https://evil.example/',
      '//evil.example',
      '/account',
      '/continue?group=x',
    ]) {
      expect(thenPath(value)).toBeUndefined();
    }
  });

  it('changes the password, and opens the account with the recovery key', async () => {
    const { deps } = service();
    const { person, password, made } = await signedUp(deps, 'priya');
    const recovery = /([0-9A-Z]{4}(?:-[0-9A-Z]{4}){7})/.exec(await made.text())?.[1] ?? '';
    const next = passwordFor('priya', 'second password');
    const changed = await person.send('/account/password', {
      current: password,
      password: next,
      confirm: next,
    });
    expect(changed.headers.get('location')).toBe('/account?done=password');

    const third = passwordFor('priya', 'third password');
    const forgot = await browser(deps).send('/forgot', {
      username: 'priya',
      recovery,
      password: third,
      confirm: third,
    });
    expect(forgot.status).toBe(303);
    const signIn = await browser(deps).send('/sign-in', { username: 'priya', password: third });
    expect(signIn.status).toBe(303);
  });

  it('deletes an account only once it is in no Atrium, keeping its username taken', async () => {
    const { deps } = service();
    const { person, password } = await signedUp(deps, 'priya');
    await person.send('/start', { name: 'smith' });
    const account = await (await person.send('/account')).text();
    expect(account).not.toContain('action="/account/delete"');

    const { person: ravi, password: raviPassword } = await signedUp(deps, 'ravi', 'Ravi');
    const deleted = await ravi.send('/account/delete', { password: raviPassword });
    expect(deleted.headers.get('location')).toBe('/');
    expect((await signedUp(deps, 'ravi')).made.status).toBe(400);
    expect(password).toBeTruthy();
  });
});
