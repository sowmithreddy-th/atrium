// Puts announcement.json into the newest release's latest.json now, without a new release, so every
// Clonaar Memory shows it (or stops showing it) within a day. Needs the GitHub CLI and GH_TOKEN; used by
// .github/workflows/announce.yml. `--dry-run` prints the file instead.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeLatest } from './latest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const repository = process.env.GITHUB_REPOSITORY ?? 'sowmithreddy-th/clonaar-memory';
const version = JSON.parse(
  readFileSync(path.join(root, 'packages/server/package.json'), 'utf8'),
).version;
const tag = `@clonaar/server@${version}`;
const file = writeLatest({
  version,
  url: `https://github.com/${repository}/releases/tag/${encodeURIComponent(tag)}`,
});

if (process.argv.includes('--dry-run')) {
  console.log(readFileSync(file, 'utf8'));
  process.exit(0);
}

const gh = (args) => execFileSync('gh', args, { encoding: 'utf8', stdio: 'pipe' });
try {
  gh(['release', 'view', tag]);
} catch {
  console.log(`${tag} has no release yet: the announcement goes out with it.`);
  process.exit(0);
}
gh(['release', 'upload', tag, file, '--clobber']);
console.log(`Updated latest.json in ${tag}.`);
