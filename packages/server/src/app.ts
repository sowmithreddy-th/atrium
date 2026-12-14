import { timingSafeEqual } from 'node:crypto';
import {
  answeringRules,
  type ClonaarMemory,
  ClonaarMemoryError,
  LIMITS,
  memoriesFile,
  type OpenKey,
  type PersonId,
  parsePersonId,
} from '@clonaar/core';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { createMiddleware } from 'hono/factory';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';
import { createAccountRoutes, createJoinRoutes } from './account/routes.js';
import { createAdminRoutes, type ServerControl } from './admin/routes.js';
import { createGroupRoutes } from './groups/routes.js';
import type { HomeHosting } from './home.js';
import { handleMcpRequest } from './mcp.js';
import { createClientResolver } from './oauth/clients.js';
import {
  type ClientPolicy,
  DEFAULT_CLIENT_HOSTS,
  DEFAULT_REDIRECT_DOMAINS,
  parseNamedHosts,
} from './oauth/policy.js';
import { createOAuthRoutes, resourceMetadataUrl, resourceUrl } from './oauth/routes.js';
import { problem, problemFromError } from './problems.js';
import {
  accessView,
  blockView,
  connectionView,
  memberView,
  memoryView,
  sharedMemoryView,
} from './views.js';
import { createWebSessions, page } from './web/session.js';
import { notFoundPage } from './web/ui.js';

/** The largest memories file a member may import: room for the most memories a file may hold. */
export const MEMORIES_FILE_BYTES = 8 * 1024 * 1024;
const IMPORT_PATHS = new Set(['/account/import', '/v1/memories/import']);

export interface AppOptions {
  readonly clonaar: ClonaarMemory;
  /**
   * A token for the administrator routes under `/v1/admin`, for scripts. Administrators can use
   * their own access keys there too.
   */
  readonly adminToken?: string | undefined;
  /** Reported to MCP clients. */
  readonly version?: string;
  /**
   * This server's public origin, such as `https://clonaar.example`. When set, assistants can
   * connect by signing in (OAuth); without it, only members' own tokens open `/mcp`.
   */
  readonly publicUrl?: string | undefined;
  /** Which assistants may sign in. Defaults to ChatGPT, Claude, Gemini, Muse and Perplexity. */
  readonly clientPolicy?: ClientPolicy | undefined;
  /** Used to read assistants' client metadata documents. */
  readonly fetch?: typeof fetch | undefined;
  /**
   * How the administration page reads and changes the server's settings. Without it the page
   * shows the name and address and changes nothing.
   */
  readonly control?: ServerControl | undefined;
  /**
   * Whether members may add a photo (on unless false). A service that runs Clonaar Memory servers for others
   * turns it on once uploaded pictures are checked for known abuse images (docs/hosting.md).
   */
  readonly photos?: boolean | undefined;
  /** This server is one person's home on a service that keeps each person apart (see home.ts). */
  readonly home?: HomeHosting | undefined;
}

export const DEFAULT_CLIENT_POLICY: ClientPolicy = {
  clientHosts: parseNamedHosts(DEFAULT_CLIENT_HOSTS),
  redirectDomains: parseNamedHosts(DEFAULT_REDIRECT_DOMAINS),
};

type Env = { Variables: { member: PersonId; caller: string; key: OpenKey | undefined } };

/** How a save through an access key made without a program's name is shown. */
const UNLABELLED_KEY = 'An access key';

const placementSchema = z.enum(['shared', 'private']);

const schemas = {
  addMember: z.object({
    handle: z.string().min(1).max(64),
    displayName: z.string().min(1).max(100),
  }),
  remember: z.object({
    statements: z
      .array(z.string().min(1).max(LIMITS.statementLength))
      .min(1)
      .max(LIMITS.statementsPerCall),
  }),
  setPlacement: z.object({ placement: placementSchema }),
  ask: z.object({
    about: z.string().min(1).max(320),
    question: z.string().max(LIMITS.statementLength).optional(),
    limit: z.number().int().min(1).max(LIMITS.answerSize).optional(),
  }),
  person: z.object({ person: z.string().min(1).max(320) }),
  readers: z.object({ readers: z.enum(['everyone', 'approved']) }),
  memoryQuery: z.object({ placement: placementSchema.optional() }),
};

