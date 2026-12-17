import { randomBytes } from 'node:crypto';
import {
  type ClonaarMemory,
  ClonaarMemoryError,
  type ClonaarMemoryStore,
  createClonaarMemory,
  type OpenKey,
  type Placer,
  parsePersonId,
} from '@clonaar/core';
import { Hono } from 'hono';
import type { ServerControl } from './admin/routes.js';
import { createApp } from './app.js';
import type { Config } from './config.js';
import type { Encryption } from './encryption.js';
import type { HomeHosting } from './home.js';
import type { ModelCheck } from './model.js';
import { problem } from './problems.js';
import {
  type ModelSettings,
  publicOrigin,
  readSettings,
  type ServerSettings,
  saveSettings,
} from './settings.js';
import { createSetupRoutes, newSetupCode } from './setup/routes.js';
import { type AnnouncementSites, createUpdateCheck, type UpdateCheck } from './updates.js';
import { createWebSessions } from './web/session.js';

/** When an administrator last downloaded the encryption key. */
const KEY_SAVED = 'key_saved_at';

export interface ServerOptions {
  readonly store: ClonaarMemoryStore;
  readonly config: Pick<Config, 'adminToken' | 'clientPolicy' | 'environment'>;
  readonly version: string;
  /** The key that locks the database, so the administration page can offer a copy. */
  readonly encryption?: Encryption | undefined;
  /** Builds the filter for a model. */
  readonly createPlacer: (model: ModelSettings) => Placer;
  /** Sends a model one tiny request; returns a problem in words, or undefined. */
  readonly checkModel: (model: ModelSettings) => Promise<ModelCheck>;
  readonly fetch?: typeof fetch | undefined;
  /** Where the setup code and other notices go. */
  readonly log?: (line: string) => void;
  /**
   * The setup code, when the person chose it themselves (Cloudflare asks for one at deploy time).
   * Without it, a new code is made at each start and printed to the log.
   */
  readonly setupCode?: string | undefined;
  /**
   * The daily check for a newer version (see updates.ts). Left out, as in tests, nothing is checked.
   * `allowed` is false when `CLONAAR_UPDATE_CHECK=off`.
   */
  readonly updates?:
    | {
        readonly allowed: boolean;
        readonly url?: string;
        /** For tests: where announcements may link. */
        readonly sites?: AnnouncementSites;
      }
    | undefined;
  /** Keeps work going after a response is sent: `waitUntil` on Cloudflare. */
  readonly background?: ((work: Promise<void>) => void) | undefined;
  /** Whether members may add a photo (on unless false); see `AppOptions.photos`. */
  readonly photos?: boolean | undefined;
  /**
   * This server is one person's home on a service that keeps each person apart (see `home.ts`):
   * no setup, no administrators and no invitations; the service's pages sign people up and in.
   */
  readonly home?: HomeHosting | undefined;
}

/**
 * A whole Clonaar Memory server. Until it has a name and a model it shows only its setup page; once set
 * up it runs the API and pages, and the administration page can change its address and model
 * without a restart. Settings in the environment always win and cannot be changed on the pages.
 */
