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

/**
 * What a newly chosen username must also be. The rules are the ones the big apps use for a username
 * people are known by everywhere (lowercase letters, numbers, dots and underscores, up to 30), so a
 * username chosen here can be used unchanged in such an app later. Applied only when one is chosen,
 * never to read an address, so a username made before these rules keeps working.
 */
const CHOSEN_HANDLE = /^[a-z0-9]+(?:[._][a-z0-9]+)*$/;

/** The longest username that can be chosen. */
export const HANDLE_MAX = 30;

/** Names no person may take: roles, and words that would read as the service speaking. */
const RESERVED_HANDLES = new Set([
  'admin',
  'administrator',
  'root',
  'support',
  'help',
  'helpdesk',
  'security',
  'moderator',
  'mod',
  'staff',
  'team',
  'official',
  'system',
  'bot',
  'null',
  'undefined',
  'me',
  'you',
  'settings',
  'account',
  'accounts',
  'login',
  'logout',
  'signin',
  'signup',
  'register',
  'auth',
  'api',
  'assistant',
  'privacy',
  'terms',
  'legal',
  'about',
  'home',
  'search',
  'everyone',
  'all',
  'anonymous',
  'guest',
  'user',
  'users',
  'billing',
]);

/** The sentence every page shows for a username that cannot be used. */
export const HANDLE_RULES =
  'Usernames use lowercase letters, numbers, dots and underscores, up to 30. They start and end with a letter or number, with no two dots or underscores in a row.';

/** Said for a username that is kept for the service. */
export const HANDLE_RESERVED = 'That username is reserved. Choose another.';

/** Undefined when `handle` can be chosen as a new username here; otherwise why not, in words. */
export function handleProblem(handle: string): string | undefined {
  const value = handle.trim().toLowerCase();
  if (value.length > HANDLE_MAX || !CHOSEN_HANDLE.test(value)) return HANDLE_RULES;
  return RESERVED_HANDLES.has(value) || value.startsWith(STAND_IN_PREFIX)
    ? HANDLE_RESERVED
    : undefined;
}

/**
 * An invitation is a place held for someone who has not joined yet: it carries a stand-in username,
 * `invited.` and eight random letters, and a stand-in name, until its person chooses their own
 * (nobody can choose a username starting `invited.`). Nobody else is shown it or can ask about it.
 */
const STAND_IN_PREFIX = 'invited.';

/** The name an invitation carries until its person chooses their own. */
export const STAND_IN_NAME = 'Invited person';

/** A new stand-in username for an invitation. */
export function newStandInHandle(): string {
  const letters = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `${STAND_IN_PREFIX}${[...bytes].map((byte) => letters[byte % letters.length]).join('')}`;
}

/** Whether a username, or a member's address, is an invitation's stand-in: nobody has joined there. */
export function isStandIn(handleOrId: string): boolean {
  return handleOrId.toLowerCase().startsWith(STAND_IN_PREFIX);
}
