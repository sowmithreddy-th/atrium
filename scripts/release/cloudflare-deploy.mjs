// Builds deploy/cloudflare: Atrium for Cloudflare Workers, ready to deploy with nothing else from
// this repository. It is the folder the "Deploy to Cloudflare" button copies into a person's own
// GitHub account, so it holds a finished bundle and needs only Wrangler to deploy. Run after
// `pnpm build`; `version-packages` runs it, so the folder on main is always the released version.
//
//   node scripts/release/cloudflare-deploy.mjs          rebuild the folder
//   node scripts/release/cloudflare-deploy.mjs --zip    also write dist/atrium-cloudflare.zip,
//                                                        the release asset the updater downloads

import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const source = path.join(root, 'packages/cloudflare');
const target = path.join(root, 'deploy/cloudflare');
const repository = process.env.GITHUB_REPOSITORY ?? 'sowmithreddy-th/atrium';
const read = (file) => readFileSync(file, 'utf8');
const FREE_PLAN_LIMIT = 3 * 1024 * 1024;
const version = JSON.parse(read(path.join(root, 'packages/server/package.json'))).version;
const wranglerVersion = JSON.parse(read(path.join(source, 'package.json'))).devDependencies
  .wrangler;

/** Writes a file whole, through a temporary name, so a failed run never leaves half a file. */
function write(relative, text) {
  const file = path.join(target, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.new`, text);
  renameSync(`${file}.new`, file);
}

// 1. The bundle, exactly as `wrangler deploy` would upload it from the package.
const out = mkdtempSync(path.join(tmpdir(), 'atrium-cloudflare-'));
const wrangler = path.join(source, 'node_modules/wrangler/bin/wrangler.js');
execFileSync(process.execPath, [wrangler, 'deploy', '--dry-run', '--outdir', out], {
  cwd: source,
  stdio: ['ignore', 'ignore', 'inherit'],
});
const bundle = read(path.join(out, 'worker.js')).replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n');
rmSync(out, { recursive: true, force: true });
// Cloudflare's free plan takes a Worker of up to 3 MB once compressed.
const compressed = gzipSync(bundle).length;
if (compressed > FREE_PLAN_LIMIT) {
  throw new Error(
    `The bundle is ${compressed} bytes compressed, over the free plan's ${FREE_PLAN_LIMIT}.`,
  );
}
mkdirSync(target, { recursive: true });
write('atrium.js', bundle);
write('ATRIUM_VERSION', `${version}\n`);

// 2. Wrangler's settings: the package's own, pointed at the finished bundle.
const settings = read(path.join(source, 'wrangler.jsonc'))
  .replace(
    '"main": "src/worker.ts",',
    '"main": "atrium.js",\n  // Already bundled: uploaded as it is, and alone, without the tools installed beside it.\n  "no_bundle": true,\n  "find_additional_modules": false,',
  )
  .replace(
    '// Atrium on Cloudflare Workers.',
    `// Atrium ${version}, built from ${repository}.\n  // Atrium on Cloudflare Workers.`,
  );
if (!settings.includes('"no_bundle": true')) {
  throw new Error(
    'packages/cloudflare/wrangler.jsonc no longer has the main line this script replaces.',
  );
}
write('wrangler.jsonc', settings);

write(
  'package.json',
  `${JSON.stringify(
    {
      name: 'atrium',
      version,
      private: true,
      description:
        'Atrium: shared memory for families and friends, on your own Cloudflare account.',
      license: 'AGPL-3.0-only',
      scripts: { deploy: 'wrangler deploy' },
      devDependencies: { wrangler: wranglerVersion },
      cloudflare: {
        label: 'Atrium',
        products: ['Workers', 'Durable Objects', 'KV'],
        categories: ['storage'],
        bindings: {
          ATRIUM_SETUP_CODE: {
            description:
              "Make up a setup code of at least 12 characters, such as blue-river-lamp-42, and write it down. After deploying, you type it on your Atrium's setup page to show you are the one who deployed it. Before pressing Deploy, switch Preview builds off.",
          },
          KEYS: { description: 'Keeps the key that locks your memories, apart from them.' },
        },
      },
    },
    null,
    2,
  )}\n`,
);
copyFileSync(path.join(source, '.dev.vars.example'), path.join(target, '.dev.vars.example'));
write('.gitignore', 'node_modules/\n.wrangler/\n.dev.vars\n');
write('LICENSE', read(path.join(root, 'LICENSE')));

