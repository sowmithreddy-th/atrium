import { type Atrium, AtriumError, LIMITS, type PersonId, SESSION_TTL } from '@atrium-ai/core';
import { type Context, Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { Page } from '../html.js';
import {
  accountPage,
  NOTICES,
  type Notice,
  PROBLEMS,
  type Problem,
  type SaveSummary,
  signInPage,
} from './pages.js';

type Env = { Variables: { member: PersonId; session: string } };

/** Where each kind of action returns to on the page. */
type Section = 'add' | 'memories' | 'people' | 'assistants' | 'blocked';

/**
 * The members' web page at `/account`. A member signs in with their access key; the browser then
 * holds only a session cookie (HttpOnly, SameSite=Strict, and Secure with the `__Host-` prefix on
 * HTTPS). Every form carries a token derived from the session, and requests another site started
 * are refused. Pages carry no scripts.
 */
export function createAccountRoutes(options: { atrium: Atrium; publicUrl?: string | undefined }) {
  const { atrium, publicUrl } = options;
  const app = new Hono<Env>();

  const isSecure = (c: Context) => new URL(publicUrl ?? c.req.url).protocol === 'https:';
  const cookieName = (c: Context) => (isSecure(c) ? '__Host-atrium-session' : 'atrium-session');

  app.use(async (c, next) => {
    await next();
    c.res.headers.set('Cache-Control', 'no-store');
  });

  // A form posted from another site is refused before anything else runs. Browsers that do not
  // send Sec-Fetch-Site are still held by the SameSite cookie and the form token.
  app.use(async (c, next) => {
    const site = c.req.header('sec-fetch-site');
    if (c.req.method === 'POST' && site && site !== 'same-origin') {
      return c.text('Forms may only be sent from this site.', 403);
    }
    await next();
  });

  async function currentSession(c: Context): Promise<{ token: string; member: PersonId } | null> {
    const token = getCookie(c, cookieName(c));
    const member = token ? await atrium.sessions.authenticate(token) : undefined;
    return token && member ? { token, member } : null;
  }

  function keepCookie(c: Context, token: string) {
    setCookie(c, cookieName(c), token, {
      path: '/',
      httpOnly: true,
      secure: isSecure(c),
      sameSite: 'Strict',
      maxAge: SESSION_TTL.idle / 1000,
    });
  }

  app.get('/sign-in', async (c) => {
    if (await currentSession(c)) {
      return c.redirect('/account', 303);
    }
    return page(c, signInPage({ serverName: atrium.serverName }));
  });

  app.post('/sign-in', async (c) => {
    const body = await c.req.parseBody();
    const key = typeof body.key === 'string' ? body.key.trim() : '';
    const session = key ? await atrium.sessions.start(key) : undefined;
    if (!session) {
      return page(c, signInPage({ serverName: atrium.serverName, failed: true }), 401);
    }
    keepCookie(c, session.token);
    return c.redirect('/account', 303);
  });

  const signedIn = createMiddleware<Env>(async (c, next) => {
    const session = await currentSession(c);
    if (!session) {
      deleteCookie(c, cookieName(c), { path: '/', secure: isSecure(c) });
      return c.redirect('/account/sign-in', 303);
    }
    c.set('member', session.member);
    c.set('session', session.token);
    await next();
  });

  app.get('/', signedIn, async (c) => {
    const member = c.var.member;
    keepCookie(c, c.var.session);
    const query = c.req.query();
    const [profile, memories, access, blocks, connections, reads] = await Promise.all([
      atrium.getMember(member),
      atrium.listMemories(member),
      atrium.accessOverview(member),
      atrium.listBlocks(member),
      atrium.connections.list(member),
      atrium.auditLog(member, { limit: 20 }),
    ]);
    return page(
      c,
      accountPage({
        form: atrium.sessions.formToken(c.var.session),
        member: profile,
        memories,
        access,
        blocks,
        connections,
        reads,
        ...readStatus(query),
      }),
    );
  });

  /** A form action: checks the form token, runs it, and returns to the page with its result. */
  const act = (
    section: Section,
    run: (c: Context<Env>, form: Record<string, string>) => Promise<string>,
  ) =>
    async function handle(c: Context<Env>) {
      const raw = await c.req.parseBody();
      const form: Record<string, string> = {};
      for (const [name, value] of Object.entries(raw)) {
        if (typeof value === 'string') {
          form[name] = value;
        }
      }
      if (!atrium.sessions.checkFormToken(c.var.session, form.form ?? '')) {
        return back(c, 'error=expired', section);
      }
      try {
        return back(c, await run(c, form), section);
      } catch (error) {
        return back(c, `error=${problemFor(error)}`, section);
      }
    };

  app.post('/sign-out', signedIn, async (c) => {
    const raw = await c.req.parseBody();
    if (atrium.sessions.checkFormToken(c.var.session, String(raw.form ?? ''))) {
      await atrium.sessions.end(c.var.session);
      deleteCookie(c, cookieName(c), { path: '/', secure: isSecure(c) });
      return c.redirect('/account/sign-in', 303);
    }
    return back(c, 'error=expired', 'add');
  });

  app.post(
    '/memories',
    signedIn,
    act('add', async (c, form) => {
      const statements = (form.statements ?? '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      if (statements.length === 0 || statements.length > LIMITS.statementsPerCall) {
        throw new AtriumError('invalid', 'Write 1 to 50 facts, one per line.');
      }
      const results = await atrium.remember(c.var.member, statements);
      const count = (test: (result: (typeof results)[number]) => boolean) =>
        results.filter(test).length;
      const shared = count((r) => r.status === 'stored' && r.memory.placement === 'shared');
      const kept = count((r) => r.status === 'stored' && r.memory.placement === 'private');
      return `saved=${shared}.${kept}.${count((r) => r.status === 'refused')}`;
    }),
  );

  app.post(
    '/memories/:id/placement',
    signedIn,
    act('memories', async (c, form) => {
      const placement = form.placement;
      if (placement !== 'shared' && placement !== 'private') {
        throw new AtriumError('invalid', 'Choose shared or private.');
      }
      await atrium.setPlacement(c.var.member, c.req.param('id') ?? '', placement);
      return `done=memory-${placement}`;
    }),
  );

  app.post(
    '/memories/:id/delete',
    signedIn,
    act('memories', async (c) => {
      await atrium.forget(c.var.member, c.req.param('id') ?? '');
      return 'done=memory-deleted';
    }),
  );

  app.post(
    '/people/request',
    signedIn,
    act('people', async (c, form) => {
      await atrium.requestAccess(c.var.member, (form.person ?? '').trim());
      return 'done=requested';
    }),
  );

  app.post(
    '/people/:person/approve',
    signedIn,
    act('people', async (c) => {
      await atrium.approve(c.var.member, c.req.param('person') ?? '');
      return 'done=approved';
    }),
  );

  app.post(
    '/people/:person/remove',
    signedIn,
    act('people', async (c) => {
      await atrium.remove(c.var.member, c.req.param('person') ?? '');
      return 'done=removed';
    }),
  );

  app.post(
    '/people/:person/leave',
    signedIn,
    act('people', async (c) => {
      await atrium.leave(c.var.member, c.req.param('person') ?? '');
      return 'done=left';
    }),
  );

  app.post(
    '/blocks',
    signedIn,
    act('blocked', async (c, form) => {
      await atrium.block(c.var.member, (form.person ?? '').trim());
      return 'done=blocked';
    }),
  );

  app.post(
    '/blocks/:person/remove',
    signedIn,
    act('blocked', async (c) => {
      await atrium.unblock(c.var.member, c.req.param('person') ?? '');
      return 'done=unblocked';
    }),
  );

  app.post(
    '/assistants/:id/remove',
    signedIn,
    act('assistants', async (c) => {
      await atrium.connections.remove(c.var.member, c.req.param('id') ?? '');
      return 'done=disconnected';
    }),
  );

  return app;
}

function page(c: Context, content: Page, status: 200 | 401 = 200) {
  c.header('Content-Security-Policy', content.csp);
  return c.html(content.html, status);
}

function back(c: Context, query: string, section: Section) {
  return c.redirect(`/account?${query}#${section}`, 303);
}

function problemFor(error: unknown): Problem {
  if (error instanceof AtriumError) {
    return Object.hasOwn(PROBLEMS, error.code) ? (error.code as Problem) : 'invalid';
  }
  console.error(error);
  return 'internal';
}

/** Reads the result of the last action from the address. Only known values are used. */
function readStatus(query: Record<string, string>): {
  notice?: Notice;
  problem?: Problem;
  saved?: SaveSummary;
} {
  const { done = '', error = '', saved = '' } = query;
  if (Object.hasOwn(PROBLEMS, error)) {
    return { problem: error as Problem };
  }
  const counts = /^(\d{1,2})\.(\d{1,2})\.(\d{1,2})$/.exec(saved);
  if (counts) {
    return {
      saved: { shared: Number(counts[1]), private: Number(counts[2]), refused: Number(counts[3]) },
    };
  }
  return Object.hasOwn(NOTICES, done) ? { notice: done as Notice } : {};
}
