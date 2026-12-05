/**
 * A person's address: `handle@server`, for example `ravi@sharma-home.example`.
 *
 * The server part makes an address unique beyond a single installation, so addresses issued today
 * stay valid if servers are ever connected to each other.
 */
export type PersonId = `${string}@${string}`;

const HANDLE = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;
const SERVER =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*(?::\d{1,5})?$/;

export class InvalidPersonIdError extends Error {
  override readonly name = 'InvalidPersonIdError';

  constructor(readonly input: string) {
    super(`Not a valid person address: "${input}". Expected handle@server.`);
  }
}

/** Parses and normalises an address. Handles and servers are case-insensitive. */
export function parsePersonId(input: string): { handle: string; server: string; id: PersonId } {
  const value = input.trim().toLowerCase();
  const at = value.lastIndexOf('@');
  if (at <= 0 || at === value.length - 1) throw new InvalidPersonIdError(input);

  const handle = value.slice(0, at);
  const server = value.slice(at + 1);
  if (!HANDLE.test(handle) || !SERVER.test(server)) throw new InvalidPersonIdError(input);

  return { handle, server, id: `${handle}@${server}` };
}

export function isPersonId(input: string): input is PersonId {
  try {
    parsePersonId(input);
    return true;
  } catch {
    return false;
  }
}