export async function createServer(options: ServerOptions) {
  const { store, config } = options;
  const log = options.log ?? console.log;
  const code = options.setupCode ?? newSetupCode((size) => randomBytes(size));

  let settings: ServerSettings = await readSettings(store, config.environment);
  // The name is part of every member's address, so once anyone has joined it is known from them.
  // A server named only in its environment keeps its name when that setting is later removed.
  if (!settings.serverName) {
    const [first] = await store.listMembers();
    if (first) {
      const serverName = parsePersonId(first.id).server;
      await saveSettings(store, { serverName });
      settings = { ...settings, serverName };
    }
  }
  const savedAt = (await store.getSettings())[KEY_SAVED];
  let keySavedAt = savedAt ? new Date(savedAt) : undefined;
  const updates: UpdateCheck | undefined = options.updates
    ? await createUpdateCheck({
        store,
        version: options.version,
        allowed: options.updates.allowed,
        fetch: options.fetch,
        ...(options.updates.url ? { url: options.updates.url } : {}),
        ...(options.updates.sites ? { sites: options.updates.sites } : {}),
      })
    : undefined;
  const background = options.background ?? ((work: Promise<void>) => void work);
  let clonaar: ClonaarMemory | undefined;
  /** The first administrator's key, from making their password until their session takes it. */
  const madeKeys = new Map<string, OpenKey>();
  let app: ReturnType<typeof createApp> | undefined;

  /** The placer the service holds; its model can be replaced while the server runs. */
  let placer: Placer | undefined;
  const delegate: Placer = {
    placeMany: (texts) => {
      if (!placer) {
        throw new Error('No model is set up.');
      }
      return placer.placeMany(texts);
    },
    relateMany: (texts, earlier) =>
      placer?.relateMany
        ? placer.relateMany(texts, earlier)
        : Promise.resolve(texts.map(() => ({ relation: 'separate' as const }))),
  };

  const control: ServerControl = {
    settings: () => settings,
    encryption: () =>
      options.encryption && {
        source: options.encryption.source,
        path: options.encryption.path,
        savedAt: keySavedAt,
      },
    encryptionKey: () => options.encryption?.key,
    async keySaved() {
      keySavedAt = new Date();
      await store.putSettings({ [KEY_SAVED]: keySavedAt.toISOString() });
    },
    async changeModel(model) {
      if (settings.fixed.model) {
        return { problem: 'The model is set in the server’s environment; change it there.' };
      }
      const checked = await options.checkModel(model);
      if ('problem' in checked) {
        return checked;
      }
      await saveSettings(store, { model: checked.model });
      settings = { ...settings, model: checked.model };
      placer = options.createPlacer(checked.model);
      return checked;
    },
    updates: () => updates?.status(),
    async turnUpdates(on) {
      return updates ? updates.turn(on) : 'This server does not check for new versions.';
    },
    async changePublicUrl(url) {
      if (settings.fixed.publicUrl) {
        return 'The web address is set in the server’s environment; change it there.';
      }
      const origin = url === undefined ? undefined : publicOrigin(url);
      if (url !== undefined && !origin) {
        return 'The web address must start with https:// and have nothing after the name, such as https://clonaar.example.com.';
      }
      await saveSettings(store, { publicUrl: origin ?? null });
      settings = { ...settings, publicUrl: origin };
      build();
      return undefined;
    },
  };

  /** Builds the service, once, and the app, again whenever the address changes. */
  function build() {
    if (!settings.serverName || !settings.model) {
      return;
    }
    placer ??= options.createPlacer(settings.model);
    clonaar ??= createClonaarMemory({
      store,
      placer: delegate,
      serverName: settings.serverName,
      ...(options.home
        ? {
            network: options.home.network,
            route: options.home.username,
            clients: options.home.clients,
          }
        : {}),
    });
    app = createApp({
      clonaar,
      adminToken: config.adminToken,
      version: options.version,
      publicUrl: settings.publicUrl,
      clientPolicy: config.clientPolicy,
      fetch: options.fetch,
      control,
      photos: options.photos,
      home: options.home,
    });
  }

  async function hasAdmin(): Promise<boolean> {
    return (await store.listMembers()).some((member) => member.admin);
  }

  const setup = createSetupRoutes({
    code,
    async view() {
      const members = (await store.listMembers()).length;
      return {
        resuming: app === undefined && members > 0,
        // The name is part of every address, so it is fixed once the service runs or anyone joined.
        fixedServerName: clonaar?.serverName ?? (members > 0 ? settings.serverName : undefined),
        fixedPublicUrl: settings.fixed.publicUrl ? settings.publicUrl : undefined,
        fixedModel: settings.fixed.model ? settings.model : undefined,
        savedModel: settings.fixed.model ? undefined : settings.model,
        codeChosen: options.setupCode !== undefined,
      };
    },
    // Over once there is an administrator and the server runs. With an administrator but no model
    // (one set only in the environment, then removed), the page asks again for the model alone.
    done: async () => app !== undefined && (await hasAdmin()),
    async resume(model) {
      await saveSettings(store, { model });
      settings = await readSettings(store, config.environment);
      placer = options.createPlacer(model);
      build();
    },
    checkModel: options.checkModel,
    finish,
    async signIn(c, member) {
      if (clonaar) {
        const sessions = createWebSessions({ clonaar, publicUrl: settings.publicUrl });
        const id = parsePersonId(member).id;
        // The first administrator's key, made with their password a moment ago, goes to their
        // browser's session and is then forgotten here.
        const key = madeKeys.get(id);
        madeKeys.delete(id);
        await sessions.start(c, id, key);
      }
    },
  });

  /** Saves the settings the setup page chose and adds the first administrator. */
  async function finish(input: {
    serverName?: string | undefined;
    publicUrl?: string | undefined;
    model?: ModelSettings | undefined;
    handle: string;
    displayName: string;
    password: string;
  }): Promise<{ member: string } | { problem: string }> {
    await saveSettings(store, {
      ...(input.serverName ? { serverName: input.serverName } : {}),
      ...(input.publicUrl ? { publicUrl: input.publicUrl } : {}),
      ...(input.model ? { model: input.model } : {}),
    });
    settings = await readSettings(store, config.environment);
    if (input.model) {
      placer = options.createPlacer(input.model);
    }
    build();
    if (!clonaar) {
      return { problem: 'The server still needs a name and a model.' };
    }
    try {
      const member = await clonaar.addMember({
        handle: input.handle,
        displayName: input.displayName,
        admin: true,
      });
      const { key } = await clonaar.accounts.setPassword(member.id, input.password);
      if (key) {
        madeKeys.set(member.id, key);
      }
      return { member: member.id };
    } catch (error) {
      if (error instanceof ClonaarMemoryError && error.code === 'invalid') {
        return { problem: `The username ${input.handle} is taken. Choose another.` };
      }
      throw error;
    }
  }

  build();

  const server = new Hono();
  server.get('/healthz', (c) => c.json({ status: 'ok' }));
  // After /healthz, so a container's health check does not count as the server being used.
  server.use('*', async (_c, next) => {
    if (app && updates) {
      const work = updates.due();
      if (work) {
        background(work);
      }
    }
    await next();
  });
  // A home is set up by the service, with its person's own sign-up: it has no setup page.
  if (!options.home) {
    server.route('/setup', setup);
  }
  server.all('*', (c) => {
    if (app) {
      // The connection travels on, so sign-in can count wrong passwords per address.
      return app.fetch(c.req.raw, c.env);
    }
    const path = new URL(c.req.url).pathname;
    if (options.home) {
      return problem(c, 'not_set_up', 'This service is not ready yet. Please try again later.');
    }
    if (path.startsWith('/v1/') || path === '/mcp' || path.startsWith('/oauth/')) {
      return problem(
        c,
        'not_set_up',
        'This server is not set up yet. Open /setup in a browser to finish setting it up.',
      );
    }
    return c.redirect('/setup', 302);
  });

  return {
    fetch: server.fetch,
    /** The service itself, once its name and model are known; a home's place calls it directly. */
    clonaar: (): ClonaarMemory | undefined => clonaar,
    /** Prints how to finish setting up, while no administrator exists. */
    async announce(origin: string) {
      if (options.home) {
        return;
      }
      const admin = await hasAdmin();
      if (admin && app) {
        return;
      }
      const link = `${origin}/setup?code=${code}`;
      log(
        admin
          ? `Clonaar Memory has no model to sort facts. To choose one, open ${link}`
          : app
            ? `To add the first administrator, open ${link}`
            : `Clonaar Memory is not set up yet. To set it up, open ${link}`,
      );
      log(`Setup code: ${code}`);
    },
    get serverName() {
      return clonaar?.serverName;
    },
  };
}
