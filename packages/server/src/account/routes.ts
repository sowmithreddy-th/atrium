import {
  type Atrium,
  AtriumError,
  isStandIn,
  LIMITS,
  MEMORIES_FILE_LIMIT,
  MEMORIES_FORMAT_VERSION,
  type Member,
  memoriesFile,
  memoriesText,
  type OpenKey,
} from '@atrium-ai/core';
import { type Context, Hono } from 'hono';
import type { HomeHosting } from '../home.js';
import { readForm } from '../problems.js';
import type { Announcement } from '../updates.js';
import {
  formFields,
  noStore,
  page,
  returnPath,
  sameSiteForms,
  siteOrigin,
  type WebEnv,
  type WebSessions,
} from '../web/session.js';
import { deviceOf } from './announcement.js';
import { keyPage } from './assistants.js';
import { recoveryKeyPage } from './lock.js';
import {
  accountPage,
  joinPage,
  linkGonePage,
  memoriesPage,
  NOTICES,
  type Notice,
  PROBLEMS,
  type Problem,
  type SaveSummary,
  signInPage,
} from './pages.js';
import { ANSWER_DAYS } from './reads.js';

/** Where each kind of action returns to on the page. */
type Section =
  | 'start'
  | 'add'
  | 'questions'
  | 'memories'
  | 'people'
  | 'assistants'
  | 'name'
  | 'password'
  | 'blocked'
  | 'delete-account';

/**
 * The members' web page at `/account`. Members sign in with their username and password, or with
 * an access key; see `web/session.ts` for how the browser is kept signed in.
 */
