/**
 * The name a family picks for their Atrium, which becomes its address (`<name>.<domain>`) and the
 * part after the @ in every member's address. Kept to one DNS label people can read and type.
 */

/** Names kept for the service itself, as GitHub and Slack keep `www`, `api`, `support`… */
const RESERVED = new Set([
  'about',
  'abuse',
  'account',
  'accounts',
  'admin',
  'api',
  'app',
  'assets',
  'atrium',
  'billing',
  'blog',
  'cdn',
  'cloud',
  'dev',
  'docs',
  'email',
  'help',
  'hostmaster',
  'legal',
  'login',
  'mail',
  'postmaster',
  'privacy',
  'root',
  'security',
  'signup',
  'staging',
  'static',
  'status',
  'support',
  'terms',
  'test',
  'webmaster',
  'www',
]);

export const SHORTEST_NAME = 3;
export const LONGEST_NAME = 30;

export function checkFamilyName(input: string): { name: string } | { problem: string } {
  // "Smith Family" is read as smith-family, as Slack and Notion read a workspace's name.
  const name = input.trim().toLowerCase().replace(/\s+/g, '-');
  if (!name) {
    return { problem: 'Choose a name for your Atrium.' };
  }
  if (name.length < SHORTEST_NAME || name.length > LONGEST_NAME) {
    return {
      problem: `Use ${SHORTEST_NAME} to ${LONGEST_NAME} letters, numbers and dashes.`,
    };
  }
  // No double dash: names starting "xn--" are how browsers write other alphabets, and could be
  // made to look like another family's name.
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(name) || name.includes('--')) {
    return {
      problem:
        'Use only letters a to z, numbers and single dashes, starting and ending with a letter or number, such as smith-family.',
    };
  }
  if (RESERVED.has(name)) {
    return { problem: `${name} is kept for the service itself. Choose another name.` };
  }
  return { name };
}
