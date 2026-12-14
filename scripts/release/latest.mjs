// What each Clonaar Memory's daily check downloads (packages/server/src/updates.ts): the newest version, its
// release page, and the makers' announcement if there is one. GitHub counts its downloads, which is how
// many Clonaar Memory servers are in use each day.
//
// The announcement is announcement.json at the root of this repository: edit it on main and the
// "Announcement" workflow puts it in the newest release at once. Delete the file to take it down.
// Clonaar Memory servers show it only if every link leads to a site in ANNOUNCEMENT_SITES (updates.ts), so a link
// anywhere else hides the whole announcement; this script refuses one rather than ship it.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// The same hashed hosts as ANNOUNCEMENT_SITES: the makers' own site, Google Play, the App Store.
const SITES = {
  url: [
    '50a456168524f931230ce4de19ed719ecdf3c69c6cf098e8b45a4d5b60b7cd64',
    '6189058f72c462d2e7058ccd98afd82446b264fcc323bd838e1eeaf6e53d9520',
  ],
  android: ['8e08d6d89d17a98111aa2a58b3c467be830d624ed246792d63ba20575a79ea55'],
  ios: ['3bbd7c83445a9c06df0b615ad21407572f4960068bd41cdcc63da3b03961a464'],
};
const NAMES = { url: "the makers' own site", android: 'play.google.com', ios: 'apps.apple.com' };
const siteHash = (host) => createHash('sha256').update(host.toLowerCase()).digest('hex');

/** announcement.json, checked the way every server will check it; undefined when there is none. */
export function readAnnouncementFile() {
  const file = path.join(root, 'announcement.json');
  if (!existsSync(file)) {
    return undefined;
  }
  const value = JSON.parse(readFileSync(file, 'utf8'));
  const problems = [];
  if (typeof value.id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(value.id)) {
    problems.push('id must be 1 to 64 of a-z, 0-9 and -; change it to show a new one to everyone');
  }
  if (typeof value.text !== 'string' || !value.text.trim() || value.text.length > 300) {
    problems.push('text must be 1 to 300 characters');
  }
  for (const [field, sites] of Object.entries(SITES)) {
    if (field !== 'url' && value[field] === undefined) {
      continue;
    }
    let host;
    try {
      const link = new URL(value[field]);
      host = link.protocol === 'https:' ? link.hostname : undefined;
    } catch {
      host = undefined;
    }
    if (!host || !sites.includes(siteHash(host))) {
      problems.push(`${field} must be an https link to ${NAMES[field]}`);
    }
  }
  const unknown = Object.keys(value).filter(
    (key) => !['id', 'text', ...Object.keys(SITES)].includes(key),
  );
  if (unknown.length > 0) {
    problems.push(`unknown fields: ${unknown.join(', ')}`);
  }
  if (problems.length > 0) {
    throw new Error(`announcement.json: ${problems.join('; ')}.`);
  }
  return value;
}

/** Writes dist/latest.json for `version` and returns its path. */
export function writeLatest({ version, url }) {
  const announcement = readAnnouncementFile();
  mkdirSync(path.join(root, 'dist'), { recursive: true });
  const file = path.join(root, 'dist/latest.json');
  writeFileSync(
    file,
    `${JSON.stringify({ version, url, ...(announcement ? { announcement } : {}) })}\n`,
  );
  return file;
}