export function createAccountRoutes(options: {
  atrium: Atrium;
  sessions: WebSessions;
  publicUrl?: string | undefined;
  /** The makers' current announcement, while the server checks for new versions. */
  announcement?: () => Announcement | undefined;
  /** Whether members may add a photo. */
  photos?: boolean;
  /** This server is one person's home (see home.ts): the service's pages sign them up and in. */
  home?: HomeHosting | undefined;
}) {
  const { atrium, sessions, publicUrl, home } = options;
  const photosOn = options.photos !== false;
  const app = new Hono<WebEnv>();
  const signedIn = sessions.signedIn();

  app.use(noStore);
  app.use(sameSiteForms);

  app.get('/sign-in', async (c) => {
    const next = returnPath(c.req.query('next'));
    if (await sessions.current(c)) {
      return c.redirect(next, 303);
    }
    if (home) {
      return c.redirect(home.links.signIn(next), 303);
    }
    return page(c, signInPage({ serverName: atrium.serverName, next }));
  });

  app.post('/sign-in', async (c) => {
    const form = await formFields(c);
    const next = returnPath(form.next);
    const username = (form.username ?? '').trim();
    try {
      const { member, key } = await atrium.accounts.unlock(
        form.key !== undefined ? { key: form.key } : { username, password: form.password ?? '' },
      );
      await sessions.start(c, member, key);
      return c.redirect(next, 303);
    } catch (error) {
      if (
        error instanceof AtriumError &&
        (error.code === 'forbidden' || error.code === 'rate_limited')
      ) {
        if (home) {
          // The service's sign-in page says what went wrong, by a word, never the details.
          return c.redirect(
            home.links.signIn(next, {
              error: error.code === 'rate_limited' ? 'locked' : 'wrong',
              ...(username ? { username } : {}),
            }),
            303,
          );
        }
        const again = signInPage({
          serverName: atrium.serverName,
          next,
          error: error.message,
          ...(form.key === undefined && username ? { username } : {}),
        });
        return page(c, again, error.code === 'rate_limited' ? 429 : 401);
      }
      throw error;
    }
  });

  app.get('/', signedIn, async (c) => {
    const member = c.var.member;
    sessions.keep(c, c.var.session);
    // In a home, the people are those in the person's groups now, kept up to date as cards first.
    const groupPeople = home ? await home.network.people(member.id) : undefined;
    const [
      memories,
      access,
      blocks,
      connections,
      answered,
      keys,
      hasPassword,
      guideHidden,
      everyone,
      signIns,
      lockStatus,
      hasRecoveryKey,
      readers,
      readersOf,
      canAsk,
      replaced,
      closed,
      photos,
      withheld,
      sharedWithMe,
    ] = await Promise.all([
      atrium.listMemories(member.id, {}, c.var.key),
      atrium.accessOverview(member.id),
      atrium.listBlocks(member.id),
      atrium.connections.list(member.id),
      atrium.answersAbout(member.id, new Date(Date.now() - ANSWER_DAYS * 86_400_000)),
      atrium.countKeys(member.id),
      atrium.accounts.hasPassword(member.id),
      atrium.guideHidden(member.id),
      atrium.listMembers(),
      atrium.accounts.events(member.id),
      atrium.vaults.status(member.id),
      atrium.vaults.hasRecoveryKey(member.id),
      atrium.readers(member.id),
      atrium.readersOf(member.id),
      atrium.peopleToAsk(member.id),
      atrium.listMemories(member.id, { replaced: 'only' }, c.var.key),
      atrium.closedAnnouncement(member.id),
      photosOn ? photoVersionsFor(member.id) : undefined,
      atrium.listWithheld(member.id),
      home?.sharedCounts ? home.sharedCounts().catch(() => undefined) : undefined,
    ]);
    const current = options.announcement?.();
    const announcement = current && current.id !== closed ? current : undefined;
    // A family's Atrium: everyone on it is shown by name, and can be asked without typing a username.
    const names = Object.fromEntries(
      [...everyone, ...(groupPeople ?? [])].map((other) => [other.id, other.displayName]),
    );
    // An invitation nobody has opened yet is not a person to show or ask.
    const others = (groupPeople ?? everyone)
      .filter((other) => other.id !== member.id && !isStandIn(other.id))
      .map((other) => other.id);
    const members = member.admin
      ? everyone.filter((other) => !isStandIn(other.id)).length
      : undefined;
    return page(
      c,
      accountPage({
        form: sessions.formToken(c.var.session),
        member,
        memories,
        replaced,
        access,
        blocks,
        connections,
        answered,
        names,
        photos,
        photosOn,
        others,
        readers,
        readersOf: readersOf.map((other) => other.id),
        canAsk: canAsk.map((other) => other.id),
        withheld: withheld.map((one) => one.person),
        sharedWithMe,
        publicUrl,
        origin: siteOrigin(c, publicUrl),
        keys,
        hasPassword,
        signIns,
        lock: { status: lockStatus, opened: c.var.key !== undefined, hasRecoveryKey },
        guideHidden,
        announcement,
        device: deviceOf(c.req.header('user-agent')),
        ...(members === undefined ? {} : { members }),
        ...readStatus(c.req.query()),
        questions: {
          q: c.req.query('q')?.slice(0, 64),
          after: c.req.query('after')?.slice(0, 64),
          saving: (c.req.query('saving') ?? '').split(',').slice(0, 20),
          saved:
            c.req.query('after') !== undefined && /^[01]\.[01]\.0/.test(c.req.query('saved') ?? ''),
          refused: c.req.query('after') !== undefined && c.req.query('saved') === '0.0.1',
        },
        ...(home ? { home: await homeView() } : {}),
      }),
    );
  });

  /** What a home's pages show of its groups. */
  async function homeView() {
    if (!home) {
      throw new Error('Not a home.');
    }
    return {
      service: home.service,
      groups: await home.groups.list(),
      groupsUrl: home.links.groups,
    };
  }

  /** Which people have a photo, and its version; in a home, those of the people in its groups too. */
  async function photoVersionsFor(member: Member['id']) {
    const own = await atrium.photoVersions();
    if (!home) {
      return own;
    }
    const all = new Map(await home.photoVersions());
    const mine = own.get(member);
    if (mine) {
      all.set(member, mine);
    }
    return all;
  }

  /** A form action: checks the form token, runs it, and returns to the page with its result. */
  const act = (
    /** Where the page returns to, or a way to choose it from the request. */
    within: Section | ((c: Context<WebEnv>, form: Record<string, string>) => Section),
    run: (c: Context<WebEnv>, form: Record<string, string>) => Promise<string>,
  ) =>
    async function handle(c: Context<WebEnv>) {
      const form = await formFields(c);
      const to = returnTo(form.back);
      const section = typeof within === 'function' ? within(c, form) : within;
      if (!sessions.checkFormToken(c.var.session, form.form ?? '')) {
        return back(c, 'error=expired', section, to);
      }
      try {
        return back(c, await run(c, form), section, to);
      } catch (error) {
        return back(c, `error=${problemFor(error)}`, section, to);
      }
    };

  app.post(
    '/announcement/close',
    signedIn,
    act('start', async (c, form) => {
      await atrium.closeAnnouncement(c.var.member.id, form.announcement ?? '');
      return 'done=announcement-closed';
    }),
  );

  app.post(
    '/guide/hide',
    signedIn,
    act('start', async (c) => {
      await atrium.hideGuide(c.var.member.id);
      return 'done=guide-hidden';
    }),
  );

  app.post('/sign-out', signedIn, async (c) => {
    const form = await formFields(c);
    if (sessions.checkFormToken(c.var.session, form.form ?? '')) {
      await atrium.sessions.end(c.var.session);
      sessions.clear(c);
      return c.redirect(home ? home.links.front : '/account/sign-in', 303);
    }
    return back(c, 'error=expired', 'add');
  });

  if (home) {
    /**
     * A new person's first visit: the service's sign-up page checked the name, the username and
     * that a person sent it, and sends it here, to the home of that username. Only an empty home
     * takes it, so a username is had once.
     */
    app.post('/create', async (c) => {
      const form = await formFields(c);
      const username = (form.username ?? '').trim().toLowerCase();
      const name = (form.name ?? '').trim();
      const next = returnPath(form.next);
      const again = (error: string) =>
        c.redirect(
          home.links.signUp({
            error,
            username,
            name,
            ...(next !== '/account' ? { next } : {}),
          }),
          303,
        );
      if (username !== home.username) {
        return again('invalid');
      }
      if ((await atrium.listMembers()).some((member) => !member.elsewhere)) {
        return again('taken');
      }
      let member: Member;
      try {
        member = await atrium.addMember({ handle: username, displayName: name });
      } catch (error) {
        if (error instanceof AtriumError && error.code === 'invalid') {
          return again('invalid');
        }
        throw error;
      }
      try {
        const { key } = await atrium.accounts.setPassword(member.id, form.password ?? '');
        await sessions.start(c, member.id, key);
      } catch (error) {
        // Nothing half made stays: the username is free again for the next try.
        await atrium.removeMember(member.id);
        if (error instanceof AtriumError && error.code === 'invalid') {
          return again('password');
        }
        throw error;
      }
      return c.redirect(next, 303);
    });

    /** A forgotten password: the recovery key opens the home for a new one (core `recover`). */
    app.post('/forgot', async (c) => {
      const form = await formFields(c);
      const username = (form.username ?? '').trim().toLowerCase();
      try {
        const { member, key } = await atrium.accounts.recover(
          username,
          form.recovery ?? '',
          form.password ?? '',
        );
        await sessions.start(c, member, key);
        return c.redirect('/account', 303);
      } catch (error) {
        if (error instanceof AtriumError) {
          const word =
            error.code === 'rate_limited'
              ? 'locked'
              : error.code === 'invalid'
                ? 'password'
                : error.code === 'forbidden'
                  ? 'wrong'
                  : undefined;
          if (word) {
            return c.redirect(home.links.forgot({ error: word, username }), 303);
          }
        }
        throw error;
      }
    });

    /**
     * Deletes the account when its person asks, with their password: they leave every group,
     * and everything of theirs goes, for good.
     */
    app.post('/delete', signedIn, async (c) => {
      const form = await formFields(c);
      if (!sessions.checkFormToken(c.var.session, form.form ?? '')) {
        return back(c, 'error=expired', 'delete-account');
      }
      try {
        await atrium.accounts.unlock({ username: home.username, password: form.password ?? '' });
      } catch (error) {
        if (error instanceof AtriumError && error.code === 'forbidden') {
          return back(c, 'error=delete-wrong-password', 'delete-account');
        }
        if (error instanceof AtriumError && error.code === 'rate_limited') {
          return back(c, `error=${problemFor(error)}`, 'delete-account');
        }
        throw error;
      }
      sessions.clear(c);
      await home.deleteHome();
      return c.redirect(`${home.links.front}?done=deleted`, 303);
    });
  }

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
      const results = await atrium.remember(
        c.var.member.id,
        statements,
        { kind: 'page' },
        c.var.key,
      );
      const count = (test: (result: (typeof results)[number]) => boolean) =>
        results.filter(test).length;
      const shared = count((r) => r.status === 'stored' && r.memory.placement === 'shared');
      const kept = count((r) => r.status === 'stored' && r.memory.placement === 'private');
      const updated = count((r) => r.status === 'stored' && r.replaces !== undefined);
      return `saved=${shared}.${kept}.${count((r) => r.status === 'refused')}.${count((r) => r.status === 'already')}${updated ? `.${updated}` : ''}`;
    }),
  );

  app.post(
    '/questions/:id',
    signedIn,
    act('questions', async (c, form) => {
      const result = await atrium.answerQuestion(
        c.var.member.id,
        c.req.param('id') ?? '',
        { answer: form.answer, reason: form.reason },
        c.var.key,
      );
      // The page then asks the next question not answered yet.
      const next = `&after=${encodeURIComponent(c.req.param('id') ?? '')}`;
      if (result.status === 'refused') {
        return `saved=0.0.1${next}`;
      }
      const counts = result.memory.placement === 'shared' ? '1.0.0' : '0.1.0';
      // An answer that changed an earlier fact says so, as a save does.
      return `saved=${counts}${result.status === 'stored' && result.replaces ? '.0.1' : ''}${next}`;
    }),
  );

  // Everything the member keeps, as a file they can take with them.
  // Everything the member keeps, as a file they can take with them: the memories file, or the
  // same as plain text for pasting into another assistant.
  /** All memories of one placement, searched and in pages. */
  app.get('/memories/:placement', signedIn, async (c) => {
    const placement = c.req.param('placement');
    if (placement !== 'shared' && placement !== 'private') {
      return c.redirect('/account#memories', 303);
    }
    sessions.keep(c, c.var.session);
    const query = c.req.query();
    const memories = await atrium.listMemories(c.var.member.id, { placement }, c.var.key);
    const { notice, problem } = readStatus(query);
    return page(
      c,
      memoriesPage({
        form: sessions.formToken(c.var.session),
        member: c.var.member,
        memories,
        placement,
        query: (query.q ?? '').slice(0, 200),
        page: Number.parseInt(query.page ?? '1', 10) || 1,
        ...(notice ? { notice } : {}),
        ...(problem ? { problem } : {}),
        ...(home && placement === 'shared' ? { groups: (await homeView()).groups } : {}),
      }),
    );
  });

  app.get('/export', signedIn, async (c) => {
    const member = c.var.member;
    // A private memory this browser cannot open is left out; it stays kept here.
    const memories = (await atrium.listMemories(member.id, {}, c.var.key)).filter(
      (memory) => !memory.locked,
    );
    const at = new Date();
    const handle = member.id.slice(0, member.id.lastIndexOf('@')).replace(/[^a-z0-9._-]/gi, '-');
    const name = `atrium-${handle}-${at.toISOString().slice(0, 10)}`;
    if (c.req.query('as') === 'text') {
      c.header('Content-Type', 'text/plain; charset=utf-8');
      c.header('Content-Disposition', `attachment; filename="${name}.txt"`);
      return c.body(memoriesText(member, memories, at));
    }
    c.header('Content-Type', 'application/json; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="${name}.json"`);
    const photo = photosOn ? await atrium.photo(member.id) : undefined;
    return c.body(JSON.stringify(memoriesFile(member, memories, at, photo), null, 2));
  });

  // A memories file, from this server or another, added to the member's own memories.
  // The page's script sends a long file in parts (see IMPORT_PART) and asks for each answer as
  // JSON; a browser without it sends the whole file and is shown the page.
  app.post('/import', signedIn, async (c) => {
    const inParts = (c.req.header('accept') ?? '').includes('application/json');
    const fail = (problem: Problem) =>
      inParts
        ? c.json({ problem, message: PROBLEMS[problem] }, problem === 'internal' ? 500 : 400)
        : back(c, `error=${problem}`, 'memories');
    const raw = await readForm(c);
    if (!sessions.checkFormToken(c.var.session, typeof raw.form === 'string' ? raw.form : '')) {
      return fail('expired');
    }
    const upload = raw.file;
    if (!(upload instanceof File) || upload.size === 0) {
      return fail('import-unreadable');
    }
    let file: unknown;
    try {
      file = JSON.parse(await upload.text());
    } catch {
      return fail('import-unreadable');
    }
    const problem = importProblem(file);
    if (problem) {
      return fail(problem);
    }
    try {
      const result = await atrium.importMemories(c.var.member.id, file, c.var.key);
      const counts = {
        shared: result.shared,
        private: result.private,
        refused: result.refused,
        alreadyThere: result.alreadyThere,
      };
      return inParts
        ? c.json(counts)
        : back(
            c,
            `imported=${counts.shared}.${counts.private}.${counts.refused}.${counts.alreadyThere}`,
            'memories',
          );
    } catch (error) {
      return fail(error instanceof AtriumError ? 'import-unreadable' : problemFor(error));
    }
  });

  if (home) {
    // Who sees one shared memory: everyone in the person's groups, or only the groups ticked.
    app.post(
      '/memories/:id/audience',
      signedIn,
      act('memories', async (c, form) => {
        let groups: string[] | undefined;
        if (form.audience !== 'everyone') {
          const mine = new Set((await home.groups.list()).map((group) => group.name));
          groups = Object.keys(form)
            .filter((field) => field.startsWith('group:'))
            .map((field) => field.slice('group:'.length))
            .filter((name) => mine.has(name));
          if (groups.length === 0) {
            return 'error=audience-none';
          }
        }
        await atrium.setAudience(c.var.member.id, c.req.param('id') ?? '', groups);
        return 'done=audience-saved';
      }),
    );
  }

  app.post(
    '/memories/:id/placement',
    signedIn,
    act(
      // A button beside a question's answer returns to that question's section.
      (_c, form) => (form.section === 'questions' ? 'questions' : 'memories'),
      async (c, form) => {
        const placement = form.placement;
        if (placement !== 'shared' && placement !== 'private') {
          throw new AtriumError('invalid', 'Choose shared or private.');
        }
        await atrium.setPlacement(c.var.member.id, c.req.param('id') ?? '', placement, c.var.key);
        return `done=memory-${placement}`;
      },
    ),
  );

  // A memory the filter could not check, asked about again.
  app.post(
    '/memories/:id/recheck',
    signedIn,
    act(
      (_c, form) => (form.section === 'questions' ? 'questions' : 'memories'),
      async (c) => {
        const { outcome } = await atrium.recheck(
          c.var.member.id,
          c.req.param('id') ?? '',
          c.var.key,
        );
        return `done=recheck-${outcome}`;
      },
    ),
  );

  app.post(
    '/memories/:id/delete',
    signedIn,
    act('memories', async (c) => {
      await atrium.forget(c.var.member.id, c.req.param('id') ?? '');
      return 'done=memory-deleted';
    }),
  );

  app.post(
    '/memories/:id/restore',
    signedIn,
    act('memories', async (c) => {
      await atrium.restoreMemory(c.var.member.id, c.req.param('id') ?? '');
      return 'done=memory-restored';
    }),
  );

  app.post(
    '/name',
    signedIn,
    act('name', async (c, form) => {
      if (!(form.name ?? '').trim() || [...(form.name ?? '').trim()].length > 100) {
        return 'error=name-length';
      }
      await atrium.setDisplayName(c.var.member.id, form.name ?? '');
      return 'done=name-saved';
    }),
  );

  // A photo comes as a file, so it is read here rather than by `act`, which keeps text fields only.
  app.post('/photo', signedIn, async (c) => {
    if (!photosOn) {
      return c.notFound();
    }
    const raw = await readForm(c);
    if (!sessions.checkFormToken(c.var.session, typeof raw.form === 'string' ? raw.form : '')) {
      return back(c, 'error=expired', 'name');
    }
    const upload = raw.photo;
    if (!(upload instanceof File) || upload.size === 0) {
      return back(c, 'error=photo-format', 'name');
    }
    try {
      await atrium.setPhoto(c.var.member.id, new Uint8Array(await upload.arrayBuffer()));
    } catch (error) {
      if (error instanceof AtriumError && error.code === 'invalid') {
        return back(c, 'error=photo-format', 'name');
      }
      return back(c, `error=${problemFor(error)}`, 'name');
    }
    return back(c, 'done=photo-saved', 'name');
  });

  app.post(
    '/photo/remove',
    signedIn,
    act('name', async (c) => {
      await atrium.setPhoto(c.var.member.id, undefined);
      return 'done=photo-removed';
    }),
  );

  // Photos are for the people on this Atrium: served only to someone signed in here.
  app.get('/photos/:handle', signedIn, async (c) => {
    if (!photosOn) {
      return c.body(null, 404);
    }
    let photo: Awaited<ReturnType<typeof atrium.photo>>;
    try {
      const person = atrium.personId(c.req.param('handle') ?? '');
      // In a home, everyone else's photo is kept in their own home, and shown while you share a group.
      photo =
        home && person !== c.var.member.id
          ? await home.photoOf(person)
          : await atrium.photo(person);
    } catch {
      photo = undefined;
    }
    if (!photo) {
      return c.body(null, 404);
    }
    // The page asks for a photo by its version, so a new photo has a new address.
    const exact = c.req.query('v') === photo.version;
    return c.body(new Uint8Array(photo.data), 200, {
      'content-type': 'image/jpeg',
      'cache-control': exact ? 'private, max-age=31536000, immutable' : 'private, no-cache',
      'content-security-policy': "default-src 'none'",
      'x-content-type-options': 'nosniff',
    });
  });

  app.post(
    '/readers',
    signedIn,
    act('people', async (c, form) => {
      // The page lists who reads you now, ticked; only the ticked ones are kept.
      const keep = form.choosing
        ? Object.keys(form)
            .filter((name) => name.startsWith('keep:'))
            .map((name) => name.slice('keep:'.length))
        : undefined;
      const readers = await atrium.setReaders(c.var.member.id, form.readers ?? '', keep);
      return `done=readers-${readers}`;
    }),
  );

  app.post(
    '/people/request',
    signedIn,
    act('people', async (c, form) => {
      await atrium.requestAccess(c.var.member.id, (form.person ?? '').trim());
      return 'done=requested';
    }),
  );

  // One person who sees nothing of what the member shares, in any group (one way, silent).
  app.post(
    '/people/:person/withhold',
    signedIn,
    act('people', async (c) => {
      await atrium.withhold(c.var.member.id, c.req.param('person') ?? '');
      return 'done=withheld';
    }),
  );

  app.post(
    '/people/:person/share-again',
    signedIn,
    act('people', async (c) => {
      await atrium.shareAgain(c.var.member.id, c.req.param('person') ?? '');
      return 'done=shared-again';
    }),
  );

  app.post(
    '/people/:person/approve',
    signedIn,
    act('people', async (c) => {
      await atrium.approve(c.var.member.id, c.req.param('person') ?? '');
      return 'done=approved';
    }),
  );

  app.post(
    '/people/:person/remove',
    signedIn,
    act('people', async (c) => {
      await atrium.remove(c.var.member.id, c.req.param('person') ?? '');
      return 'done=removed';
    }),
  );

  app.post(
    '/people/:person/leave',
    signedIn,
    act('people', async (c) => {
      await atrium.leave(c.var.member.id, c.req.param('person') ?? '');
      return 'done=left';
    }),
  );

  app.post(
    '/blocks',
    signedIn,
    act('blocked', async (c, form) => {
      try {
        await atrium.block(c.var.member.id, (form.person ?? '').trim());
      } catch (error) {
        // Said plainly: who cannot be blocked, rather than a general "that did not work".
        if (error instanceof AtriumError && error.code === 'invalid') {
          return 'error=block-self';
        }
        if (error instanceof AtriumError && error.code === 'not_found') {
          return 'error=block-unknown';
        }
        throw error;
      }
      return 'done=blocked';
    }),
  );

  app.post(
    '/blocks/:person/remove',
    signedIn,
    act('blocked', async (c) => {
      await atrium.unblock(c.var.member.id, c.req.param('person') ?? '');
      return home ? 'done=unblocked-groups' : 'done=unblocked';
    }),
  );

  app.post(
    '/assistants/:id/remove',
    signedIn,
    act('assistants', async (c) => {
      await atrium.connections.remove(c.var.member.id, c.req.param('id') ?? '');
      return 'done=disconnected';
    }),
  );

  // A new key is shown on the page that answers the form, once; it is never put in an address.
  app.post('/keys', signedIn, async (c) => {
    const form = await formFields(c);
    if (!sessions.checkFormToken(c.var.session, form.form ?? '')) {
      return back(c, 'error=expired', 'assistants');
    }
    const key = await atrium.issueToken(c.var.member.id, { key: c.var.key });
    return page(c, keyPage({ key, origin: siteOrigin(c, publicUrl) }));
  });

  app.post(
    '/keys/revoke',
    signedIn,
    act('assistants', async (c) => {
      await atrium.revokeKeys(c.var.member.id);
      return 'done=keys-revoked';
    }),
  );

  // The recovery key is shown on the page that answers the form, once.
  app.post('/recovery-key', signedIn, async (c) => {
    const form = await formFields(c);
    if (!sessions.checkFormToken(c.var.session, form.form ?? '')) {
      return back(c, 'error=expired', 'password');
    }
    if (!c.var.key) {
      return back(c, 'error=not-open', 'password');
    }
    return page(c, recoveryKeyPage(await atrium.vaults.newRecoveryKey(c.var.key), home?.service));
  });

  app.post(
    '/unlock',
    signedIn,
    // The recovery key form sits under the lock warning, the password line in Your memories.
    act(
      (_c, form) => (form.recovery === undefined ? 'memories' : 'password'),
      async (c, form) => {
        try {
          const key = await atrium.accounts.openWith(
            c.var.member.id,
            form.password ?? '',
            form.recovery,
          );
          await atrium.vaults.giveSession(c.var.session, key);
          return 'done=unlocked';
        } catch (error) {
          if (error instanceof AtriumError && error.code === 'forbidden') {
            return 'error=wrong-password';
          }
          if (error instanceof AtriumError && error.code === 'invalid') {
            return 'error=recovery-wrong';
          }
          throw error;
        }
      },
    ),
  );

  app.post(
    '/start-again',
    signedIn,
    act('password', async (c, form) => {
      try {
        const key = await atrium.accounts.startAgain(c.var.member.id, form.password ?? '');
        await atrium.vaults.giveSession(c.var.session, key);
        return 'done=started-again';
      } catch (error) {
        if (error instanceof AtriumError && error.code === 'forbidden') {
          return 'error=wrong-password';
        }
        throw error;
      }
    }),
  );

  app.post(
    '/password',
    signedIn,
    act('password', async (c, form) => {
      const next = form.password ?? '';
      if (next !== (form.confirm ?? '')) {
        return 'error=password-mismatch';
      }
      let opened: OpenKey | undefined;
      try {
        ({ key: opened } = await atrium.accounts.changePassword(
          c.var.member.id,
          form.current,
          next,
          c.var.key,
        ));
      } catch (error) {
        if (error instanceof AtriumError && error.code === 'forbidden') {
          return 'error=wrong-password';
        }
        if (error instanceof AtriumError && error.code === 'invalid') {
          return 'error=weak-password';
        }
        throw error;
      }
      // Every other browser is signed out; this one stays signed in with a new session.
      await atrium.revokeWebSessions(c.var.member.id);
      await sessions.start(c, c.var.member.id, opened);
      return 'done=password-changed';
    }),
  );

  return app;
}

