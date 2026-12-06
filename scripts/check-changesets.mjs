// Reads every changeset with the parser a release uses, so a note it cannot read fails the build
// now rather than the release later. Biome does not format .changeset/*.md: its Markdown formatter
// rewrites the front matter into a heading.
import { createRequire } from 'node:module';

const fromCli = createRequire(
  createRequire(import.meta.url).resolve('@changesets/cli/package.json'),
);
const { default: read } = fromCli('@changesets/read');

const changesets = await read(process.cwd());
for (const changeset of changesets) {
  if (changeset.releases.length === 0 || !changeset.summary.trim()) {
    throw new Error(`.changeset/${changeset.id}.md names no package or has no summary.`);
  }
}
console.log(`Read ${changesets.length} changesets.`);
