import { createHash, randomUUID } from 'node:crypto';
import type { SignInProof } from './accounts.js';
import { ClonaarMemoryError } from './errors.js';
import type { Connection, Credential, RegisteredClient } from './model.js';
import type { PersonId } from './person-id.js';
import { hash, routedSecret, sameText } from './secrets.js';
import type { ClonaarMemoryStore } from './store.js';
import type { OpenKey } from './vault.js';
import type { Vaults } from './vaults.js';

/**
 * Connected assistants: OAuth 2.1 authorization for the MCP connector (authorization code with
 * PKCE, refresh token rotation). The server handles HTTP and decides which clients may connect;
 * the rules for codes and tokens live here.
 */

/** How long each credential lives, in milliseconds. */
export const CONNECTION_TTL = {
  /** The sign-in page, from opening it to pressing Allow. */
  request: 10 * 60_000,
  /** The code the assistant exchanges for tokens; it does so at once. */
  code: 60_000,
  /** An access token, held by another company's servers, so short. */
  access: 60 * 60_000,
  /** A refresh token, rotated on every use: how long a connection survives without use. */
  refresh: 90 * 24 * 60 * 60_000,
} as const;

/** What an assistant asked for when it sent the member to the sign-in page. */
export interface AuthorizationRequest {
  readonly clientId: string;
  /** The name shown to the member, decided by the server, never taken from the client's claim. */
  readonly clientName: string;
  readonly redirectUri: string;
  /** The PKCE S256 challenge. */
  readonly codeChallenge: string;
  /** The protected resource the tokens are for, such as `https://clonaar.example/mcp`. */
  readonly resource: string;
  readonly state?: string | undefined;
}

/** Where clients that registered themselves (RFC 7591) are kept. */
export interface ClientBook {
  add(client: RegisteredClient): Promise<void>;
  get(id: string): Promise<RegisteredClient | undefined>;
}

export interface TokenSet {
  readonly accessToken: string;
  readonly refreshToken: string;
  /** Seconds until the access token expires. */
  readonly expiresIn: number;
}

const ACCESS_PREFIX = 'cma_';
const REFRESH_PREFIX = 'cmf_';
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;
/** Write a connection's last use at most this often. */
const TOUCH_INTERVAL = 5 * 60_000;

