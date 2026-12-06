// Publishes each npm package whose current version is not on the registry yet, so it is safe to run
// again after a failure. With --check it only reports, as `needed=true|false` for GitHub Actions.
// Used by .github/workflows/release.yml.
//
// Publishing uses npm's trusted publishing, with provenance and no token. npm cannot do that for a
// package's very first version; see docs/releasing.md for that one-time step.

import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { publishedPackages } from './packages.mjs';

const checkOnly = process.argv.includes('--check');
const shell = process.platform === 'win32';

function isPublished({ name, version }) {
  try {
    execFileSync('npm', ['view', `${name}@${version}`, 'version'], { stdio: 'pipe', shell });
    return true;
  } catch (error) {
    if (String(error.stderr).includes('E404')) {
      return false;
    }
    throw error;
  }
}

function output(line) {
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${line}\n`);
  }
}

const missing = publishedPackages().filter((pkg) => !isPublished(pkg));
for (const pkg of missing) {
  console.log(`${pkg.name}@${pkg.version} is not published yet.`);
}

if (checkOnly) {
  output(`needed=${missing.length > 0}`);
} else {
  for (const pkg of missing) {
    console.log(`Publishing ${pkg.name}@${pkg.version}.`);
    execFileSync('npm', ['publish', '--provenance', '--access', 'public'], {
      cwd: pkg.dir,
      stdio: 'inherit',
      shell,
    });
  }
}
if (missing.length === 0) {
  console.log('Every npm package is already published.');
}
