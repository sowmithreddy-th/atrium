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
 * An address made from a group's name, for people who did not choose one: "The Sharmas" is
 * `the-sharmas`. Letters outside a to z are left out; a name with none is `group`.
 */
export function addressFrom(title: string): string {
  const words = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return words || 'group';
}

/** The addresses tried for a name, in order, until one is free: the name, then with a number. */
export function addressesFor(title: string, random: () => string): string[] {
  const base = addressFrom(title);
  return [base, ...[2, 3, 4, 5].map((n) => `${base}-${n}`), `${base}-${random()}`];
}

/**
 * A person's groups, in their home: `/groups` and `/g/<name>`. Every change is asked of the group
 * itself (see home.ts `HomeGroups`), which checks who may make it.
 */
export function createGroupRoutes(options: {
  home: HomeHosting;
  sessions: WebSessions;
  publicUrl?: string | undefined;
  /** Photo versions by person id, when photos are on. */
  photos?: (() => Promise<ReadonlyMap<string, string>>) | undefined;
  personId?: ((username: string) => string) | undefined;
  /**
   * One person at a time the member does not share with, in any group (Atrium.withhold): who
   * they are by username, and stopping or starting again.
   */
  /**
   * How much each person shares with the member, by id (missing: none now), and how much the
   * member shares with one group: the numbers beside everyone's name, as Clonaar's cast list has.
   */
  counts?:
    | {
        others(): Promise<ReadonlyMap<string, number>>;
        mine(group: string): Promise<number>;
      }
    | undefined;
  sharing?:
    | {
        withheld(): Promise<ReadonlySet<string>>;
        stop(username: string): Promise<void>;
        again(username: string): Promise<void>;
      }
    | undefined;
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
  const to = (c: Context, path: string, query: string, part?: string) =>
    c.redirect(`${path}?${query}${part ? `#${part}` : ''}`, 303);
  const result = (problem: GroupProblem | undefined, done: string) =>
    problem ? `error=${problem}` : `done=${done}`;

  /** A form for one group: the form token checked, the name checked, then `run`. */
  // `part`: the section the press came from, so the page opens there again with its message.
  const act =
    (
      run: (c: Context<WebEnv>, name: string, form: Record<string, string>) => Promise<string>,
      part?: string,
    ) =>
    async (c: Context<WebEnv>) => {
      const name = c.req.param('name') ?? '';
      const form = await formFields(c);
      const path = `/g/${encodeURIComponent(name)}`;
      if (!GROUP_NAME.test(name)) {
        return to(c, '/groups', 'error=gone');
      }
      if (!sessions.checkFormToken(c.var.session, form.form ?? '')) {
        return to(c, path, 'error=expired', part);
      }
      const query = await run(c, name, form);
      // Out of the group: its page is not theirs any more.
      const out = query === 'done=left' || query === 'done=ended';
      return to(c, out ? '/groups' : path, query, out ? undefined : part);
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
    const chosen = (form.name ?? '').trim().toLowerCase();
    const again = (problem: string) =>
      page(
        c,
        groupsPage({
          form: sessions.formToken(c.var.session),
          groups: [],
          problem,
          title,
          name: chosen,
        }),
        400,
      );
    if (!sessions.checkFormToken(c.var.session, form.form ?? '')) {
      return to(c, '/groups', 'error=expired');
    }
    if (!title || title.length > 100) {
      return again('title');
    }
    if (chosen && !GROUP_NAME.test(chosen)) {
      return again('name');
    }
    // An address someone chose is theirs or nothing; one made from the name finds a free one.
    const tries = chosen
      ? [chosen]
      : addressesFor(title, () => Math.random().toString(36).slice(2, 8));
    for (const name of tries) {
      const problem = await groups.start(name, title);
      if (!problem) {
        return to(c, `/g/${name}`, 'done=started');
      }
      if (problem !== 'taken' || chosen) {
        return again(problem);
      }
    }
    return again('busy');
  });

  app.get('/g/:name', signedIn, async (c) => {
    const name = c.req.param('name');
    const group = GROUP_NAME.test(name) ? await groups.view(name) : undefined;
    if (!group) {
      return page(c, notInIt(), 404);
    }
    sessions.keep(c, c.var.session);
    const link = await groups.invite(name);
    const origin = siteOrigin(c, options.publicUrl);
    return page(
      c,
      groupPage({
        form: sessions.formToken(c.var.session),
        group,
        username: home.username,
        photos: options.photos ? await options.photos().catch(() => undefined) : undefined,
        personId: options.personId,
        withheld: options.sharing
          ? await options.sharing.withheld().catch(() => undefined)
          : undefined,
        counts: options.counts
          ? await Promise.all([options.counts.others(), options.counts.mine(name)])
              .then(([others, mine]) => ({ others, mine }))
              .catch(() => undefined)
          : undefined,
        invite:
          typeof link === 'string'
            ? undefined
            : {
                url: `${origin}/g/${name}/join?${new URLSearchParams({ invite: link.secret })}`,
                expiresAt: link.expiresAt,
              },
        notice: c.req.query('done'),
        problem: c.req.query('error'),
      }),
    );
  });

  // A new link for the group, ending the old one: for a link that reached the wrong person.
  app.post(
    '/g/:name/invite',
    signedIn,
    act(async (_c, name) => {
      const link = await groups.newLink(name);
      return typeof link === 'string' ? `error=${link}` : 'done=new-link';
    }, 'invite'),
  );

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
    if (invitation.removed) {
      return page(c, removedFrom(invitation.title), 403);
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
    if (problem === 'removed') {
      return page(c, removedFrom(), 403);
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
    }, 'sharing'),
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
    '/g/:name/admins/dismiss',
    signedIn,
    act(async (_c, name, form) =>
      result(await groups.dismissAdmin(name, form.person ?? ''), 'admin-dismissed'),
    ),
  );
  // Not sharing with one person, from their row: anyone in the group may, about anyone else in it.
  const sharing = options.sharing;
  if (sharing) {
    const inIt = async (name: string, username: string) =>
      username !== home.username &&
      ((await groups.view(name))?.people.some((person) => person.username === username) ?? false);
    app.post(
      '/g/:name/withhold',
      signedIn,
      act(async (_c, name, form) => {
        const username = form.person ?? '';
        if (!(await inIt(name, username))) return 'error=gone';
        await sharing.stop(username);
        return 'done=withheld';
      }, 'people'),
    );
    app.post(
      '/g/:name/share-again',
      signedIn,
      act(async (_c, _name, form) => {
        await sharing.again(form.person ?? '');
        return 'done=shared-again';
      }, 'people'),
    );
  }
  app.post(
    '/g/:name/let-back',
    signedIn,
    act(async (_c, name, form) =>
      result(await groups.letBack(name, form.person ?? ''), 'let-back'),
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
    }, 'manage'),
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

function removedFrom(title?: string) {
  return groupGonePage({
    title: title ? `You were taken out of ${title}` : 'You were taken out of this group',
    text: 'Its link does not let you back in. If you should be in it, ask whoever runs the group to let you back in.',
  });
}

function linkGone() {
  return groupGonePage({
    title: 'This invitation link no longer works',
    text: 'A link works for 7 days, and stops when someone makes a new one. Ask someone in the group to send you the link again.',
  });
}
