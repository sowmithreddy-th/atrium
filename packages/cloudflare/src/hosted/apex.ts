import { handleProblem, PASSWORD_PROBLEMS } from '@atrium-ai/core';
import { accountSessionId, type Membership, type Profile, type Result } from './account.js';
import {
  accountPage,
  forgotPage,
  homePage,
  joinPage,
  landingPage,
  messagePage,
  recoveryKeyPage,
  signInPage,
  signOutPage,
  type Where,
} from './account-pages.js';
import { checkFamilyName } from './names.js';
import { respond, type Service } from './pages.js';

/**
 * The service's own address, `<domain>`: one account per person (see `account.ts`), the Atriums
 * they are in, and the doors into them. Each Atrium sends its sign-in, invitations and passwords
 * here (the server's `hosted-accounts.ts`), and this hands a signed-in browser back.
 */

/** One account, as its Durable Object answers. */
export interface AccountDoor {
  create(input: { username: string; name: string; passwordKey: string }): Promise<Result<string>>;
  signIn(passwordKey: string): Promise<Result<string>>;
  session(token: string): Promise<Profile | undefined>;
  signOut(token: string): Promise<void>;
  /** The ids of every sign-in the account has now (see `accountSessionId`). */
  sessionIds(): Promise<string[]>;
  groups(): Promise<Membership[]>;
  newCredential(host: string): Promise<Result<string>>;
  addGroup(token: string, name: string, credential: string): Promise<Result<null>>;
  credential(token: string, name: string): Promise<Result<string | null>>;
  removeGroup(name: string): Promise<void>;
  hasRecoveryKey(): Promise<boolean>;
  makeRecoveryKey(token: string): Promise<Result<string>>;
  changePassword(token: string, current: string, next: string): Promise<Result<string>>;
  recover(recoveryKey: string, next: string): Promise<Result<string>>;
  remove(token: string, passwordKey: string): Promise<Result<null>>;
}

/** One family's Atrium, as its Durable Object answers. */
export interface FamilyDoor {
  /** Takes the name for a new Atrium: false if it is taken or was ever used. */
  claim(name: string): Promise<boolean>;
  setUp(
    name: string,
    input: { displayName: string; handle: string; password: string },
  ): Promise<{ member: string } | { problem: string }>;
  /** A one-time code signing a browser in there; `via` is the account sign-in it came from. */
  handOff(handle: string, password: string, via: string): Promise<string | undefined>;
  /** Signs out the browsers whose account sign-ins these were. */
  signOutVia(via: readonly string[]): Promise<number>;
  /** Whether an invitation can still be used. */
  invitation(token: string): Promise<boolean>;
  acceptInvite(
    token: string,
    input: { name: string; handle: string; password: string },
  ): Promise<{ member: string } | { problem: string } | 'gone'>;
}

export interface ApexDeps {
  readonly service: Service;
  account(username: string): AccountDoor;
  family(name: string): FamilyDoor;
  /** Counts one more of `kind` for this address today; false past the day's limit. */
  allow(kind: 'account' | 'atrium', address: string): Promise<boolean>;
  /** Cloudflare Turnstile's answer for the form, true when the service runs no check. */
  human(token: string, address: string): Promise<boolean>;
}

const COOKIE = 'atrium-account';
const SECURE_COOKIE = '__Host-atrium-account';
/** As long as the account keeps an unused sign-in (account.ts). */
const COOKIE_AGE = 30 * 86_400;

/** The paths a sign-in may return to on this site: back into an Atrium, or joining one. */
export function thenPath(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const [path, query = ''] = value.split('?', 2);
  if (path !== '/continue' && path !== '/join') return undefined;
  const params = new URLSearchParams(query);
  const group = params.get('group') ?? '';
  const checked = checkFamilyName(group);
  if (!('name' in checked) || checked.name !== group) {
    return undefined;
  }
  if (path === '/join') {
    const invite = params.get('invite') ?? '';
    return /^atl_[A-Za-z0-9_-]{20,100}$/.test(invite)
      ? `/join?${new URLSearchParams({ group, invite })}`
      : undefined;
  }
  const next = params.get('next');
  return `/continue?${new URLSearchParams({ group, ...(next ? { next } : {}) })}`;
}