// 3. The weekly update, which runs in the person's own copy.
write(
  '.github/workflows/update-atrium.yml',
  `name: Update Atrium

# Once a week, and whenever you press "Run workflow": if a newer Atrium has been released, this
# copies it into this repository. Cloudflare sees the change and deploys it, the way it deployed
# this repository the first time. Your memories, settings and Worker name are not touched.
# To stop updates, open Actions, choose this workflow and press "Disable workflow".

on:
  schedule:
    - cron: "23 5 * * 1"
  workflow_dispatch:

permissions:
  contents: write

jobs:
  update:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1

      - name: Copy in the newest Atrium, if there is one
        run: |
          set -euo pipefail
          curl -fsSL -o "$RUNNER_TEMP/atrium.zip" \\
            https://github.com/${repository}/releases/latest/download/atrium-cloudflare.zip
          unzip -q "$RUNNER_TEMP/atrium.zip" -d "$RUNNER_TEMP/atrium"
          new=$(cat "$RUNNER_TEMP/atrium/ATRIUM_VERSION")
          old=$(cat ATRIUM_VERSION)
          if [ "$new" = "$old" ]; then
            echo "Atrium $old is the newest."
            exit 0
          fi
          for file in atrium.js ATRIUM_VERSION README.md; do
            cp "$RUNNER_TEMP/atrium/$file" "$file"
          done
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git commit --all --message "Update Atrium from $old to $new"
          git push
          echo "Updated Atrium from $old to $new. Cloudflare deploys it in a minute or two."
`,
);

// 4. The guide, which is the README of the person's own copy.
write(
  'README.md',
  `# Atrium

Shared memory for your family and friends. Each person tells their own AI assistant (ChatGPT,
Claude) about themselves; Atrium keeps it, and when someone asks their assistant about another
person, it hears only what that person chose to share.

This is Atrium ${version}, running on your own Cloudflare account. Your memories are kept there,
locked with a key Cloudflare keeps for you apart from them. Nobody else hosts anything.

## Finish setting up

1. Open your Atrium's address, which Cloudflare showed when it finished deploying. It looks like
   \`https://atrium.<your-name>.workers.dev\`. You can also find it in the Cloudflare dashboard,
   under **Workers & Pages**.
2. Type the setup code you made up when you deployed.
3. Give your Atrium a name, then choose your name, a username and a password. You become its
   administrator.
4. Choose the AI model that sorts each fact into shared or private, and paste its API key, from
   OpenAI or Anthropic. Saving a fact costs a small fraction of a cent.
5. Invite your family from the administration page. Each person gets a link to choose their own
   password.

## Connect ChatGPT or Claude

On your own page in Atrium, open **Assistants**. It shows the address to give ChatGPT or Claude,
which is your Atrium's address followed by \`/mcp\`, and the steps for each.

## Updates

Once a week this repository checks for a newer Atrium and, if there is one, copies it in.
Cloudflare then deploys it by itself. To update now, open **Actions** in this repository, choose
**Update Atrium**, and press **Run workflow**.

## Your data

Everything lives in your Cloudflare account, in this Worker's Durable Object, which Cloudflare
stores durably. Each person can download everything Atrium keeps about them from their own page,
as a file in the open \`atrium-memories\` format, and take it to another app.

Once a day, on a day it is used, your Atrium downloads one small public file from GitHub to see
whether a newer version is out. It sends nothing about anyone; GitHub's count of those downloads is
how the people who make Atrium know how many Atriums are in use. Turn it off under **Server** on the
administration page.

## The free plan

Atrium is built to fit Cloudflare's free plan: a family uses a tiny part of its daily allowance.
If your Atrium ever stops answering with a "limit" message, it is back the next day, or you can
move to Cloudflare's paid Workers plan, which costs a few dollars a month.

Atrium is open source, under the GNU Affero General Public License 3.0. The source is at
https://github.com/${repository}.
`,
);

// 5. A lockfile, so every deploy installs the same Wrangler.
execFileSync(
  'npm',
  ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'],
  {
    cwd: target,
    stdio: ['ignore', 'ignore', 'inherit'],
    shell: process.platform === 'win32',
  },
);

if (process.argv.includes('--zip')) {
  const zip = path.join(root, 'dist/atrium-cloudflare.zip');
  mkdirSync(path.dirname(zip), { recursive: true });
  rmSync(zip, { force: true });
  execFileSync('zip', ['-qr', zip, '.', '-x', 'node_modules/*'], { cwd: target, stdio: 'inherit' });
}

console.log(`deploy/cloudflare holds Atrium ${version} for Cloudflare Workers.`);