/**
 * The server HTTP API and web pages. Members authenticate with `Authorization: Bearer <token>`;
 * administrators with their own key or the admin token. Errors are RFC 9457 problem details.
 */
export function createApp(options: AppOptions) {
  const { clonaar, adminToken, publicUrl, version = '0.0.0' } = options;
  const home = options.home;
  const sessions = createWebSessions({
    clonaar,
    publicUrl,
    ...(home ? { signInUrl: (next: string) => home.links.signIn(next) } : {}),
  });
  const control: ServerControl = options.control ?? {
    settings: () => ({
      serverName: clonaar.serverName,
      publicUrl,
      fixed: { serverName: true, publicUrl: true, model: true },
    }),
    changeModel: async () => ({ problem: 'This server’s settings cannot be changed here.' }),
    changePublicUrl: async () => 'This server’s settings cannot be changed here.',
    encryption: () => undefined,
    encryptionKey: () => undefined,
    keySaved: async () => {},
    updates: () => undefined,
    turnUpdates: async () => 'This server does not check for new versions.',
  };
  const app = new Hono<Env>();

  app.use(secureHeaders());
  // A memories file may be far larger than any other request: it has its own, larger limit.
  const tooLarge = (c: Context) => problem(c, 'too_large', 'The request body is too large.');
  const ordinaryBody = bodyLimit({ maxSize: 256 * 1024, onError: tooLarge });
  const memoriesFileBody = bodyLimit({ maxSize: MEMORIES_FILE_BYTES, onError: tooLarge });
  app.use((c, next) =>
    IMPORT_PATHS.has(c.req.path) ? memoriesFileBody(c, next) : ordinaryBody(c, next),
  );
  app.onError((error, c) => problemFromError(c, error));
  // A person who mistyped an address gets a page; an app gets the problem it can read.
  app.notFound((c) =>
    c.req.method === 'GET' && (c.req.header('accept') ?? '').includes('text/html')
      ? page(c, notFoundPage(), 404)
      : problem(c, 'not_found', 'No such route.'),
  );

  app.get('/healthz', (c) => c.json({ status: 'ok' }));

  const admin = new Hono<Env>();
  admin.use(async (c, next) => {
    const token = bearer(c);
    if (!(adminToken && sameSecret(token, adminToken)) && !(await isAdminKey(token))) {
      return problem(c, 'unauthorized', 'An administrator’s key or the admin token is needed.');
    }
    await next();
  });
  admin.get('/members', async (c) => {
    const members = await clonaar.listMembers();
    return c.json({ members: members.map(memberView) });
  });
  admin.post('/members', async (c) => {
    const body = parse(schemas.addMember, await jsonBody(c));
    return c.json(memberView(await clonaar.addMember(body)), 201);
  });
  admin.post('/members/:person/tokens', async (c) => {
    const member = await clonaar.getMember(personParam(c, clonaar));
    return c.json({ token: await clonaar.issueToken(member.id) }, 201);
  });
  admin.delete('/members/:person/tokens', async (c) => {
    const revoked = await clonaar.revokeTokens(personParam(c, clonaar));
    return c.json({ revoked });
  });
  // A home has no administrators: nobody runs it but its own person.
  if (!home) {
    app.route('/v1/admin', admin);
  }

  if (publicUrl) {
    const policy = options.clientPolicy ?? DEFAULT_CLIENT_POLICY;
    const clients = createClientResolver({
      clonaar,
      policy,
      userAgent: `Clonaar Memory/${version} (+https://github.com/sowmithreddy-th/clonaar-memory)`,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
    app.route(
      '/',
      createOAuthRoutes({
        clonaar,
        clients,
        policy,
        publicUrl,
        sessions,
        home,
      }),
    );
  }

  app.get('/', (c) => c.redirect('/account', 302));
  app.route(
    '/account',
    createAccountRoutes({
      clonaar,
      sessions,
      publicUrl,
      announcement: () => control.updates()?.announcement,
      photos: options.photos !== false,
      home,
    }),
  );
  if (home) {
    const photosOn = options.photos !== false;
    app.route(
      '/',
      createGroupRoutes({
        home,
        sessions,
        publicUrl,
        personId: (username) => clonaar.personId(username),
        sharing: {
          withheld: async () => {
            const held = await clonaar.listWithheld(clonaar.personId(home.username) as PersonId);
            return new Set(held.map((one) => one.person.slice(0, one.person.lastIndexOf('@'))));
          },
          stop: async (username) => {
            await clonaar.withhold(
              clonaar.personId(home.username) as PersonId,
              clonaar.personId(username),
            );
          },
          again: (username) =>
            clonaar.shareAgain(
              clonaar.personId(home.username) as PersonId,
              clonaar.personId(username),
            ),
        },
        counts: home.sharedCounts
          ? {
              others: () => home.sharedCounts?.() ?? Promise.resolve(new Map()),
              mine: () => clonaar.sharedTotal(clonaar.personId(home.username) as PersonId),
            }
          : undefined,
        photos: photosOn
          ? async () => {
              const all = new Map(await home.photoVersions());
              for (const [id, version] of await clonaar.photoVersions()) all.set(id, version);
              return all;
            }
          : undefined,
      }),
    );
  }
  // A home is joined through the service's groups, and nobody administers it.
  if (!home) {
    app.route('/join', createJoinRoutes({ clonaar, sessions, publicUrl }));
    app.route(
      '/admin',
      createAdminRoutes({ clonaar, sessions, control, photos: options.photos !== false }),
    );
  }

  /** True if the token is the access key of an administrator. */
  async function isAdminKey(token: string | undefined): Promise<boolean> {
    const id = token ? await clonaar.authenticate(token) : undefined;
    if (!id) {
      return false;
    }
    try {
      return (await clonaar.getMember(id)).admin;
    } catch {
      return false;
    }
  }

  /** Accepts a member's own token, or at `/mcp` an assistant's OAuth access token. */
  const authenticate = (allowAssistants: boolean) =>
    createMiddleware<Env>(async (c, next) => {
      const token = bearer(c);
      const key = token ? await clonaar.authenticateKey(token) : undefined;
      const connection =
        token && !key && allowAssistants && publicUrl
          ? await clonaar.connections.identify(token, resourceUrl(publicUrl))
          : undefined;
      const member = key?.member ?? connection?.member;
      if (!member) {
        c.header(
          'WWW-Authenticate',
          allowAssistants && publicUrl
            ? `Bearer realm="clonaar-memory", resource_metadata="${resourceMetadataUrl(publicUrl)}"`
            : 'Bearer realm="clonaar-memory"',
        );
        return problem(c, 'unauthorized', 'The access token is missing or not valid.');
      }
      c.set('member', member);
      // The member's own key, if this token holds a copy: their private memories open for it.
      c.set('key', token ? await clonaar.vaults.withToken(token) : undefined);
      // Who is calling, as the member's page names them: the assistant that signed in, or the
      // program the key was made for.
      c.set('caller', connection?.clientName ?? key?.label ?? UNLABELLED_KEY);
      await next();
    });
  const memberAuth = authenticate(false);

  app.use(
    '/mcp',
    cors({
      origin: '*',
      allowHeaders: ['authorization', 'content-type', 'mcp-protocol-version', 'mcp-session-id'],
      exposeHeaders: ['www-authenticate', 'mcp-session-id'],
      maxAge: 600,
    }),
  );
  app.all('/mcp', authenticate(true), (c) =>
    handleMcpRequest(
      c.req.raw,
      clonaar,
      { member: c.var.member, assistant: c.var.caller, key: c.var.key },
      version,
    ),
  );

  const v1 = new Hono<Env>();
  v1.use(memberAuth);

  v1.get('/me', async (c) => c.json(memberView(await clonaar.getMember(c.var.member))));

  v1.post('/memories', async (c) => {
    const { statements } = parse(schemas.remember, await jsonBody(c));
    const results = await clonaar.remember(c.var.member, statements, { kind: 'api' }, c.var.key);
    return c.json({
      results: results.map((result) =>
        result.status === 'refused'
          ? { status: 'refused', reasons: result.reasons }
          : {
              status: result.status,
              memory: memoryView(result.memory),
              ...(result.status === 'stored' && result.replaces
                ? { replaces: memoryView(result.replaces) }
                : {}),
            },
      ),
    });
  });
  v1.get('/memories/export', async (c) => {
    const member = await clonaar.getMember(c.var.member);
    const memories = (await clonaar.listMemories(c.var.member, {}, c.var.key)).filter(
      (memory) => !memory.locked,
    );
    const photo = options.photos === false ? undefined : await clonaar.photo(member.id);
    return c.json(memoriesFile(member, memories, new Date(), photo));
  });
  v1.post('/memories/import', async (c) => {
    return c.json(await clonaar.importMemories(c.var.member, await jsonBody(c), c.var.key));
  });
  v1.get('/memories', async (c) => {
    const query = parse(schemas.memoryQuery, c.req.query());
    const memories = await clonaar.listMemories(c.var.member, query, c.var.key);
    return c.json({ memories: memories.map(memoryView) });
  });
  v1.patch('/memories/:id', async (c) => {
    const { placement } = parse(schemas.setPlacement, await jsonBody(c));
    return c.json(
      memoryView(await clonaar.setPlacement(c.var.member, c.req.param('id'), placement, c.var.key)),
    );
  });
  v1.delete('/memories/:id', async (c) => {
    await clonaar.forget(c.var.member, c.req.param('id'));
    return c.body(null, 204);
  });

  v1.get('/access', async (c) => {
    const overview = await clonaar.accessOverview(c.var.member);
    return c.json({
      viewers: overview.viewers.map(accessView),
      requests: overview.requests.map(accessView),
      reading: overview.reading.map(accessView),
      pending: overview.pending.map(accessView),
      readers: await clonaar.readers(c.var.member),
    });
  });
  v1.put('/access/readers', async (c) => {
    const { readers } = parse(schemas.readers, await jsonBody(c));
    return c.json({ readers: await clonaar.setReaders(c.var.member, readers) });
  });
  v1.post('/access/requests', async (c) => {
    const { person } = parse(schemas.person, await jsonBody(c));
    return c.json(accessView(await clonaar.requestAccess(c.var.member, person)), 201);
  });
  v1.delete('/access/reading/:person', async (c) => {
    await clonaar.leave(c.var.member, c.req.param('person'));
    return c.body(null, 204);
  });
  v1.put('/access/viewers/:person', async (c) => {
    return c.json(accessView(await clonaar.approve(c.var.member, c.req.param('person'))));
  });
  v1.delete('/access/viewers/:person', async (c) => {
    await clonaar.remove(c.var.member, c.req.param('person'));
    return c.body(null, 204);
  });

  v1.get('/blocks', async (c) => {
    const blocks = await clonaar.listBlocks(c.var.member);
    return c.json({ blocks: blocks.map(blockView) });
  });
  v1.put('/blocks/:person', async (c) => {
    return c.json(blockView(await clonaar.block(c.var.member, c.req.param('person'))));
  });
  v1.delete('/blocks/:person', async (c) => {
    await clonaar.unblock(c.var.member, c.req.param('person'));
    return c.body(null, 204);
  });

  v1.post('/ask', async (c) => {
    const input = parse(schemas.ask, await jsonBody(c));
    const answer = await clonaar.ask(c.var.member, input);
    return c.json({
      about: memberView(answer.about),
      memories: answer.memories.map(sharedMemoryView),
      guidance: answeringRules(answer.about.displayName),
      // Which facts bear on the question could not be checked just now: nothing is sent.
      ...(answer.unchecked ? { unchecked: true } : {}),
    });
  });

  v1.get('/connections', async (c) => {
    const connections = await clonaar.connections.list(c.var.member);
    return c.json({ connections: connections.map(connectionView) });
  });
  v1.delete('/connections/:id', async (c) => {
    await clonaar.connections.remove(c.var.member, c.req.param('id'));
    return c.body(null, 204);
  });

  app.route('/v1', v1);
  return app;
}

async function jsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new ClonaarMemoryError('invalid', 'The body must be JSON.');
  }
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const detail = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
      .join('; ');
    throw new ClonaarMemoryError('invalid', detail);
  }
  return result.data;
}

function personParam(c: Context, clonaar: ClonaarMemory): PersonId {
  const value = c.req.param('person') ?? '';
  try {
    return parsePersonId(value.includes('@') ? value : `${value}@${clonaar.serverName}`).id;
  } catch {
    throw new ClonaarMemoryError('invalid', `Not a valid person: "${value}".`);
  }
}

function bearer(c: Context): string | undefined {
  const header = c.req.header('authorization');
  return header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
}

function sameSecret(given: string | undefined, expected: string): boolean {
  if (!given) {
    return false;
  }
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
