// Makes every picture in the README, light and dark, from a real Clonaar Memory:
//
//   docs/images/banner-*.png          the banner
//   docs/images/member-page-*.png     Arun's page (Ravi's dad): the numbers at the top and his memories
//   docs/images/demo-*.gif            Ravi's people share, then two questions answered
//   website/public/og.png             the picture a link to the website shows in chats
//
// Run `pnpm build`, then `node scripts/readme-images/build.mjs`. Needs Chrome or Edge, Python
// with Pillow, and Ollama (see scene.mjs). With verdicts.json and answer.json in place, no model
// is asked anything and the pictures come out the same every time.

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BANNER, bannerHtml, SOCIAL, socialHtml } from './banner.mjs';
import { screenshot } from './browser.mjs';
import { demoFrames, STAGE } from './demo.mjs';
import { buildScene } from './scene.mjs';

const images = fileURLToPath(new URL('../../docs/images/', import.meta.url));
const here = fileURLToPath(new URL('.', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'clonaar-memory-readme-'));
const THEMES = ['light', 'dark'];

/**
 * Shows only some parts of a member page, as the server drew it, at the page's own width. The bar
 * of the page's parts marks `current`: its own script would mark the last part, since the hidden
 * ones all count as scrolled past. "Who asked" is left out: it shows only a count, and its name
 * alone reads as if people could see who asked what.
 */
function only(html, keep, current) {
  const css = `<style>
    body { padding: 32px 24px 40px; }
    main.page > :not(${keep}) { display: none !important; }
    nav.jump { position: static; }
    nav.jump a[aria-current]:not([href="#${current}"]) { color: var(--muted); background: none; box-shadow: none; }
    nav.jump a[href="#${current}"] { color: var(--ink); background: var(--panel); box-shadow: inset 0 -2px 0 var(--accent); }
    nav.jump a[href="#reads"] { display: none; }
  </style>`;
  return html.replace('</head>', `${css}</head>`);
}

/** Renders tall, then trims the empty space below the content. */
function pageShot(html, out, { width, dark }) {
  screenshot(html, out, { width, height: 2400, scale: 2, dark });
  return { file: out, trim: true };
}

try {
  console.log("Building Ravi's people in a real Clonaar Memory (the first run asks the model)…");
  const scene = await buildScene();
  const jobs = [];
  screenshot(socialHtml(), fileURLToPath(new URL('../../website/public/og.png', import.meta.url)), {
    ...SOCIAL,
    scale: 1,
    dark: true,
  });

  for (const theme of THEMES) {
    const dark = theme === 'dark';

    const banner = join(images, `banner-${theme}.png`);
    screenshot(bannerHtml(theme), banner, { ...BANNER, scale: 2, dark });

    jobs.push(
      pageShot(
        only(
          scene.pages.arun,
          'header, .tiles, nav.jump, section[aria-labelledby="memories"]',
          'memories',
        ),
        join(images, `member-page-${theme}.png`),
        { width: 880, dark },
      ),
    );

    const frames = demoFrames(theme, scene);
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
