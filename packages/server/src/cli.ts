import { AtriumError, type AtriumStore, createAtrium } from '@atrium-memory/core';
import type { Config } from './config.js';
import { readSettings } from './settings.js';

export const USAGE = `Usage: atrium [command]

  (no command)                 Start the server.
  reset-password <username>    Print a link that lets that member choose a new password,
                               for when no administrator can sign in to send one.
  help                         Show this.`;

/**
 * Makes a sign-in link for a member from the server's own machine, for the one case the pages
 * cannot cover: the only administrator forgot their password. Whoever can run this can already
 * read the database, so it gives them nothing new.
 */
export async function resetPassword(
  store: AtriumStore,
  config: Pick<Config, 'environment' | 'port'>,
  username: string | undefined,
): Promise<string> {
  if (!username) {
    throw new AtriumError('invalid', 'Name the member, such as: atrium reset-password priya');
  }
  const settings = await readSettings(store, config.environment);
  if (!settings.serverName) {
    throw new AtriumError(
      'invalid',
      'This server is not set up yet. Start it and open the setup link it prints.',
    );
  }
  const atrium = createAtrium({
    store,
    serverName: settings.serverName,
    // Making a link sorts no facts.
    placer: {
      placeMany: async () => {
        throw new Error('No model is used here.');
      },
    },
  });
  const member = await atrium.getMember(atrium.personId(username.trim().toLowerCase()));
  const { token, expiresAt } = await atrium.accounts.createLink(member.id);
  const origin = settings.publicUrl ?? `http://localhost:${config.port}`;
  return [
    `Send this link to ${member.displayName} (${member.id}), or open it yourself:`,
    '',
    `  ${origin}/join/${token}`,
    '',
    `It works once, until ${expiresAt.toISOString().slice(0, 10)}, and replaces any earlier link.`,
    'Their old password stops working once they choose a new one.',
  ].join('\n');
}