/**
 * The page a sign-in link opens, at `/join/<link>`: the member chooses a password and is signed in.
 * Opening the link changes nothing, so a messaging app that previews it cannot use it up.
 */
export function createJoinRoutes(options: {
  atrium: Atrium;
  sessions: WebSessions;
  publicUrl?: string | undefined;
}) {
  const { atrium, sessions, publicUrl } = options;
  const app = new Hono();
  app.use(noStore);
  app.use(sameSiteForms);

  app.get('/:token', async (c) => {
    const token = c.req.param('token');
    const member = await atrium.accounts.peekLink(token);
    if (!member) {
      return page(c, linkGonePage(), 404);
    }
    const hasLock = (await atrium.vaults.status(member.id)) !== 'none';
    const firstJoin = !(await atrium.accounts.hasPassword(member.id));
    return page(
      c,
      joinPage({
        member,
        serverName: atrium.serverName,
        origin: siteOrigin(c, publicUrl),
        token,
        hasLock,
        firstJoin,
      }),
    );
  });

  app.post('/:token', async (c) => {
    const token = c.req.param('token');
    const found = await atrium.accounts.peekLink(token);
    if (!found) {
      return page(c, linkGonePage(), 404);
    }
    let member: Member = found;
    const form = await formFields(c);
    const hasLock = (await atrium.vaults.status(member.id)) !== 'none';
    const firstJoin = !(await atrium.accounts.hasPassword(member.id));
    // A field left out (a page drawn before these fields existed) keeps what the link was made with.
    const values = firstJoin
      ? {
          name: form.name === undefined ? member.displayName : form.name.trim(),
          username:
            (form.username ?? '').trim().toLowerCase() ||
            member.id.slice(0, member.id.lastIndexOf('@')),
        }
      : undefined;
    const again = (error: string) =>
      page(
        c,
        joinPage({
          member,
          serverName: atrium.serverName,
          origin: siteOrigin(c, publicUrl),
          token,
          error,
          hasLock,
          firstJoin,
          ...(values ? { values } : {}),
        }),
        400,
      );
    if ((form.password ?? '') !== (form.confirm ?? '')) {
      return again(PROBLEMS['password-mismatch']);
    }
    if (values) {
      // Their own name and username first: the password key their browser made is for the
      // username they typed, so the account must carry it before the password is set.
      try {
        member = await atrium.chooseOwnName(token, { name: values.name, handle: values.username });
      } catch (error) {
        if (error instanceof AtriumError && error.code === 'invalid') {
          return again(error.message);
        }
        if (error instanceof AtriumError && error.code === 'not_found') {
          return page(c, linkGonePage(), 404);
        }
        throw error;
      }
    }
    let key: OpenKey | undefined;
    try {
      ({ key } = await atrium.accounts.useLink(token, form.password ?? '', form.recovery));
    } catch (error) {
      if (error instanceof AtriumError && error.code === 'invalid') {
        return again(error.message);
      }
      if (error instanceof AtriumError && error.code === 'not_found') {
        return page(c, linkGonePage(), 404);
      }
      throw error;
    }
    await sessions.start(c, member.id, key);
    return c.redirect(`/account?done=welcome`, 303);
  });

  return app;
}

