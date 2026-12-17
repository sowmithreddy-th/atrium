import { ClonaarMemoryError, type ClonaarMemoryErrorCode } from '@clonaar/core';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** Error codes the API returns, beyond those of the service. */
export type ProblemCode =
  ClonaarMemoryErrorCode | 'unauthorized' | 'too_large' | 'internal' | 'not_set_up';

/** Each code's HTTP status, as listed in docs/api.md (a test keeps the two the same). */
export const PROBLEM_STATUS: Record<ProblemCode, ContentfulStatusCode> = {
  invalid: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  not_available: 404,
  too_large: 413,
  rate_limited: 429,
  internal: 500,
  not_set_up: 503,
};

/**
 * A request's form, or `invalid` when its body is not one: a form whose upload broke off, or a
 * body that says it is a form and is not. Reading it directly threw an error the server answered
 * as its own failure (500).
 */
export async function readForm(c: Context): Promise<Record<string, string | File>> {
  try {
    return await c.req.parseBody();
  } catch {
    throw new ClonaarMemoryError('invalid', 'That form could not be read. Please try again.');
  }
}

/** An error response in the RFC 9457 problem details format. */
export function problem(c: Context, code: ProblemCode, detail: string) {
  const status = PROBLEM_STATUS[code];
  return c.json(
    { type: `urn:clonaar:error:${code}`, title: code.replaceAll('_', ' '), status, code, detail },
    status,
    { 'content-type': 'application/problem+json' },
  );
}

/** Turns a thrown error into a response. Unexpected errors are logged and hidden. */
export function problemFromError(c: Context, error: unknown) {
  if (error instanceof ClonaarMemoryError) {
    return problem(c, error.code, error.message);
  }
  console.error(error);
  return problem(c, 'internal', 'Something went wrong on the server.');
}
