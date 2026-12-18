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
  'npm_filter_day',
  'npm_client_day',
  'pypi_day',
  'pypi_day_with_os',
  'hf_dataset_downloads_total',
  'hf_dataset_likes',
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
| cloudflare_updates_total | All downloads of \`clonaar-memory-cloudflare.zip\`: each Cloudflare copy's weekly update downloads it once. |
| docker_installs_total | All downloads of \`compose.yaml\`: people starting Clonaar Memory with Docker. |
| stars, forks | This repository's stars and forks. |
| cloudflare_repo_forks | Forks of the repository the Deploy to Cloudflare button copies. Cloudflare's copies are new repositories, not forks, so this stays low. |
| npm_filter_day, npm_client_day | npm downloads of \`@clonaar/filter\` and \`@clonaar/client\` on the day before the row's date. npm counts every download, robots and mirrors included. |
| pypi_day | PyPI downloads of \`clonaar-memory\` the day before, without known mirrors (pypistats.org). |
| pypi_day_with_os | The part of pypi_day that reported an operating system. \`pip\` always reports one, so this is the closer count of people. |
| hf_dataset_downloads_total, hf_dataset_likes | The Memory Sharing Benchmark on Hugging Face: all-time downloads and likes. |

A column left empty means its source did not answer that day. Rows written before a column existed are empty in it.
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

/** A public count, or '' when its source does not answer: one missing count never loses the row. */
async function count(url, pick) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) return '';
    const value = pick(await response.json());
    return Number.isFinite(value) ? String(value) : '';
  } catch {
    return '';
  }
}

const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const onDay = (data) => (data?.data ?? []).filter((entry) => entry.date === yesterday);
const sum = (entries) => entries.reduce((total, entry) => total + entry.downloads, 0);
const npmDay = (name) =>
  count(`https://api.npmjs.org/downloads/point/${yesterday}/${name}`, (data) => data.downloads);
const pypi = 'https://pypistats.org/api/packages/clonaar-memory';
const dataset = 'https://huggingface.co/api/datasets/Sowmith-tsr/memory-sharing-benchmark';
const hub = await fetch(`${dataset}?expand%5B%5D=downloadsAllTime&expand%5B%5D=likes`, {
  signal: AbortSignal.timeout(30_000),
})
  .then((response) => (response.ok ? response.json() : {}))
  .catch(() => ({}));
const counted = (value) => (Number.isFinite(value) ? String(value) : '');
const outside = [
  await npmDay('@clonaar/filter'),
  await npmDay('@clonaar/client'),
  await count(`${pypi}/overall?mirrors=false`, (data) => sum(onDay(data))),
  await count(`${pypi}/system`, (data) =>
    sum(onDay(data).filter((entry) => entry.category !== 'null')),
  ),
  counted(hub.downloadsAllTime),
  counted(hub.likes),
];

const file = path.join(folder, 'usage.csv');
const rows = existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n') : [COLUMNS.join(',')];
// The header, with the columns' current names.
rows[0] = COLUMNS.join(',');
for (let i = 1; i < rows.length; i++) {
  const cells = rows[i].split(',');
  while (cells.length < COLUMNS.length) cells.push('');
  rows[i] = cells.join(',');
}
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
  String(downloads('clonaar-memory-cloudflare.zip')),
  String(downloads('compose.yaml')),
  String(repo.stargazers_count),
  String(repo.forks_count),
  String(cloudflareRepo.forks_count),
  ...outside,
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