function back(c: Context, query: string, section: Section, to?: string) {
  if (to) {
    return c.redirect(`${to}${to.includes('?') ? '&' : '?'}${query}`, 303);
  }
  return c.redirect(`/account?${query}#${section}`, 303);
}

/**
 * Where a button on a memories page returns to: that page, with its search and page number. Only
 * those pages, and only their own fields, so a form cannot send anyone elsewhere.
 */
function returnTo(value: string | undefined): string | undefined {
  const match = /^\/account\/memories\/(shared|private)(?:\?(.*))?$/.exec(value ?? '');
  if (!match) {
    return undefined;
  }
  const given = new URLSearchParams(match[2] ?? '');
  const kept = new URLSearchParams();
  const q = given.get('q');
  const n = given.get('page');
  if (q) kept.set('q', q.slice(0, 200));
  if (n && /^\d{1,6}$/.test(n)) kept.set('page', n);
  const text = kept.toString();
  return `/account/memories/${match[1]}${text ? `?${text}` : ''}`;
}

function problemFor(error: unknown): Problem {
  if (error instanceof AtriumError) {
    return Object.hasOwn(PROBLEMS, error.code) ? (error.code as Problem) : 'invalid';
  }
  console.error(error);
  return 'internal';
}

/** Why a file cannot be imported, when it is plainly not one this server takes. */
function importProblem(file: unknown): Problem | undefined {
  const fields = typeof file === 'object' && file !== null ? (file as Record<string, unknown>) : {};
  if (typeof fields.version === 'number' && fields.version > MEMORIES_FORMAT_VERSION) {
    return 'import-newer';
  }
  if (Array.isArray(fields.memories) && fields.memories.length > MEMORIES_FILE_LIMIT) {
    return 'import-too-large';
  }
  return undefined;
}

/** Reads the result of the last action from the address. Only known values are used. */
function readStatus(query: Record<string, string>): {
  notice?: Notice;
  problem?: Problem;
  saved?: SaveSummary;
} {
  const { done = '', error = '', saved = '', imported = '' } = query;
  if (Object.hasOwn(PROBLEMS, error)) {
    return { problem: error as Problem };
  }
  const brought = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(imported);
  if (brought) {
    return {
      saved: {
        shared: Number(brought[1]),
        private: Number(brought[2]),
        refused: Number(brought[3]),
        alreadyThere: Number(brought[4]),
      },
    };
  }
  const counts = /^(\d{1,2})\.(\d{1,2})\.(\d{1,2})(?:\.(\d{1,2}))?(?:\.(\d{1,2}))?$/.exec(saved);
  if (counts) {
    return {
      saved: {
        shared: Number(counts[1]),
        private: Number(counts[2]),
        refused: Number(counts[3]),
        alreadySaved: Number(counts[4] ?? 0),
        updated: Number(counts[5] ?? 0),
      },
    };
  }
  return Object.hasOwn(NOTICES, done) ? { notice: done as Notice } : {};
}
