// Adds today's row to usage.csv: how many Clonaar Memory servers were used, and the public counts GitHub shows.
// Run by .github/workflows/usage.yml once a day, in a checkout of the `usage` branch; usage.csv and
// its README live there, so the daily commits stay off main.
//
//   node record.mjs <folder holding usage.csv>
//
// GitHub keeps only running totals of downloads, never a history, so this file is the history.

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const folder = path.resolve(process.argv[2] ?? '.');
const repository = process.env.GITHUB_REPOSITORY ?? 'sowmithreddy-th/clonaar-memory';
const cloudflareRepository = `${repository}-cloudflare`;
const token = process.env.GH_TOKEN;

const COLUMNS = [
  'date',
  'servers_used',
  'checks_total',
  'cloudflare_updates_total',
  'docker_installs_total',
  'stars',
  'forks',
  'cloudflare_repo_forks',
];

const README = `# Clonaar Memory usage

\`usage.csv\` gets one row a day, written by the Usage workflow on \`main\`
(\`.github/workflows/usage.yml\`). Nothing in it identifies anyone: these are the public counts GitHub
keeps for this repository and its release files.

| Column | What it counts |
| --- | --- |
| date | The day the row was written (UTC). |
| servers_used | Downloads of \`latest.json\` since the row before: each server in use downloads it at most once a day for its check for a new version, so this is how many Clonaar Memory servers were used that day. Administrators can turn the check off, so it is a lower bound. |
| checks_total | All downloads of \`latest.json\`, from every release. |
| cloudflare_updates_total | All downloads of \`clonaar-memory-cloudflare.zip\` (and \`atrium-cloudflare.zip\`, its old name): each Cloudflare copy's weekly update downloads it once. |
| docker_installs_total | All downloads of \`compose.yaml\`: people starting Clonaar Memory with Docker. |
| stars, forks | This repository's stars and forks. |
| cloudflare_repo_forks | Forks of the repository the Deploy to Cloudflare button copies. Cloudflare's copies are new repositories, not forks, so this stays low. |
`;

async function github(route) {
  const response = await fetch(`https://api.github.com${route}`, {
    headers: {
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status} for ${route}`);
  }
  return response.json();
}

/** Every release, every page. */
async function allReleases() {
  const releases = [];
  for (let page = 1; ; page++) {
    const batch = await github(`/repos/${repository}/releases?per_page=100&page=${page}`);
    releases.push(...batch);
    if (batch.length < 100) {
      return releases;
    }
  }
}

const releases = await allReleases();
const downloads = (name) =>
  releases
    .flatMap((release) => release.assets ?? [])
    .filter((asset) => asset.name === name)
    .reduce((sum, asset) => sum + asset.download_count, 0);

const repo = await github(`/repos/${repository}`);
const cloudflareRepo = await github(`/repos/${cloudflareRepository}`);

const file = path.join(folder, 'usage.csv');
const rows = existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n') : [COLUMNS.join(',')];
// The header, with the columns' current names (atriums_used became servers_used).
rows[0] = COLUMNS.join(',');
const date = new Date().toISOString().slice(0, 10);
const checks = downloads('latest.json');
const previous = rows.length > 1 ? rows.at(-1).split(',') : undefined;
const previousChecks = previous ? Number(previous[COLUMNS.indexOf('checks_total')]) : undefined;

if (previous?.[0] === date) {
  console.log(`usage.csv already has a row for ${date}.`);
  process.exit(0);
}

const row = [
  date,
  previousChecks === undefined ? '' : String(Math.max(0, checks - previousChecks)),
  String(checks),
  // The file was atrium-cloudflare.zip while Clonaar Memory was called Atrium; older copies still fetch it.
  String(downloads('clonaar-memory-cloudflare.zip') + downloads('atrium-cloudflare.zip')),
  String(downloads('compose.yaml')),
  String(repo.stargazers_count),
  String(repo.forks_count),
  String(cloudflareRepo.forks_count),
];
rows.push(row.join(','));

for (const [name, text] of [
  ['usage.csv', `${rows.join('\n')}\n`],
  ['README.md', README],
]) {
  const target = path.join(folder, name);
  writeFileSync(`${target}.new`, text);
  renameSync(`${target}.new`, target);
}
console.log(`${COLUMNS.join(', ')}\n${row.join(', ')}`);
