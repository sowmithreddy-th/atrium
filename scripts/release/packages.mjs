// The workspace packages that are published to npm: every one not marked private.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function publishedPackages() {
  const dir = path.join(root, 'packages');
  return readdirSync(dir)
    .map((name) => {
      const pkgDir = path.join(dir, name);
      const manifest = JSON.parse(readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
      return {
        name: manifest.name,
        version: manifest.version,
        private: manifest.private,
        dir: pkgDir,
      };
    })
    .filter((pkg) => !pkg.private);
}
