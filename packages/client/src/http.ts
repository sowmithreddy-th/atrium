/** Error codes the server returns. */
export type AtriumErrorCode =
  | 'invalid'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'not_available'
  | 'too_large'
  | 'internal'
  /** The server could not be reached, or answered with something other than Atrium's errors. */
  | 'network';

/** A request the server refused, or one that could not be made. */
export class AtriumApiError extends Error {
  override readonly name = 'AtriumApiError';

  constructor(
    readonly code: AtriumErrorCode,
    message: string,
    /** The HTTP status, or 0 when the server was not reached. */
    readonly status: number,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

export interface TransportOptions {
  /** The server's address, such as `https://atrium.example`. */
  readonly baseUrl: string;
  readonly token: string;
  /** Defaults to the global `fetch`. */
  readonly fetch?: typeof fetch;
  /** Milliseconds before a request is abandoned. Defaults to 30 seconds. */
  readonly timeoutMs?: number;
}

const CODES = new Set<string>([
  'invalid',
  'unauthorized',
  'forbidden',
  'not_found',
  'not_available',
  'too_large',
  'internal',
]);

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
      throw new AtriumApiError('network', 'The Atrium server could not be reached.', 0, {
        cause: error,
      });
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
      throw new AtriumApiError(code as AtriumErrorCode, detail, response.status);
    }
    return payload as T;
  }
}

/** A path segment, encoded. */
export function segment(value: string): string {
  return encodeURIComponent(value);
}