export async function apex(request: Request, deps: ApexDeps): Promise<Response> {
  const { service } = deps;
  const url = new URL(request.url);
  const secure = url.protocol === 'https:';
  const where: Where = { families: `${url.protocol}//*.${service.domain}${port(url)}` };
  const show = (content: Parameters<typeof respond>[0], status = 200) => respond(content, status);
  const groupOrigin = (name: string) => `${url.protocol}//${name}.${service.domain}${port(url)}`;
  const address = request.headers.get('cf-connecting-ip') ?? 'unknown';

  if (url.pathname === '/healthz') {
    return Response.json({ status: 'ok' });
  }

  // Who is signed in on this browser.
  const signedIn = await (async () => {
    const value = cookie(request, secure ? SECURE_COOKIE : COOKIE);
    const dot = value?.indexOf('.') ?? -1;
    if (!value || dot <= 0) return undefined;
    const username = value.slice(0, dot);
    const token = value.slice(dot + 1);
    if (handleProblem(username)) return undefined;
    const door = deps.account(username);
    const profile = await door.session(token);
    return profile ? { profile, token, door } : undefined;
  })();

  const keep = (username: string, token: string, location: string) =>
    redirect(location, {
      'set-cookie': `${secure ? SECURE_COOKIE : COOKIE}=${username}.${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${COOKIE_AGE}${secure ? '; Secure' : ''}`,
    });
  const forget = (location: string) =>
    redirect(location, {
      'set-cookie': `${secure ? SECURE_COOKIE : COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`,
    });

  if (request.method === 'POST' && !fromThisPage(request, url)) {
    return new Response('This form can only be sent from its own page.\n', { status: 403 });
  }
  const form = request.method === 'POST' ? await fields(request) : {};

  /** Sends someone signed out to sign in (or make an account), returning to `then` after. */
  const needSignIn = (then: string | undefined) =>
    redirect(`/sign-in${then ? `?then=${encodeURIComponent(then)}` : ''}`);

  switch (`${request.method} ${url.pathname}`) {
    case 'GET /': {
      const then = thenPath(url.searchParams.get('then'));
      if (!signedIn) {
        return show(landingPage(service, where, { then, ...(await invitedTo(then)) }));
      }
      return showHome(signedIn);
    }

    case 'POST /sign-up': {
      const then = thenPath(form.then);
      const name = (form.name ?? '').trim();
      const username = (form.username ?? '').trim().toLowerCase();
      const again = async (error: string, status = 400) =>
        show(
          landingPage(service, where, { error, name, username, then, ...(await invitedTo(then)) }),
          status,
        );
      if (!name || name.length > 100) {
        return again('Give your name, up to 100 characters.');
      }
      const problem = handleProblem(username);
      if (problem) {
        return again(problem);
      }
      if ((form.password ?? '') !== (form.confirm ?? '')) {
        return again(PASSWORD_PROBLEMS.mismatch);
      }
      if (!(await deps.human(form['cf-turnstile-response'] ?? '', address))) {
        return again('The check that you are a person did not pass. Try again.');
      }
      if (!(await deps.allow('account', address))) {
        return again(
          'Too many accounts were made from your internet connection today. Try again tomorrow.',
          429,
        );
      }
      const made = await deps
        .account(username)
        .create({ username, name, passwordKey: form.password ?? '' });
      if ('error' in made) {
        return again(made.error);
      }
      // The recovery key first: without it a forgotten password locks them out for good.
      const recovery = await deps.account(username).makeRecoveryKey(made.ok);
      const next = then ?? '/';
      if ('error' in recovery) {
        return keep(username, made.ok, next);
      }
      const page = respond(
        recoveryKeyPage(service, where, { recoveryKey: recovery.ok, next }),
        200,
        {
          'set-cookie': `${secure ? SECURE_COOKIE : COOKIE}=${username}.${made.ok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${COOKIE_AGE}${secure ? '; Secure' : ''}`,
        },
      );
      return page;
    }

    case 'GET /sign-in': {
      const then = thenPath(url.searchParams.get('then'));
      if (signedIn) {
        return redirect(then ?? '/');
      }
      return show(signInPage(service, where, { then }));
    }

    case 'POST /sign-in': {
      const then = thenPath(form.then);
      const username = (form.username ?? '').trim().toLowerCase();
      const wrong = (error: string, status = 401) =>
        show(signInPage(service, where, { error, username, then }), status);
      if (handleProblem(username)) {
        return wrong('That username and password do not match.');
      }
      const result = await deps.account(username).signIn(form.password ?? '');
      if ('error' in result) {
        return wrong(result.error, result.kind === 'locked' ? 429 : 401);
      }
      return keep(username, result.ok, then ?? '/');
    }

    case 'GET /sign-out': {
      // Arriving from "Sign out" in one of this service's Atriums: every address under the domain
      // is one of them, so a request the browser marks same-site signs out as the button asked.
      // From anywhere else (a link on another site, or on this computer, where each Atrium's
      // localhost address counts as another site) it asks first, so a link cannot sign anyone out.
      if (!signedIn) {
        return redirect('/');
      }
      const site = request.headers.get('sec-fetch-site');
      if (site === 'same-site' || site === 'same-origin') {
        await signedIn.door.signOut(signedIn.token);
        await endInGroups(signedIn.door, [await accountSessionId(signedIn.token)]);
        return forget('/');
      }
      return show(signOutPage(service, where, { profile: signedIn.profile }));
    }

    case 'POST /sign-out': {
      if (signedIn) {
        await signedIn.door.signOut(signedIn.token);
        // Out of every Atrium this browser opened through the account, too.
        await endInGroups(signedIn.door, [await accountSessionId(signedIn.token)]);
      }
      const then = thenPath(form.then);
      return forget(then ? `/sign-in?then=${encodeURIComponent(then)}` : '/');
    }

    case 'GET /forgot':
      return show(forgotPage(service, where));

    case 'POST /forgot': {
      const username = (form.username ?? '').trim().toLowerCase();
      const again = (error: string, status = 400) =>
        show(forgotPage(service, where, { error, username }), status);
      if ((form.password ?? '') !== (form.confirm ?? '')) {
        return again(PASSWORD_PROBLEMS.mismatch);
      }
      if (handleProblem(username)) {
        return again('That recovery key does not match this username.');
      }
      const door = deps.account(username);
      const before = await door.sessionIds();
      const result = await door.recover(form.recovery ?? '', form.password ?? '');
      if ('error' in result) {
        return again(result.error, result.kind === 'locked' ? 429 : 400);
      }
      // Whoever was signed in before, in the account and every Atrium, is signed out.
      await endInGroups(door, before);
      return keep(username, result.ok, '/');
    }

    case 'GET /account': {
      if (!signedIn) return needSignIn(undefined);
      return showAccount(signedIn);
    }

    case 'POST /account/password': {
      if (!signedIn) return needSignIn(undefined);
      if ((form.password ?? '') !== (form.confirm ?? '')) {
        return showAccount(signedIn, { error: PASSWORD_PROBLEMS.mismatch }, 400);
      }
      const before = await signedIn.door.sessionIds();
      const result = await signedIn.door.changePassword(
        signedIn.token,
        form.current ?? '',
        form.password ?? '',
      );
      if ('error' in result) {
        return showAccount(signedIn, { error: result.error }, 400);
      }
      // Every other browser is signed out of the account, so of every Atrium too. This one opens
      // them again through its new sign-in.
      await endInGroups(signedIn.door, before);
      return keep(signedIn.profile.username, result.ok, '/account?done=password');
    }

    case 'POST /account/recovery-key': {
      if (!signedIn) return needSignIn(undefined);
      const result = await signedIn.door.makeRecoveryKey(signedIn.token);
      if ('error' in result) {
        return showAccount(signedIn, { error: result.error }, 400);
      }
      return show(recoveryKeyPage(service, where, { recoveryKey: result.ok, next: '/account' }));
    }

    case 'POST /account/delete': {
      if (!signedIn) return needSignIn(undefined);
      const result = await signedIn.door.remove(signedIn.token, form.password ?? '');
      if ('error' in result) {
        return showAccount(signedIn, { error: result.error }, 400);
      }
      return forget('/');
    }

    case 'POST /start': {
      if (!signedIn) return needSignIn(undefined);
      const typed = String(form.name ?? '');
      const again = (error: string, status = 400) =>
        showHome(signedIn, { error, groupName: typed.slice(0, 30) }, status);
      const checked = checkFamilyName(typed);
      if ('problem' in checked) {
        return again(checked.problem);
      }
      if (!(await deps.human(form['cf-turnstile-response'] ?? '', address))) {
        return again('The check that you are a person did not pass. Try again.');
      }
      if (!(await deps.allow('atrium', address))) {
        return again(
          'Too many Atriums were started from your internet connection today. Try again tomorrow.',
          429,
        );
      }
      const family = deps.family(checked.name);
      if (!(await family.claim(checked.name))) {
        return again(`${checked.name}.${service.domain} is taken. Choose another name.`);
      }
      const host = `${checked.name}.${service.domain}`;
      const credential = await signedIn.door.newCredential(host);
      if ('error' in credential) {
        return again(credential.error);
      }
      const made = await family.setUp(checked.name, {
        displayName: signedIn.profile.name,
        handle: signedIn.profile.username,
        password: credential.ok,
      });
      if ('problem' in made) {
        return again(made.problem);
      }
      const kept = await signedIn.door.addGroup(signedIn.token, checked.name, credential.ok);
      if ('error' in kept) {
        return again(kept.error);
      }
      return enter(signedIn, checked.name, credential.ok, '/admin');
    }

    case 'GET /continue': {
      const group = url.searchParams.get('group') ?? '';
      const then = thenPath(`/continue?${url.searchParams}`);
      if (!then) {
        return show(
          messagePage(service, where, {
            title: 'That link is not right',
            text: 'Open your Atrium from your list of Atriums.',
            link: { href: '/', label: 'Your Atriums' },
          }),
          400,
        );
      }
      if (!signedIn) return needSignIn(then);
      const next = new URLSearchParams(then.split('?')[1]).get('next') ?? '/account';
      const credential = await signedIn.door.credential(signedIn.token, group);
      if ('error' in credential) return needSignIn(then);
      if (!credential.ok) {
        return show(
          messagePage(service, where, {
            title: `You are not in ${group}`,
            text: `Your account, ${signedIn.profile.username}, is not in this Atrium. To join, open the invitation link its administrator sent you.`,
            link: { href: '/', label: 'Your Atriums' },
          }),
          403,
        );
      }
      return enter(signedIn, group, credential.ok, next);
    }

    case 'GET /join': {
      const then = thenPath(`/join?${url.searchParams}`);
      if (!then) {
        return show(linkGone(), 404);
      }
      const params = new URLSearchParams(then.split('?')[1]);
      const group = params.get('group') ?? '';
      const invite = params.get('invite') ?? '';
      const invitation = await deps.family(group).invitation(invite);
      if (!invitation) {
        return show(linkGone(), 404);
      }
      if (!signedIn) {
        return show(landingPage(service, where, { then, invitedTo: group }));
      }
      const joinAgain = () =>
        show(joinPage(service, where, { profile: signedIn.profile, group, invite }));
      const credential = await signedIn.door.credential(signedIn.token, group);
      if ('ok' in credential && credential.ok) {
        // Already in it: straight in. Removed since, with a new invitation: join again.
        return enter(signedIn, group, credential.ok, '/account', joinAgain);
      }
      return joinAgain();
    }

    case 'POST /join': {
      const then = thenPath(
        `/join?${new URLSearchParams({ group: form.group ?? '', invite: form.invite ?? '' })}`,
      );
      if (!then) {
        return show(linkGone(), 404);
      }
      if (!signedIn) return needSignIn(then);
      const params = new URLSearchParams(then.split('?')[1]);
      const group = params.get('group') ?? '';
      const invite = params.get('invite') ?? '';
      const family = deps.family(group);
      const invitation = await family.invitation(invite);
      if (!invitation) {
        return show(linkGone(), 404);
      }
      const credential = await signedIn.door.newCredential(`${group}.${service.domain}`);
      if ('error' in credential) return needSignIn(then);
      const joined = await family.acceptInvite(invite, {
        name: signedIn.profile.name,
        handle: signedIn.profile.username,
        password: credential.ok,
      });
      if (joined === 'gone') {
        return show(linkGone(), 404);
      }
      if ('problem' in joined) {
        return show(
          joinPage(service, where, {
            profile: signedIn.profile,
            group,
            invite,
            error: joined.problem,
          }),
          400,
        );
      }
      const kept = await signedIn.door.addGroup(signedIn.token, group, credential.ok);
      if ('error' in kept) return needSignIn(then);
      return enter(signedIn, group, credential.ok, '/account?done=welcome');
    }
  }
  return new Response('Not found\n', { status: 404 });

  async function invitedTo(then: string | undefined) {
    if (!then?.startsWith('/join?')) return {};
    const group = new URLSearchParams(then.split('?')[1]).get('group');
    return group ? { invitedTo: group } : {};
  }

  async function showHome(
    who: { profile: Profile; door: AccountDoor },
    extra: { error?: string; groupName?: string } = {},
    status = 200,
  ) {
    return show(
      homePage(service, where, {
        profile: who.profile,
        groups: await who.door.groups(),
        origin: groupOrigin,
        hasRecoveryKey: await who.door.hasRecoveryKey(),
        ...extra,
      }),
      status,
    );
  }

  async function showAccount(
    who: { profile: Profile; door: AccountDoor },
    extra: { error?: string } = {},
    status = 200,
  ) {
    const done =
      url.searchParams.get('done') === 'password' ? 'Your password is changed.' : undefined;
    return show(
      accountPage(service, where, {
        profile: who.profile,
        groups: await who.door.groups(),
        hasRecoveryKey: await who.door.hasRecoveryKey(),
        done,
        ...extra,
      }),
      status,
    );
  }

  /** Signs these account sign-ins out of every Atrium the account is in. */
  async function endInGroups(door: AccountDoor, via: readonly string[]) {
    if (via.length === 0) return;
    const groups = await door.groups();
    // One Atrium that cannot be reached does not stop the others; its sessions end on their own.
    await Promise.allSettled(groups.map((group) => deps.family(group.name).signOutVia(via)));
  }

  /** Signs the browser in to an Atrium the person is in, and opens `next` there. */
  async function enter(
    who: { profile: Profile; door: AccountDoor; token: string },
    group: string,
    credential: string,
    next: string,
    /** What to show instead when they are no longer in it, such as the page joining it again. */
    orElse?: () => Response,
  ) {
    const code = await deps
      .family(group)
      .handOff(who.profile.username, credential, await accountSessionId(who.token));
    if (!code) {
      // Removed from it, or it was deleted: it leaves their list.
      await who.door.removeGroup(group);
      if (orElse) return orElse();
      return show(
        messagePage(service, where, {
          title: `You are no longer in ${group}`,
          text: 'This Atrium was deleted, or its administrator removed you. It has left your list.',
          link: { href: '/', label: 'Your Atriums' },
        }),
        410,
      );
    }
    return redirect(
      `${groupOrigin(group)}/account/continue?${new URLSearchParams({ code, next })}`,
    );
  }

  function linkGone() {
    return messagePage(service, where, {
      title: 'This invitation has expired or was already used',
      text: 'Ask whoever invited you for a new link.',
      link: { href: '/', label: service.name },
    });
  }
}

function port(url: URL): string {
  return url.port ? `:${url.port}` : '';
}

function redirect(location: string, headers: Record<string, string> = {}): Response {
  return new Response(null, {
    status: 303,
    headers: { location, 'cache-control': 'no-store', ...headers },
  });
}

function cookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return undefined;
}

async function fields(request: Request): Promise<Record<string, string>> {
  try {
    const data = await request.formData();
    const out: Record<string, string> = {};
    for (const [key, value] of data) {
      if (typeof value === 'string') out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * True when the form was sent from this site. Browsers say so in Sec-Fetch-Site; the pages send
 * no referrer, so a browser's Origin on its own form reads "null". Without that header (an old
 * browser), Origin must be this site when it names one.
 */
export function fromThisPage(request: Request, url: URL): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) {
    return site === 'same-origin';
  }
  const origin = request.headers.get('origin');
  return !origin || origin === 'null' || origin === url.origin;
}
