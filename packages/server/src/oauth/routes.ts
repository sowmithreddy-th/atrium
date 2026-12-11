import { type Atrium, AtriumError } from '@atrium-ai/core';
import { type Context, Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import type { HomeHosting } from '../home.js';
import type { AccountHosting } from '../hosted-accounts.js';
import { readForm } from '../problems.js';
import type { WebSessions } from '../web/session.js';
import type { ClientResolver } from './clients.js';
import { consentPage, errorPage } from './page.js';
import { assistantForRedirect, type ClientPolicy, isLoopback } from './policy.js';

export interface OAuthOptions {
  readonly atrium: Atrium;
  readonly clients: ClientResolver;
  readonly policy: ClientPolicy;
  /** This server's public origin, such as `https://atrium.example`; the OAuth issuer. */
  readonly publicUrl: string;
  /** The web sessions, for a member already signed in through their account. */
  readonly sessions?: WebSessions | undefined;
  /** When people sign in with an account kept elsewhere; see `hosted-accounts.ts`. */
  readonly accounts?: AccountHosting | undefined;
  /** This server is one person's home (see home.ts): its service's page signs them in. */
  readonly home?: HomeHosting | undefined;
}

export const MCP_PATH = '/mcp';

export function resourceUrl(publicUrl: string): string {
  return `${publicUrl}${MCP_PATH}`;
}

export function resourceMetadataUrl(publicUrl: string): string {
  return `${publicUrl}/.well-known/oauth-protected-resource${MCP_PATH}`;
}

const authorizeQuery = z.object({
  response_type: z.string(),
  client_id: z.string().min(1).max(2_000),
  redirect_uri: z.string().min(1).max(2_000),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  code_challenge_method: z.string(),
  state: z.string().max(2_000).optional(),
  resource: z.string().max(2_000).optional(),
  scope: z.string().max(2_000).optional(),
});

const registration = z.object({
  redirect_uris: z.array(z.string().max(2_000)).min(1).max(5),
  client_name: z.string().max(100).optional(),
  token_endpoint_auth_method: z.literal('none').optional(),
  grant_types: z.array(z.enum(['authorization_code', 'refresh_token'])).optional(),
  response_types: z.array(z.literal('code')).optional(),
});

/**
 * The OAuth 2.1 authorization server for the MCP connector: discovery (RFC 9728, RFC 8414), the
 * sign-in page, the token endpoint with PKCE, revocation (RFC 7009) and registration (RFC 7591).
 */
export function createOAuthRoutes({
  atrium,
  clients,
  policy,
  publicUrl,
  sessions,
  accounts,
  home,
}: OAuthOptions) {
  const app = new Hono();
  const resource = resourceUrl(publicUrl);
  /** Where someone signs in first, when that happens elsewhere: the account service, or a home's. */
  const elsewhere = (accounts || home) && sessions ? sessions : undefined;
  const signInFirst = (next: string, c: Context) =>
    accounts ? accounts.signInUrl(next, new URL(c.req.url)) : (home?.links.signIn(next) ?? next);

  // Assistants' servers call these, and browser-based MCP tools may too.
  const open = cors({ origin: '*', allowMethods: ['GET', 'POST'], maxAge: 600 });
  app.use('/.well-known/*', open);
  app.use('/oauth/token', open);
  app.use('/oauth/revoke', open);
  app.use('/oauth/register', open);

  const protectedResource = (c: Context) =>
    metadata(c, {
      resource,
      authorization_servers: [publicUrl],
      bearer_methods_supported: ['header'],
      resource_name: `Atrium on ${atrium.serverName}`,
    });
  app.get('/.well-known/oauth-protected-resource', protectedResource);
  app.get(`/.well-known/oauth-protected-resource${MCP_PATH}`, protectedResource);

  app.get('/.well-known/oauth-authorization-server', (c) =>
    metadata(c, {
      issuer: publicUrl,
      authorization_endpoint: `${publicUrl}/oauth/authorize`,
      token_endpoint: `${publicUrl}/oauth/token`,
      registration_endpoint: `${publicUrl}/oauth/register`,
      revocation_endpoint: `${publicUrl}/oauth/revoke`,
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    }),
  );

  app.get('/oauth/authorize', async (c) => {
    const parsed = authorizeQuery.safeParse(c.req.query());
    const clientId = c.req.query('client_id') ?? '';
    const redirectUri = c.req.query('redirect_uri') ?? '';
    // Until the client and its redirect URI are trusted, errors are shown, never redirected.
    const resolved = await clients.resolve(clientId, redirectUri);
    if (!resolved.ok) {
      return page(c, errorPage(resolved.reason), 400);
    }
    const state = c.req.query('state');
    const fail = (error: string) => redirect(c, redirectUri, { error, state, iss: publicUrl });
    if (c.req.query('response_type') !== 'code') {
      return fail('unsupported_response_type');
    }
    if (!parsed.success || parsed.data.code_challenge_method !== 'S256') {
      return fail('invalid_request');
    }
    if (parsed.data.resource !== undefined && parsed.data.resource !== resource) {
      return fail('invalid_target');
    }
    // A home keeps the request once its person is known, so they sign in before it begins: begun
    // first, it would be kept in a home that is not theirs.
    const signedInHome = home && sessions ? await sessions.current(c) : null;
    if (home && !signedInHome) {
      const url = new URL(c.req.url);
      return c.redirect(signInFirst(`${url.pathname}${url.search}`, c), 303);
    }
    const requestId = await atrium.connections.begin({
      clientId,
      clientName: resolved.client.name,
      redirectUri,
      codeChallenge: parsed.data.code_challenge,
      resource,
      state,
    });
    if (signedInHome) {
      return page(
        c,
        consentFor(requestId, resolved.client.name, redirectUri, {
          signedInAs: signedInHome.member,
        }),
      );
    }
    if (accounts && sessions) {
      // The member signs in through their account, which brings them back to answer.
      return c.redirect(
        accounts.signInUrl(`/oauth/consent?request=${requestId}`, new URL(c.req.url)),
        303,
      );
    }
    return page(c, consentFor(requestId, resolved.client.name, redirectUri));
  });

  if (elsewhere) {
    app.get('/oauth/consent', async (c) => {
      const requestId = c.req.query('request') ?? '';
      const pending = await atrium.connections.pending(requestId);
      if (!pending) {
        return page(c, errorPage('This sign-in has expired or was already answered.'), 400);
      }
      const signedIn = await elsewhere.current(c);
      if (!signedIn) {
        return c.redirect(signInFirst(`/oauth/consent?request=${requestId}`, c), 303);
      }
      return page(
        c,
        consentFor(requestId, pending.clientName, pending.redirectUri, {
          signedInAs: signedIn.member,
        }),
      );
    });
  }

  app.post('/oauth/authorize', async (c) => {
    const form = await readForm(c);
    const requestId = typeof form.request === 'string' ? form.request : '';
    const pending = await atrium.connections.pending(requestId);
    if (!pending) {
      return page(c, errorPage('This sign-in has expired or was already answered.'), 400);
    }
    const reply = { state: pending.state, iss: publicUrl };
    if (form.decision !== 'allow') {
      await atrium.connections.deny(requestId);
      return redirect(c, pending.redirectUri, { error: 'access_denied', ...reply });
    }
    if (elsewhere) {
      const signedIn = await elsewhere.current(c);
      if (!signedIn) {
        return c.redirect(signInFirst(`/oauth/consent?request=${requestId}`, c), 303);
      }
      const { code } = await atrium.connections.approveAs(
        requestId,
        signedIn.member.id,
        await atrium.vaults.withToken(signedIn.token),
      );
      return redirect(c, pending.redirectUri, { code, ...reply });
    }
    const text = (name: string) => (typeof form[name] === 'string' ? form[name].trim() : '');
    const key = text('key');
    const username = text('username');
    try {
      const { code } = await atrium.connections.approve(
        requestId,
        key
          ? { key }
          : { username, password: typeof form.password === 'string' ? form.password : '' },
      );
      return redirect(c, pending.redirectUri, { code, ...reply });
    } catch (error) {
      if (
        error instanceof AtriumError &&
        (error.code === 'forbidden' || error.code === 'rate_limited')
      ) {
        const again = consentFor(requestId, pending.clientName, pending.redirectUri, {
          error: error.message,
          username: key ? undefined : username,
        });
        return page(c, again, error.code === 'rate_limited' ? 429 : 401);
      }
      throw error;
    }
  });

  app.post('/oauth/token', async (c) => {
    const form = await formBody(c);
    try {
      if (form.grant_type === 'authorization_code') {
        if (!form.code || !form.client_id || !form.redirect_uri || !form.code_verifier) {
          return tokenError(
            c,
            'invalid_request',
            'code, client_id, redirect_uri and code_verifier are required.',
          );
        }
        return tokens(
          c,
          await atrium.connections.exchangeCode({
            code: form.code,
            clientId: form.client_id,
            redirectUri: form.redirect_uri,
            codeVerifier: form.code_verifier,
            resource: form.resource,
          }),
        );
      }
      if (form.grant_type === 'refresh_token') {
        if (!form.refresh_token || !form.client_id) {
          return tokenError(c, 'invalid_request', 'refresh_token and client_id are required.');
        }
        return tokens(
          c,
          await atrium.connections.refresh({
            refreshToken: form.refresh_token,
            clientId: form.client_id,
            resource: form.resource,
          }),
        );
      }
      return tokenError(c, 'unsupported_grant_type', 'Use authorization_code or refresh_token.');
    } catch (error) {
      if (error instanceof AtriumError && error.code === 'invalid') {
        return tokenError(c, 'invalid_grant', error.message);
      }
      throw error;
    }
  });

  app.post('/oauth/revoke', async (c) => {
    const form = await formBody(c);
    if (form.token) {
      await atrium.connections.revoke(form.token, form.client_id);
    }
    // RFC 7009 §2.2: the same answer whether or not the token existed.
    return c.body(null, 200);
  });

  app.post('/oauth/register', async (c) => {
    const body = registration.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) {
      return c.json(
        { error: 'invalid_client_metadata', error_description: 'Invalid metadata.' },
        400,
      );
    }
    const names = body.data.redirect_uris.map((uri) => assistantForRedirect(policy, uri));
    const name = names[0];
    if (!name || names.some((other) => other !== name)) {
      return c.json(
        {
          error: 'invalid_redirect_uri',
          error_description: 'Every redirect URI must be HTTPS on a domain this server accepts.',
        },
        400,
      );
    }
    const client = await atrium.connections.registerClient({
      name,
      redirectUris: body.data.redirect_uris,
    });
    return c.json(
      {
        client_id: client.id,
        client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
        client_name: name,
        redirect_uris: client.redirectUris,
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
      },
      201,
    );
  });

  function consentFor(
    requestId: string,
    clientName: string,
    redirectUri: string,
    again: {
      error?: string;
      username?: string | undefined;
      signedInAs?: { id: string; displayName: string } | undefined;
    } = {},
  ) {
    return consentPage({
      ...(again.signedInAs ? { signedInAs: again.signedInAs } : {}),
      requestId,
      clientName,
      serverName: atrium.serverName,
      returnTo: new URL(redirectUri).host,
      loopback: isLoopback(redirectUri),
      ...(again.error === undefined ? {} : { error: again.error }),
      ...(again.username ? { username: again.username } : {}),
    });
  }

  return app;
}

