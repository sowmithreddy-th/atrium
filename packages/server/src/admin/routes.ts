import { type Atrium, AtriumError, type Member } from '@atrium-ai/core';
import { type Context, Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AccountHosting } from '../hosted-accounts.js';
import type { ModelCheck } from '../model.js';
import type { ModelSettings, ServerSettings } from '../settings.js';
import { readModelForm } from '../settings.js';
import type { UpdateStatus } from '../updates.js';
import {
  formFields,
  noStore,
  page,
  sameSiteForms,
  siteOrigin,
  type WebEnv,
  type WebSessions,
} from '../web/session.js';
import {
  adminPage,
  deletedPage,
  type KeyStatus,
  keyFile,
  keyPage,
  linkPage,
  type ModelTry,
  NOTICES,
  type Notice,
  notAdminPage,
  PROBLEMS,
  type Problem,
} from './pages.js';

/** How the administration page reads and changes the server's own settings. */
export interface ServerControl {
  settings(): ServerSettings;
  /** How the database is locked, or undefined when it is not (a database kept only in memory). */
  encryption(): KeyStatus | undefined;
  /** The key, for an administrator to keep a copy. */
  encryptionKey(): string | undefined;
  /** Records that an administrator saved a copy of the key. */
  keySaved(): Promise<void>;
  /** Checks that the model answers, then saves it and uses it. Returns a problem, if any. */
  changeModel(model: ModelSettings): Promise<ModelCheck>;
  /** The daily check for a newer version, or undefined when this server has none. */
  updates(): UpdateStatus | undefined;
  /** Turns the daily check on or off. Returns a problem, if any. */
  turnUpdates(on: boolean): Promise<string | undefined>;
  /** Saves the public address, or removes it with undefined. Returns a problem, if any. */
  changePublicUrl(url: string | undefined): Promise<string | undefined>;
  /** The service that runs this Atrium for its family, or undefined when they run it themselves. */
  hosted(): Hosting | undefined;
}

/** A service that runs Atriums for families (packages/cloud): its name, and how to end one. */
export interface Hosting {
  /** Shown to the family, such as "Atrium Cloud". */
  readonly name: string;
  /** Deletes this whole Atrium for good: every member, memory and setting, and its key. */
  deleteAtrium(): Promise<void>;
  /** When people sign in with one account the service keeps for every Atrium they are in. */
  readonly accounts?: AccountHosting | undefined;
}

type Section = 'invite' | 'people' | 'server' | 'key';

/**
 * The administrator's web page at `/admin`: invite people, send sign-in links, remove members and
 * change the server's settings. Only administrators can open it; nothing on it reads memories.
 */