export function createConnections(deps: {
  store: ClonaarMemoryStore;
  now: () => Date;
  /** Checks a sign-in and opens the member's key, as `Clonaar Memory.accounts.unlock` does. */
  unlock: (proof: SignInProof) => Promise<{ member: PersonId; key?: OpenKey | undefined }>;
  vaults: Vaults;
  /** Named in every code and token, when a service routes them (see `routedSecret`). */
  route?: string | undefined;
  /** Where registered clients are kept, when not in this store (a service shares one place). */
  clients?: ClientBook | undefined;
}) {
  const { store, now, unlock, vaults, route } = deps;
  const book: ClientBook = deps.clients ?? {
    add: (client) => store.addClient(client),
    get: (id) => store.getClient(id),
  };

  /** A copy of the member's key for a credential, locked by its token; none without a key. */
  const copyFor = async (key: OpenKey | undefined, token: string) =>
    key ? { vault: await key.copyFor('assistant', token) } : {};

  const later = (ms: number) => new Date(now().getTime() + ms);

  async function identify(token: string, resource: string): Promise<Connection | undefined> {
    if (!token.startsWith(ACCESS_PREFIX)) {
      return undefined;
    }
    const credential = await store.findCredential(hash(token), 'access');
    if (
      !credential?.connection ||
      credential.expiresAt <= now() ||
      credential.data.resource !== resource
    ) {
      return undefined;
    }
    const connection = await store.getConnection(credential.connection);
    if (!connection) {
      return undefined;
    }
    if (now().getTime() - connection.lastUsedAt.getTime() > TOUCH_INTERVAL) {
      await store.touchConnection(connection.id, now());
    }
    return connection;
  }

  /** New tokens; each holds its own copy of the member's key when the caller opened it. */
  async function issueTokens(
    connection: string,
    resource: string,
    key: OpenKey | undefined,
  ): Promise<TokenSet> {
    const accessToken = ACCESS_PREFIX + routedSecret(route);
    const refreshToken = REFRESH_PREFIX + routedSecret(route);
    await store.addCredentials([
      {
        hash: hash(accessToken),
        kind: 'access',
        connection,
        data: { resource, ...(await copyFor(key, accessToken)) },
        expiresAt: later(CONNECTION_TTL.access),
      },
      {
        hash: hash(refreshToken),
        kind: 'refresh',
        connection,
        data: { resource, ...(await copyFor(key, refreshToken)) },
        expiresAt: later(CONNECTION_TTL.refresh),
      },
    ]);
    return { accessToken, refreshToken, expiresIn: CONNECTION_TTL.access / 1000 };
  }

  /** Takes a single-use credential. Throws invalid_grant style errors for anything unusable. */
  async function take(token: string, kind: Credential['kind']): Promise<Credential> {
    const taken = await store.takeCredential(hash(token), kind, now());
    if (!taken) {
      throw new ClonaarMemoryError('invalid', 'The grant is not valid.');
    }
    if (taken.alreadyUsed) {
      // A used code or refresh token presented again means it was copied: end the connection.
      const connection = taken.credential.connection ?? taken.credential.data.connection;
      if (connection) {
        await store.deleteConnection(connection);
      }
      throw new ClonaarMemoryError('invalid', 'The grant was already used.');
    }
    if (taken.credential.expiresAt <= now()) {
      throw new ClonaarMemoryError('invalid', 'The grant has expired.');
    }
    return taken.credential;
  }

  /** The sign-in in progress, or undefined once it expired or was answered. */
  /** Turns an approved request into a code for the member, holding a copy of their key. */
  async function issueCode(
    id: string,
    member: PersonId,
    key: OpenKey | undefined,
  ): Promise<string> {
    const credential = await take(id, 'request');
    const code = routedSecret(route);
    await store.addCredentials([
      {
        hash: hash(code),
        kind: 'code',
        data: {
          ...credential.data,
          member,
          connection: randomUUID(),
          ...(await copyFor(key, code)),
        },
        expiresAt: later(CONNECTION_TTL.code),
      },
    ]);
    return code;
  }

  async function pending(id: string): Promise<AuthorizationRequest | undefined> {
    const found = await store.findCredential(hash(id), 'request');
    if (!found || found.usedAt || found.expiresAt <= now()) {
      return undefined;
    }
    return toRequest(found.data);
  }

  return {
    /** Registers a client that has no metadata document (RFC 7591). The server checks its URIs. */
    async registerClient(input: {
      name: string;
      redirectUris: readonly string[];
    }): Promise<RegisteredClient> {
      const client: RegisteredClient = {
        id: randomUUID(),
        name: input.name,
        redirectUris: input.redirectUris,
        createdAt: now(),
      };
      await book.add(client);
      return client;
    },

    getClient: (id: string) => book.get(id),

    /** Records a sign-in in progress and returns its id, which the sign-in page carries. */
    async begin(request: AuthorizationRequest): Promise<string> {
      await store.deleteExpiredCredentials(now());
      const id = routedSecret(route);
      await store.addCredentials([
        {
          hash: hash(id),
          kind: 'request',
          data: {
            clientId: request.clientId,
            clientName: request.clientName,
            redirectUri: request.redirectUri,
            codeChallenge: request.codeChallenge,
            resource: request.resource,
            ...(request.state === undefined ? {} : { state: request.state }),
          },
          expiresAt: later(CONNECTION_TTL.request),
        },
      ]);
      return id;
    },

    pending,

    /**
     * The member allows the assistant, proving who they are with their username and password or
     * their own access key. Returns where to send them back. A wrong answer leaves the request
     * open, so they can try again.
     */
    async approve(
      id: string,
      proof: SignInProof,
    ): Promise<{ request: AuthorizationRequest; code: string }> {
      const request = await pending(id);
      if (!request) {
        throw new ClonaarMemoryError(
          'not_found',
          'This sign-in has expired. Start again from the assistant.',
        );
      }
      const { member, key } = await unlock(proof);
      return { request, code: await issueCode(id, member, key) };
    },

    /**
     * The member approves while signed in already, with the key their session holds: where their
     * password is kept by an account elsewhere (a hosted Clonaar Memory), so the consent page never asks it.
     */
    async approveAs(
      id: string,
      member: PersonId,
      key: OpenKey | undefined,
    ): Promise<{ request: AuthorizationRequest; code: string }> {
      const request = await pending(id);
      if (!request) {
        throw new ClonaarMemoryError(
          'not_found',
          'This sign-in has expired. Start again from the assistant.',
        );
      }
      return { request, code: await issueCode(id, member, key) };
    },

    /** The member declines. Returns where to send them back, or undefined if it had expired. */
    async deny(id: string): Promise<AuthorizationRequest | undefined> {
      const request = await pending(id);
      if (request) {
        await take(id, 'request');
      }
      return request;
    },

    /** Exchanges a code for tokens (RFC 6749 §4.1.3 with PKCE, RFC 7636). */
    async exchangeCode(input: {
      code: string;
      clientId: string;
      redirectUri: string;
      codeVerifier: string;
      resource?: string | undefined;
    }): Promise<TokenSet> {
      const { data } = await take(input.code, 'code');
      if (
        data.clientId !== input.clientId ||
        data.redirectUri !== input.redirectUri ||
        (input.resource !== undefined && data.resource !== input.resource) ||
        !VERIFIER.test(input.codeVerifier) ||
        !sameText(challengeOf(input.codeVerifier), data.codeChallenge ?? '')
      ) {
        throw new ClonaarMemoryError('invalid', 'The grant does not match this request.');
      }
      const member = data.member as PersonId;
      if (!(await store.getMember(member))) {
        throw new ClonaarMemoryError('invalid', 'The grant is not valid.');
      }
      const connection: Connection = {
        id: data.connection ?? randomUUID(),
        member,
        clientId: input.clientId,
        clientName: data.clientName ?? input.clientId,
        createdAt: now(),
        lastUsedAt: now(),
      };
      await store.addConnection(connection);
      const key = await vaults.withCopy(member, 'assistant', data.vault, input.code);
      return issueTokens(connection.id, data.resource ?? '', key);
    },

    /** Swaps a refresh token for new tokens. A refresh token used twice ends the connection. */
    async refresh(input: {
      refreshToken: string;
      clientId: string;
      resource?: string | undefined;
    }): Promise<TokenSet> {
      if (!input.refreshToken.startsWith(REFRESH_PREFIX)) {
        throw new ClonaarMemoryError('invalid', 'The grant is not valid.');
      }
      const credential = await take(input.refreshToken, 'refresh');
      const connection =
        credential.connection && (await store.getConnection(credential.connection));
      if (
        !connection ||
        connection.clientId !== input.clientId ||
        (input.resource !== undefined && credential.data.resource !== input.resource)
      ) {
        throw new ClonaarMemoryError('invalid', 'The grant is not valid.');
      }
      const key = await vaults.withCopy(
        connection.member,
        'assistant',
        credential.data.vault,
        input.refreshToken,
      );
      return issueTokens(connection.id, credential.data.resource ?? '', key);
    },

    /** The member an access token acts for, if it is valid for this resource. */
    async authenticate(token: string, resource: string): Promise<PersonId | undefined> {
      return (await identify(token, resource))?.member;
    },

    /** The connection an access token belongs to, if it is valid for this resource. */
    identify,

    /** Revokes the connection an access or refresh token belongs to (RFC 7009). */
    async revoke(token: string, clientId?: string): Promise<void> {
      const kind = token.startsWith(ACCESS_PREFIX)
        ? 'access'
        : token.startsWith(REFRESH_PREFIX)
          ? 'refresh'
          : undefined;
      const credential = kind && (await store.findCredential(hash(token), kind));
      if (!credential?.connection) {
        return;
      }
      const connection = await store.getConnection(credential.connection);
      if (connection && (clientId === undefined || connection.clientId === clientId)) {
        await store.deleteConnection(connection.id);
      }
    },

    /** The assistants connected to a member, most recently used first. */
    list: (member: PersonId) => store.listConnections(member),

    /** Disconnects one of the member's assistants. */
    async remove(member: PersonId, id: string): Promise<void> {
      const connection = await store.getConnection(id);
      if (!connection || connection.member !== member) {
        throw new ClonaarMemoryError('not_found', 'No such connection.');
      }
      await store.deleteConnection(id);
    },
  };
}

function toRequest(data: Readonly<Record<string, string>>): AuthorizationRequest {
  return {
    clientId: data.clientId ?? '',
    clientName: data.clientName ?? '',
    redirectUri: data.redirectUri ?? '',
    codeChallenge: data.codeChallenge ?? '',
    resource: data.resource ?? '',
    ...(data.state === undefined ? {} : { state: data.state }),
  };
}

/** The PKCE S256 challenge for a verifier. */
export function challengeOf(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}
