// Makes every picture in the README, light and dark, from a real Atrium:
//
//   docs/images/banner-*.png          the banner
//   docs/images/member-page-*.png     Mom's page: the numbers at the top and her memories
//   docs/images/assistants-saw-*.png  Mom's page: what Ravi's assistant read
//   docs/images/demo-*.gif            the family weekend, start to finish
//
// Run `pnpm build`, then `node scripts/readme-images/build.mjs`. Needs Chrome or Edge, Python
// with Pillow, and Ollama (see scene.mjs). With verdicts.json and answer.json in place, no model
// is asked anything and the pictures come out the same every time.

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BANNER, bannerHtml } from './banner.mjs';
import { screenshot } from './browser.mjs';
import { demoFrames, STAGE } from './demo.mjs';
import { buildScene } from './scene.mjs';

const images = fileURLToPath(new URL('../../docs/images/', import.meta.url));
const here = fileURLToPath(new URL('.', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'atrium-readme-'));
const THEMES = ['light', 'dark'];

/** Shows only some parts of a member page, as the server drew it, at the page's own width. */
function only(html, keep, { bare = false } = {}) {
  const css = `<style>
    ${bare ? 'html, body { padding: 0 !important; background: #fbf8f5 !important; } @media (prefers-color-scheme: dark) { html, body { background: #17181b !important; } } .brand { display: none !important; }' : ''}
    body { padding: 32px 24px 40px; }
    main.page > :not(${keep}) { display: none !important; }
    nav.jump { position: static; }
  </style>`;
  return html.replace('</head>', `${css}</head>`);
}

/** Renders tall, then trims the empty space below the content. */
function pageShot(html, out, { width, dark }) {
  screenshot(html, out, { width, height: 2400, scale: 2, dark });
  return { file: out, trim: true };
}

try {
  console.log('Building the family in a real Atrium (the first run asks the local model)…');
  const scene = await buildScene();
  const jobs = [];

  for (const theme of THEMES) {
    const dark = theme === 'dark';

    const banner = join(images, `banner-${theme}.png`);
    screenshot(bannerHtml(theme), banner, { ...BANNER, scale: 2, dark });

    jobs.push(
      pageShot(
        only(scene.pages.mom, 'header, .tiles, nav.jump, section[aria-labelledby="memories"]'),
        join(images, `member-page-${theme}.png`),
        { width: 880, dark },
      ),
      pageShot(
        only(scene.pages.mom, 'section[aria-labelledby="reads"]'),
        join(images, `assistants-saw-${theme}.png`),
        { width: 760, dark },
      ),
    );

    // The real page inside the demo is shown at the stage's own scale.
    const reads = join(work, `reads-${theme}.png`);
    screenshot(only(scene.pages.mom, 'section[aria-labelledby="reads"]', { bare: true }), reads, {
      width: 888,
      height: 1200,
      scale: 1,
      dark,
    });

    const frames = demoFrames(theme, scene, reads);
    const folder = join(work, `demo-${theme}`);
    mkdirSync(folder);
    console.log(`Drawing ${frames.length} ${theme} frames…`);
    const list = frames.map((frame, index) => {
      const file = join(folder, `${String(index).padStart(3, '0')}.png`);
      screenshot(frame.html, file, { ...STAGE, scale: 1, dark });
      return { file, ms: frame.ms };
    });
    jobs.push({ gif: join(images, `demo-${theme}.gif`), frames: list });
  }

  const manifest = join(work, 'jobs.json');
  writeFileSync(manifest, JSON.stringify(jobs));
  execFileSync('python', [join(here, 'finish.py'), manifest], { stdio: 'inherit' });
  console.log(`Done. Filter verdicts by ${scene.model}.`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