export function createAdminRoutes(options: {
  atrium: Atrium;
  sessions: WebSessions;
  control: ServerControl;
  /** Whether members may add a photo. */
  photos?: boolean;
}) {
  const { atrium, sessions, control } = options;
  const app = new Hono<WebEnv>();
  const origin = (c: Context) => siteOrigin(c, control.settings().publicUrl);

  app.use(noStore);
  app.use(sameSiteForms);
  app.use(sessions.signedIn('/admin'));
  app.use(
    createMiddleware<WebEnv>(async (c, next) => {
      if (!c.var.member.admin) {
        return page(c, notAdminPage(), 403);
      }
      await next();
    }),
  );

  async function render(
    c: Context<WebEnv>,
    status: {
      notice?: Notice;
      problem?: Problem;
      message?: string;
      modelTry?: ModelTry;
      typed?: { name?: string; handle?: string; publicUrl?: string };
    },
    code: 200 | 400 = 200,
  ) {
    return page(
      c,
      adminPage({
        form: sessions.formToken(c.var.session),
        me: c.var.member,
        accounts: await atrium.listAccounts(),
        settings: control.settings(),
        encryption: control.encryption(),
        updates: control.updates(),
        hosted: control.hosted()?.name,
        accountsElsewhere: control.hosted()?.accounts !== undefined,
        photos: options.photos === false ? undefined : await atrium.photoVersions(),
        origin: origin(c),
        ...status,
      }),
      code,
    );
  }

  app.get('/', async (c) => {
    sessions.keep(c, c.var.session);
    const { done = '', error = '' } = c.req.query();
    if (Object.hasOwn(PROBLEMS, error)) {
      return render(c, { problem: error as Problem });
    }
    return render(c, Object.hasOwn(NOTICES, done) ? { notice: done as Notice } : {});
  });

  /** Checks the form token, then runs the action; returns its page or a redirect. */
  const act =
    (
      section: Section,
      run: (
        c: Context<WebEnv>,
        form: Record<string, string>,
      ) => Promise<Response | `done=${Notice}`>,
    ) =>
    async (c: Context<WebEnv>) => {
      const form = await formFields(c);
      if (!sessions.checkFormToken(c.var.session, form.form ?? '')) {
        return back(c, 'error=expired', section);
      }
      try {
        const result = await run(c, form);
        return typeof result === 'string' ? back(c, result, section) : result;
      } catch (error) {
        return back(c, `error=${problemFor(error)}`, section);
      }
    };

  /** The member an action is about; never the administrator acting, for the actions that end access. */
  async function target(c: Context<WebEnv>, options: { notSelf?: boolean } = {}): Promise<Member> {
    const member = await atrium.getMember(atrium.personId(c.req.param('handle') ?? ''));
    if (options.notSelf && member.id === c.var.member.id) {
      throw new AtriumError('invalid', 'Not on yourself.');
    }
    return member;
  }

  async function showLink(c: Context<WebEnv>, member: Member, invitation: boolean) {
    const { token, expiresAt } = await atrium.accounts.createLink(member.id, c.var.member.id);
    return page(
      c,
      linkPage({
        member,
        url: `${origin(c)}/join/${token}`,
        expiresAt,
        invitation,
        accounts: control.hosted()?.accounts !== undefined,
      }),
    );
  }

  // A hosted family can end their Atrium for good: everyone's memories, accounts and its key.
  // Typing the Atrium's name is the confirmation, as GitHub asks before deleting a repository.
  app.post('/delete-atrium', async (c) => {
    const form = await formFields(c);
    const hosting = control.hosted();
    if (!hosting || !sessions.checkFormToken(c.var.session, form.form ?? '')) {
      return back(c, 'error=expired', 'server');
    }
    const name = control.settings().serverName ?? '';
    if ((form.confirm ?? '').trim().toLowerCase() !== name.toLowerCase()) {
      return render(c, { message: `To delete this Atrium, type its name, ${name}, exactly.` }, 400);
    }
    await hosting.deleteAtrium();
    return page(c, deletedPage(hosting.name));
  });

  app.post(
    '/invite',
    act('invite', async (c, form) => {
      const name = (form.name ?? '').trim();
      // With accounts kept by the service, the person brings their own username when they join;
      // until then the invitation holds a stand-in nobody else can choose (see `invitedHandle`).
      const accounts = control.hosted()?.accounts !== undefined;
      const typedHandle = accounts ? '' : (form.handle ?? '').trim();
      const handle = accounts ? invitedHandle() : typedHandle.toLowerCase() || handleFromName(name);
      // A refused invitation comes back with what was typed, beside its message.
      const again = (message: string) =>
        render(c, { message, typed: { name, handle: typedHandle } }, 400);
      if (!name) {
        return again('Give the person’s name.');
      }
      if (!handle) {
        return again(
          'Their name has no letters a to z to make a username from. Choose one for them.',
        );
      }
      let member: Member;
      try {
        member = await atrium.addMember({ handle, displayName: name });
      } catch (error) {
        if (error instanceof AtriumError && error.code === 'invalid') {
          return again(
            error.message.endsWith('is already a member.')
              ? `The username ${handle} is taken. Choose another.`
              : error.message,
          );
        }
        throw error;
      }
      return showLink(c, member, true);
    }),
  );

  app.post(
    '/members/:handle/link',
    act('people', async (c) => {
      const member = await target(c);
      const joined = await atrium.accounts.hasPassword(member.id);
      if (joined && control.hosted()?.accounts) {
        // Their password belongs to their account, which resets it.
        return render(
          c,
          { message: `${member.displayName} resets their password on their own Atrium account.` },
          400,
        );
      }
      return showLink(c, member, !joined);
    }),
  );

  app.post(
    '/members/:handle/admin',
    act('people', async (c, form) => {
      const member = await target(c, { notSelf: true });
      const admin = form.admin === 'true';
      await atrium.setAdmin(member.id, admin);
      return admin ? 'done=made-admin' : 'done=admin-removed';
    }),
  );

  app.post(
    '/members/:handle/sign-out',
    act('people', async (c) => {
      const member = await target(c, { notSelf: true });
      await atrium.revokeTokens(member.id);
      return 'done=signed-out';
    }),
  );

  // A photo that should not be here: the administrator takes it down; the member can choose another.
  app.post(
    '/members/:handle/photo/remove',
    act('people', async (c) => {
      const member = await target(c);
      await atrium.setPhoto(member.id, undefined);
      return 'done=photo-removed';
    }),
  );

  app.post(
    '/members/:handle/remove',
    act('people', async (c) => {
      const member = await target(c, { notSelf: true });
      await atrium.removeMember(member.id);
      return 'done=member-removed';
    }),
  );

  app.post(
    '/key',
    act('key', async (c) => {
      const key = control.encryptionKey();
      const source = control.encryption()?.source;
      return key && source
        ? page(c, keyPage(sessions.formToken(c.var.session), key, source))
        : 'done=no-key';
    }),
  );

  app.post(
    '/key/saved',
    act('key', async () => {
      await control.keySaved();
      return 'done=key-saved';
    }),
  );

  // The key as a file. Downloading it counts as saving a copy.
  app.post(
    '/key/file',
    act('key', async (c) => {
      const key = control.encryptionKey();
      const source = control.encryption()?.source;
      if (!key || !source) {
        return 'done=no-key';
      }
      await control.keySaved();
      const serverName = control.settings().serverName ?? 'atrium';
      const name = serverName.replace(/[^a-z0-9.-]/gi, '-');
      return c.body(keyFile(key, serverName, new Date(), source), 200, {
        'content-type': 'text/plain; charset=utf-8',
        'content-disposition': `attachment; filename="${name}.key"`,
      });
    }),
  );

  app.post(
    '/settings/address',
    act('server', async (c, form) => {
      const value = (form.publicUrl ?? '').trim();
      const problem = await control.changePublicUrl(value || undefined);
      if (problem) {
        return render(c, { message: problem, typed: { publicUrl: value } }, 400);
      }
      return value ? 'done=address-saved' : 'done=address-removed';
    }),
  );

  app.post(
    '/settings/updates',
    act('server', async (c, form) => {
      const on = form.on === 'true';
      const problem = await control.turnUpdates(on);
      if (problem) {
        return render(c, { message: problem }, 400);
      }
      return on ? 'done=updates-on' : 'done=updates-off';
    }),
  );

  app.post(
    '/settings/model',
    act('server', async (c, form) => {
      // What was typed comes back with the problem, beside the form; the key is never sent back.
      const { apiKey: _key, form: _token, ...values } = form;
      const read = readModelForm(form, control.settings().model);
      if ('problem' in read) {
        return render(c, { modelTry: { values, problem: read.problem } }, 400);
      }
      const checked = await control.changeModel(read.model);
      if ('problem' in checked) {
        return render(
          c,
          { modelTry: { values, problem: checked.problem, choices: checked.choices } },
          400,
        );
      }
      return 'slow' in checked ? 'done=model-saved-slow' : 'done=model-saved';
    }),
  );

  return app;
}

/**
 * The username an invitation holds until its person joins with their own account: `invited.`
 * and eight random letters and digits. The person's own username replaces it when they join.
 */
export function invitedHandle(): string {
  const letters = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `invited.${[...bytes].map((byte) => letters[byte % letters.length]).join('')}`;
}

/** A username made from a name: "Mary Jane" becomes "mary.jane". Empty if nothing is left. */
export function handleFromName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 30)
    .replace(/\.+$/, '');
}

function back(c: Context, query: string, section: Section) {
  return c.redirect(`/admin?${query}#${section}`, 303);
}

function problemFor(error: unknown): Problem {
  if (error instanceof AtriumError) {
    return Object.hasOwn(PROBLEMS, error.code) ? (error.code as Problem) : 'invalid';
  }
  console.error(error);
  return 'internal';
}
