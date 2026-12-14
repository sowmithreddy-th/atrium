// Creates a GitHub release, with its tag, for each released part of Clonaar Memory that does not have one for
// its current version yet. The notes come from the package's changelog. Safe to run again.
// Needs the GitHub CLI and GH_TOKEN; used by .github/workflows/release.yml.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeLatest } from './latest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const image = (process.env.CLONAAR_IMAGE ?? 'ghcr.io/sowmithreddy-th/clonaar-memory').toLowerCase();
const target = process.env.GITHUB_SHA ?? 'main';
const repository = process.env.GITHUB_REPOSITORY ?? 'sowmithreddy-th/clonaar-memory';

/** The changelog's section for `version`, without its heading. */
function changes(dir, version) {
  const changelog = read(`${dir}/CHANGELOG.md`);
  const start = changelog.indexOf(`\n## ${version}\n`);
  if (start === -1) {
    throw new Error(`${dir}/CHANGELOG.md has no section for ${version}.`);
  }
  const body = changelog.slice(start + `\n## ${version}\n`.length);
  const end = body.search(/\n## /);
  return (end === -1 ? body : body.slice(0, end)).trim();
}

const version = (dir) => JSON.parse(read(`${dir}/package.json`)).version;
const pythonVersion = read('python/pyproject.toml').match(/^version = "([^"]+)"/m)[1];

const serverTag = `@clonaar/server@${version('packages/server')}`;

// What each Clonaar Memory's daily check downloads, with the makers' announcement if there is one.
writeLatest({
  version: version('packages/server'),
  url: `https://github.com/${repository}/releases/tag/${encodeURIComponent(serverTag)}`,
});

const releases = [
  {
    tag: serverTag,
    latest: true,
    // Attached so the newest of each is always at .../releases/latest/download/<name>: compose.yaml
    // for Docker, the Cloudflare version that its copies' weekly update downloads, and latest.json
    // for every Clonaar Memory's daily check.
    assets: [
      'compose.yaml',
      'dist/clonaar-memory-cloudflare.zip',
      // for copies deployed while Clonaar Memory was called Atrium
      'dist/atrium-cloudflare.zip',
      'dist/latest.json',
    ],
    notes: [
      changes('packages/server', version('packages/server')),
      '### Update',
      'Take a backup, then, in the folder with your `compose.yaml`:',
      '```sh\ndocker compose pull\ndocker compose up --detach\n```',
      '### Install',
      `\`\`\`sh\nmkdir clonaar\ncd clonaar\ncurl -fsSLO https://github.com/${repository}/releases/latest/download/compose.yaml\ndocker compose up --detach\ndocker compose logs clonaar\n\`\`\``,
      'In Windows PowerShell, type `curl.exe` instead of `curl`.',
      `The image on its own: \`docker pull ${image}:${version('packages/server')}\``,
    ],
  },
  {
    tag: `@clonaar/filter@${version('packages/filter')}`,
    notes: [
      changes('packages/filter', version('packages/filter')),
      '### Install',
      `\`\`\`sh\nnpm install @clonaar/filter@${version('packages/filter')}\n\`\`\``,
    ],
  },
  {
    tag: `@clonaar/client@${version('packages/client')}`,
    notes: [
      changes('packages/client', version('packages/client')),
      '### Install',
      `\`\`\`sh\nnpm install @clonaar/client@${version('packages/client')}\n\`\`\``,
    ],
  },
  {
    tag: `clonaar-memory@${pythonVersion}`,
    notes: [
      `The Python client, matching \`@clonaar/client\` ${pythonVersion} method for method.`,
      changes('packages/client', pythonVersion),
      '### Install',
      `\`\`\`sh\npip install clonaar-memory==${pythonVersion}\n\`\`\``,
    ],
  },
];

const gh = (args, options = {}) => execFileSync('gh', args, { encoding: 'utf8', ...options });
const notesDir = mkdtempSync(path.join(tmpdir(), 'clonaar-memory-notes-'));

if (process.argv.includes('--dry-run')) {
  for (const release of releases) {
    console.log(
      `=== ${release.tag}${release.latest ? ' (latest)' : ''}\n\n${release.notes.join('\n\n')}\n`,
    );
  }
  process.exit(0);
}

for (const release of releases) {
  try {
    gh(['release', 'view', release.tag], { stdio: 'pipe' });
    console.log(`${release.tag} already has a release.`);
    continue;
  } catch {
    // No release for this tag yet.
  }
  const notes = path.join(notesDir, 'notes.md');
  writeFileSync(notes, `${release.notes.join('\n\n')}\n`);
  gh(
    [
      'release',
      'create',
      release.tag,
      '--title',
      release.tag,
      '--target',
      target,
      '--notes-file',
      notes,
      `--latest=${release.latest === true}`,
      ...(release.assets ?? []).map((asset) => path.join(root, asset)),
    ],
    { stdio: 'inherit' },
  );
}