function metadata(c: Context, body: Record<string, unknown>) {
  c.header('Cache-Control', 'public, max-age=300');
  return c.json(body);
}

function page(
  c: Context,
  content: { html: string; csp: string },
  status: 200 | 400 | 401 | 429 = 200,
) {
  c.header('Content-Security-Policy', content.csp);
  c.header('Cache-Control', 'no-store');
  return c.html(content.html, status);
}

function redirect(c: Context, to: string, params: Record<string, string | undefined>) {
  const url = new URL(to);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) {
      url.searchParams.set(name, value);
    }
  }
  c.header('Cache-Control', 'no-store');
  return c.redirect(url.toString(), 302);
}

/** The token and revocation endpoints take form bodies (RFC 6749); JSON is accepted too. */
async function formBody(c: Context): Promise<Record<string, string | undefined>> {
  const type = c.req.header('content-type') ?? '';
  const parsed: unknown = type.includes('application/json')
    ? await c.req.json().catch(() => ({}))
    : await readForm(c);
  // A JSON body may be anything at all: only an object has fields.
  const raw =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  return Object.fromEntries(
    Object.entries(raw).map(([name, value]) => [
      name,
      typeof value === 'string' ? value : undefined,
    ]),
  );
}

function tokens(
  c: Context,
  issued: { accessToken: string; refreshToken: string; expiresIn: number },
) {
  c.header('Cache-Control', 'no-store');
  return c.json({
    access_token: issued.accessToken,
    token_type: 'Bearer',
    expires_in: issued.expiresIn,
    refresh_token: issued.refreshToken,
  });
}

function tokenError(c: Context, error: string, description: string) {
  c.header('Cache-Control', 'no-store');
  return c.json({ error, error_description: description }, 400);
}
