import type { ClonaarMemory } from '@clonaar/core';
import {
  assistantForRedirect,
  type ClientPolicy,
  checkClientIdUrl,
  redirectAllowed,
} from './policy.js';

/** A client allowed to use a redirect URI, with the name the member is shown. */
export interface ResolvedClient {
  readonly clientId: string;
  readonly name: string;
  readonly redirectUris: readonly string[];
}

export type ClientResult = { ok: true; client: ResolvedClient } | { ok: false; reason: string };

const CACHE_MS = 60 * 60_000;
const MAX_DOCUMENT_BYTES = 16 * 1024;
const FETCH_TIMEOUT_MS = 5_000;

/**
 * Copies of the documents of the assistants named in the default policy, used only when fetching
 * the live one fails (claude.ai has refused server fetches before). They pass the same checks and
 * allow only that assistant's own redirect URIs. The live document wins whenever it can be read.
 */
const KNOWN_DOCUMENTS: Readonly<Record<string, unknown>> = {
  'https://claude.ai/oauth/mcp-oauth-client-metadata': {
    client_id: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
    redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
  },
  'https://chatgpt.com/oauth/client.json': {
    client_id: 'https://chatgpt.com/oauth/client.json',
    redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
  },
};

/** Parses a client metadata document fetched from `clientId`. */
export function parseClientDocument(clientId: string, name: string, raw: unknown): ClientResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'The client document is not a JSON object.' };
  }
  const document = raw as Record<string, unknown>;
  if (document.client_id !== clientId) {
    return { ok: false, reason: 'The client document names a different client id.' };
  }
  const redirectUris = Array.isArray(document.redirect_uris)
    ? document.redirect_uris.filter((uri): uri is string => typeof uri === 'string')
    : [];
  if (redirectUris.length === 0) {
    return { ok: false, reason: 'The client document lists no redirect URIs.' };
  }
  return { ok: true, client: { clientId, name, redirectUris } };
}

/**
 * Client ids a person types. Muse (Meta AI's assistant) neither registers itself nor publishes a
 * client document: its "Add custom connector" sheet asks the person for a client id and sends exactly
 * that, with Meta's own redirect address and PKCE. The connect steps say to type `muse`. Safe for the
 * reason registration is: a public client whose code can only go to Meta's fixed address, bound by
 * PKCE, and named on the consent page from this table, never from what the caller sent.
 */
export const TYPED_CLIENTS: Readonly<Record<string, { name: string; redirectUris: string[] }>> = {
  muse: { name: 'Muse', redirectUris: ['https://agent.meta.ai/api/hatch/oauth/callback'] },
};

export function createClientResolver(options: {
  clonaar: ClonaarMemory;
  policy: ClientPolicy;
  userAgent: string;
  fetch?: typeof fetch;
  now?: () => number;
}) {
  const { clonaar, policy, userAgent } = options;
  const request = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const cache = new Map<string, { client: ResolvedClient; at: number }>();

  async function fetchDocument(clientId: string): Promise<unknown> {
    const response = await request(clientId, {
      headers: { accept: 'application/json', 'user-agent': userAgent },
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`status ${response.status}`);
    }
    const body = await response.text();
    if (body.length > MAX_DOCUMENT_BYTES) {
      throw new Error('document too large');
    }
    return JSON.parse(body) as unknown;
  }

  async function documentClient(clientId: string): Promise<ClientResult> {
    const checked = checkClientIdUrl(policy, clientId);
    if (!checked.ok) {
      return checked;
    }
    const cached = cache.get(clientId);
    if (cached && now() - cached.at < CACHE_MS) {
      return { ok: true, client: cached.client };
    }
    let result: ClientResult;
    try {
      result = parseClientDocument(clientId, checked.name, await fetchDocument(clientId));
    } catch (error) {
      const known = KNOWN_DOCUMENTS[clientId];
      console.warn(
        `Could not read the client document at ${clientId} (${String(error)})${known ? '; using the copy kept by Clonaar Memory' : ''}.`,
      );
      if (!known) {
        return { ok: false, reason: 'The client document could not be read.' };
      }
      result = parseClientDocument(clientId, checked.name, known);
    }
    if (result.ok) {
      cache.set(clientId, { client: result.client, at: now() });
    }
    return result;
  }

  async function registeredClient(clientId: string): Promise<ClientResult> {
    const client = await clonaar.connections.getClient(clientId);
    const name = client?.redirectUris[0] && assistantForRedirect(policy, client.redirectUris[0]);
    return client && name
      ? { ok: true, client: { clientId, name, redirectUris: client.redirectUris } }
      : { ok: false, reason: 'Unknown client.' };
  }

  return {
    /** Resolves a client and checks the redirect URI it asked for. */
    async resolve(clientId: string, redirectUri: string): Promise<ClientResult> {
      const typed = Object.hasOwn(TYPED_CLIENTS, clientId) ? TYPED_CLIENTS[clientId] : undefined;
      const result: ClientResult = typed
        ? { ok: true, client: { clientId, ...typed } }
        : clientId.startsWith('https://')
          ? await documentClient(clientId)
          : await registeredClient(clientId);
      if (result.ok && !redirectAllowed(result.client.redirectUris, redirectUri)) {
        return { ok: false, reason: 'The redirect URI is not registered for this client.' };
      }
      return result;
    },
  };
}

export type ClientResolver = ReturnType<typeof createClientResolver>;
