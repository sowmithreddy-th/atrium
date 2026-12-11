import { type Context, Hono } from 'hono';
import type { GroupProblem, HomeHosting } from '../home.js';
import {
  formFields,
  noStore,
  page,
  sameSiteForms,
  siteOrigin,
  type WebEnv,
  type WebSessions,
} from '../web/session.js';
import { groupGonePage, groupPage, groupsPage, joinGroupPage } from './pages.js';

/** A group's name in its address: what core takes as an audience. */
export const GROUP_NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** An invitation link's secret. */
const INVITE = /^atg_[A-Za-z0-9_-]{20,100}$/;

/**
 * A person's groups, in their home: `/groups` and `/g/<name>`. Every change is asked of the group
 * itself (see home.ts `HomeGroups`), which checks who may make it.
 */
export function createGroupRoutes(options: {
  home: HomeHosting;
  sessions: WebSessions;
  publicUrl?: string | undefined;
}) {
  const { home, sessions } = options;
  const groups = home.groups;
  const app = new Hono<WebEnv>();
  const signedIn = sessions.signedIn('here');
  // Mounted at the root beside every other route, so these reach only the groups' own pages.
  for (const path of ['/groups', '/g/*']) {
    app.use(path, noStore, sameSiteForms);
  }

  /** Back to a page with a result, as a word the page turns into a sentence. */
  const to = (c: Context, path: string, query: string) => c.redirect(`${path}?${query}`, 303);
  const result = (problem: GroupProblem | undefined, done: string) =>
    problem ? `error=${problem}` : `done=${done}`;

  /** A form for one group: the form token checked, the name checked, then `run`. */
  const act =
    (run: (c: Context<WebEnv>, name: string, form: Record<string, string>) => Promise<string>) =>
    async (c: Context<WebEnv>) => {
      const name = c.req.param('name') ?? '';
      const form = await formFields(c);
      const path = `/g/${encodeURIComponent(name)}`;
      if (!GROUP_NAME.test(name)) {
        return to(c, '/groups', 'error=gone');
      }
      if (!sessions.checkFormToken(c.var.session, form.form ?? '')) {
        return to(c, path, 'error=expired');
      }
      const query = await run(c, name, form);
      // Out of the group: its page is not theirs any more.
      return to(c, query === 'done=left' || query === 'done=ended' ? '/groups' : path, query);
    };

  app.get('/groups', signedIn, async (c) => {
    sessions.keep(c, c.var.session);
    return page(
      c,
      groupsPage({
        form: sessions.formToken(c.var.session),
        groups: await groups.list(),
        notice: c.req.query('done'),
        problem: c.req.query('error'),
      }),
    );
  });

  app.post('/groups', signedIn, async (c) => {
    const form = await formFields(c);
    const title = (form.title ?? '').trim();
    const name = (form.name ?? '').trim().toLowerCase();
    const again = (problem: string) =>
      page(
        c,
        groupsPage({
          form: sessions.formToken(c.var.session),
          groups: [],
          problem,
          title,
          name,
        }),
        400,
      );
    if (!sessions.checkFormToken(c.var.session, form.form ?? '')) {
      return to(c, '/groups', 'error=expired');
    }
    if (!title || title.length > 100) {
      return again('title');
    }
    if (!GROUP_NAME.test(name)) {
      return again('name');
    }
    const problem = await groups.start(name, title);
    if (problem) {
      return again(problem);
    }
    return to(c, `/g/${name}`, 'done=started');
  });

  app.get('/g/:name', signedIn, async (c) => {
    const name = c.req.param('name');
    const group = GROUP_NAME.test(name) ? await groups.view(name) : undefined;
    if (!group) {
      return page(c, notInIt(), 404);
    }
    sessions.keep(c, c.var.session);
    return page(
      c,
      groupPage({
        form: sessions.formToken(c.var.session),
        group,
        username: home.username,
        notice: c.req.query('done'),
        problem: c.req.query('error'),
      }),
    );
  });

  // The link is shown once, on the page this answers with, and never put in an address.
  app.post('/g/:name/invite', signedIn, async (c) => {
    const name = c.req.param('name');
    const form = await formFields(c);
    if (!GROUP_NAME.test(name)) {
      return to(c, '/groups', 'error=gone');
    }
    if (!sessions.checkFormToken(c.var.session, form.form ?? '')) {
      return to(c, `/g/${name}`, 'error=expired');
    }
    const token = await groups.invite(name);
    if (!token.startsWith('atg_')) {
      return to(c, `/g/${name}`, `error=${token}`);
    }
    const group = await groups.view(name);
    if (!group) {
      return page(c, notInIt(), 404);
    }
    const origin = siteOrigin(c, options.publicUrl);
    return page(
      c,
      groupPage({
        form: sessions.formToken(c.var.session),
        group,
        username: home.username,
        inviteLink: `${origin}/g/${name}/join?${new URLSearchParams({ invite: token })}`,
      }),
    );
  });

  app.get('/g/:name/join', async (c) => {
    const name = c.req.param('name');
    const token = c.req.query('invite') ?? '';
    if (!GROUP_NAME.test(name) || !INVITE.test(token)) {
      return page(c, linkGone(), 404);
    }
    const next = `/g/${name}/join?${new URLSearchParams({ invite: token })}`;
    const session = await sessions.current(c);
    if (!session) {
      // Most people opening an invitation are new: they make their account, and come back here.
      return c.redirect(home.links.signUpFor(next), 303);
    }
    const invitation = await groups.invitation(name, token);
    if (!invitation) {
      return page(c, linkGone(), 404);
    }
    if (invitation.member) {
      return c.redirect(`/g/${name}`, 303);
    }
    sessions.keep(c, session.token);
    return page(
      c,
      joinGroupPage({
        form: sessions.formToken(session.token),
        invitation,
        token,
        problem: c.req.query('error'),
      }),
    );
  });

  app.post('/g/:name/join', signedIn, async (c) => {
    const name = c.req.param('name');
    const form = await formFields(c);
    const token = form.invite ?? '';
    if (!GROUP_NAME.test(name) || !INVITE.test(token)) {
      return page(c, linkGone(), 404);
    }
    const back = `/g/${name}/join?${new URLSearchParams({ invite: token })}`;
    if (!sessions.checkFormToken(c.var.session, form.form ?? '')) {
      return c.redirect(`${back}&error=expired`, 303);
    }
    const problem = await groups.join(name, token, form.share === 'on');
    if (problem === 'gone') {
      return page(c, linkGone(), 404);
    }
    if (problem) {
      return c.redirect(`${back}&error=${problem}`, 303);
    }
    return to(c, `/g/${name}`, 'done=joined');
  });

  app.post(
    '/g/:name/sharing',
    signedIn,
    act(async (_c, name, form) => {
      const on = form.on === 'on';
      return result(await groups.share(name, on), on ? 'sharing-on' : 'sharing-off');
    }),
  );
  app.post(
    '/g/:name/leave',
    signedIn,
    act(async (_c, name) => result(await groups.leave(name), 'left')),
  );
  app.post(
    '/g/:name/remove',
    signedIn,
    act(async (_c, name, form) => result(await groups.remove(name, form.person ?? ''), 'removed')),
  );
  app.post(
    '/g/:name/admins',
    signedIn,
    act(async (_c, name, form) =>
      result(await groups.makeAdmin(name, form.person ?? ''), 'admin-made'),
    ),
  );
  app.post(
    '/g/:name/rename',
    signedIn,
    act(async (_c, name, form) => {
      const title = (form.title ?? '').trim();
      if (!title || title.length > 100) {
        return 'error=title';
      }
      return result(await groups.rename(name, title), 'renamed');
    }),
  );
  app.post(
    '/g/:name/end',
    signedIn,
    act(async (_c, name) => result(await groups.end(name), 'ended')),
  );

  return app;
}

function notInIt() {
  return groupGonePage({
    title: 'You are not in this group',
    text: 'It may have ended, or you may have left it. To join, open the invitation link someone in it sent you.',
  });
}

function linkGone() {
  return groupGonePage({
    title: 'This invitation has expired or was already used',
    text: 'Ask whoever invited you for a new link.',
  });
}
