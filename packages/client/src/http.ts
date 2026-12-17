/** Error codes the server returns. */
export type ClonaarMemoryErrorCode =
  | 'invalid'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'not_available'
  | 'too_large'
  /** Too many tries in a short time; try again in a few minutes. */
  | 'rate_limited'
  | 'internal'
  /** The server has not been set up yet: open `/setup` on it in a browser. */
  | 'not_set_up'
  /** The server could not be reached, or answered with something other than Clonaar Memory's errors. */
  | 'network';

/** A request the server refused, or one that could not be made. */
export class ClonaarMemoryApiError extends Error {
  override readonly name = 'ClonaarMemoryApiError';

  constructor(
    readonly code: ClonaarMemoryErrorCode,
    message: string,
    /** The HTTP status, or 0 when the server was not reached. */
    readonly status: number,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

export interface TransportOptions {
  /** The server's address, such as `https://clonaar.example`. */
  readonly baseUrl: string;
  readonly token: string;
  /** Defaults to the global `fetch`. */
  readonly fetch?: typeof fetch;
  /** Milliseconds before a request is abandoned. Defaults to 30 seconds. */
  readonly timeoutMs?: number;
}

/** The codes the server sends, as listed in docs/api.md (a test keeps the two the same). */
export const SERVER_ERROR_CODES: readonly ClonaarMemoryErrorCode[] = [
  'invalid',
  'unauthorized',
  'forbidden',
  'not_found',
  'not_available',
  'too_large',
  'rate_limited',
  'internal',
  'not_set_up',
];
const CODES = new Set<string>(SERVER_ERROR_CODES);

export class Transport {
  readonly #base: string;
  readonly #token: string;
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;

  constructor(options: TransportOptions) {
    if (!options.token) {
      throw new TypeError('A token is required.');
    }
    this.#base = new URL(options.baseUrl).href.replace(/\/+$/, '');
    this.#token = options.token;
    this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.#timeoutMs = options.timeoutMs ?? 30_000;
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await this.#fetch(`${this.#base}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${this.#token}`,
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      throw new ClonaarMemoryApiError(
        'network',
        timedOut
          ? 'The Clonaar Memory server did not answer in time.'
          : 'The Clonaar Memory server could not be reached.',
        0,
        { cause: error },
      );
    }
    if (response.status === 204) {
      return undefined as T;
    }
    const payload = (await response.json().catch(() => undefined)) as
      | Record<string, unknown>
      | undefined;
    if (!response.ok) {
      const code =
        typeof payload?.code === 'string' && CODES.has(payload.code) ? payload.code : 'network';
      const detail =
        typeof payload?.detail === 'string'
          ? payload.detail
          : `The server answered ${response.status}.`;
      throw new ClonaarMemoryApiError(code as ClonaarMemoryErrorCode, detail, response.status);
    }
    return payload as T;
  }
}

/** A path segment, encoded. */
export function segment(value: string): string {
  return encodeURIComponent(value);
}
