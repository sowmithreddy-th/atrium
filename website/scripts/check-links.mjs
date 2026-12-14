// Fails if any page of the built site links to a page or file of the site that does not exist.
// Links to other sites are left alone; the sync script already checks links into the repository.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const base = process.env.CLONAAR_SITE_BASE ?? '/clonaar-memory';

function* pages(dir) {
  for (const entry of readdirSync(dir)) {
    const file = path.join(dir, entry);
    if (statSync(file).isDirectory()) {
      yield* pages(file);
    } else if (entry.endsWith('.html')) {
      yield file;
    }
  }
}

function exists(sitePath) {
  const file = path.join(dist, decodeURIComponent(sitePath));
  return (existsSync(file) && statSync(file).isFile()) || existsSync(path.join(file, 'index.html'));
}

const broken = [];
let checked = 0;
for (const file of pages(dist)) {
  const page = `/${path.relative(dist, path.dirname(file)).split(path.sep).join('/')}/`.replace(
    '//',
    '/',
  );
  const html = readFileSync(file, 'utf8');
  for (const [, raw] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const target = raw.replaceAll('&amp;', '&').split('#')[0].split('?')[0];
    if (target === '' || /^[a-z][a-z0-9+.-]*:/i.test(target)) {
      continue;
    }
    let sitePath;
    if (target.startsWith(`${base}/`) || target === base) {
      sitePath = target.slice(base.length) || '/';
    } else if (target.startsWith('/')) {
      broken.push(`${page}: ${raw} (outside ${base})`);
      continue;
    } else {
      sitePath = path.posix.join(page, target);
    }
    checked += 1;
    if (!exists(sitePath)) {
      broken.push(`${page}: ${raw}`);
    }
  }
}

if (broken.length > 0) {
  console.error(`${broken.length} broken links:\n${[...new Set(broken)].join('\n')}`);
  process.exit(1);
}
console.log(`Checked ${checked} links: none broken.`);
