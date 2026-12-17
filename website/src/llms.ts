// The site as plain text for AI assistants (https://llmstxt.org): /llms.txt lists every page with its
// description, and /llms-full.txt holds every page's text. Both are made from the same pages as the
// site, in the sidebar's sections (pages alphabetical within each), so they cannot drift from it.
import { getCollection } from 'astro:content';

const SECTIONS = [
  ['start', 'Start here'],
  ['guides', 'Guides'],
  ['reference', 'Reference'],
  ['research', 'Research'],
  ['project', 'Project'],
] as const;

const INTRO = `# Clonaar Memory

> Shared memory for AI assistants across the people you trust. Every fact is placed shared, private
> or never stored as it is saved, by a privacy filter you can also use on its own
> (\`@clonaar/filter\` on npm, \`clonaar-memory\` on PyPI). Apache-2.0.

Source: https://github.com/sowmithreddy-th/clonaar-memory`;

function pageUrl(id: string): string {
  const base = (import.meta.env.BASE_URL as string).replace(/\/?$/, '/');
  return new URL(`${base}${id === 'index' ? '' : `${id}/`}`, import.meta.env.SITE).href;
}

async function sections() {
  const pages = await getCollection('docs');
  return SECTIONS.map(([folder, title]) => ({
    title,
    pages: pages
      .filter((page) => page.id.startsWith(`${folder}/`))
      .sort((a, b) => a.id.localeCompare(b.id)),
  }));
}

/** MDX imports and components mean nothing as text; keep the words. */
function plainBody(body: string): string {
  return body
    .replace(/^import .*$/gm, '')
    .replace(/^\s*<\/?[A-Z][^>]*>\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function llmsIndex(): Promise<string> {
  const parts = [INTRO];
  for (const section of await sections()) {
    parts.push(
      `## ${section.title}\n\n${section.pages
        .map(
          (page) => `- [${page.data.title}](${pageUrl(page.id)}): ${page.data.description ?? ''}`,
        )
        .join('\n')}`,
    );
  }
  parts.push(
    `## Optional\n\n- [Every page in full](${pageUrl('llms-full.txt').replace(/\/$/, '')})`,
  );
  return `${parts.join('\n\n')}\n`;
}

export async function llmsFull(): Promise<string> {
  const parts = [INTRO];
  for (const section of await sections()) {
    for (const page of section.pages) {
      parts.push(
        `# ${page.data.title}\n\nURL: ${pageUrl(page.id)}\n\n${plainBody(page.body ?? '')}`,
      );
    }
  }
  return `${parts.join('\n\n---\n\n')}\n`;
}
