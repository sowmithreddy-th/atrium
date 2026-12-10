// The README's banner, in the website's colours, type and drawing.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = new URL('../../', import.meta.url);
const hero = readFileSync(new URL('website/src/assets/hero.svg', root), 'utf8');
const inter = pathToFileURL(
  new URL(
    'website/node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
    root,
  ).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
).href;

export const BANNER = { width: 1280, height: 400 };

const THEMES = {
  light: {
    ground: '#fbf8f5',
    ink: '#1b1b1d',
    muted: '#5c5f66',
    accent: '#b24a2f',
    line: '#eadfd8',
  },
  dark: { ground: '#17181b', ink: '#f4f4f6', muted: '#a6a8b0', accent: '#e0785a', line: '#2c2d31' },
};

const logo = (color) =>
  `<svg viewBox="0 0 32 32" fill="none" width="34" height="34"><path d="M4.34 2.5L27.66 2.5L20.16 10L11.84 10ZM29.5 4.34L29.5 27.66L22 20.16L22 11.84ZM27.66 29.5L4.34 29.5L11.84 22L20.16 22ZM2.5 27.66L2.5 4.34L10 11.84L10 20.16Z" fill="${color}" stroke="${color}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

export function bannerHtml(theme) {
  const t = THEMES[theme];
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Inter; src: url("${inter}") format("woff2"); font-weight: 100 900; }
html, body { margin: 0; width: ${BANNER.width}px; height: ${BANNER.height}px; overflow: hidden; }
body { background: ${t.ground}; color: ${t.ink}; font-family: Inter, system-ui, sans-serif; display: flex; align-items: center; justify-content: space-between; padding: 0 80px; box-sizing: border-box; }
.text { max-width: 860px; }
.brand { display: flex; align-items: center; gap: 12px; font-size: 26px; font-weight: 700; letter-spacing: -.01em; margin-bottom: 30px; }
h1 { margin: 0 0 18px; font-size: 46px; line-height: 1.08; font-weight: 750; letter-spacing: -.025em; }
p { margin: 0 0 26px; font-size: 21px; line-height: 1.45; color: ${t.muted}; max-width: 640px; }
.tags { display: flex; gap: 10px; flex-wrap: wrap; }
.tags span { font-size: 15px; font-weight: 600; color: ${t.accent}; border: 1.5px solid ${t.line}; border-radius: 999px; padding: 6px 14px; }
.art { width: 300px; height: 300px; flex-shrink: 0; }
.art svg { width: 100%; height: 100%; }
</style></head><body>
<div class="text">
  <div class="brand">${logo('#C4553A')}<span>Atrium</span></div>
  <h1>Your AI knows you.<br>Atrium lets it know your people.</h1>
  <p>Your assistant draws on what the people you know chose to share, to plan, decide and get things right for each of them.</p>
  <div class="tags"><span>Open source</span><span>Self-hosted</span><span>Works with ChatGPT, Claude, Gemini and Perplexity</span></div>
</div>
<div class="art">${hero}</div>
</body></html>`;
}

/** The picture a link to the website shows in chats and social posts, as sites expect it: 1200 × 630. */
export const SOCIAL = { width: 1200, height: 630 };

export function socialHtml() {
  const t = THEMES.dark;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Inter; src: url("${inter}") format("woff2"); font-weight: 100 900; }
html, body { margin: 0; width: ${SOCIAL.width}px; height: ${SOCIAL.height}px; overflow: hidden; }
body { background: ${t.ground}; color: ${t.ink}; font-family: Inter, system-ui, sans-serif; position: relative; padding: 72px 80px; box-sizing: border-box; }
.brand { display: flex; align-items: center; gap: 18px; font-size: 40px; font-weight: 700; letter-spacing: -.02em; }
.brand svg { width: 54px; height: 54px; }
h1 { margin: 60px 0 0; font-size: 64px; line-height: 1.08; letter-spacing: -.035em; font-weight: 700; max-width: 720px; }
p { margin: 28px 0 0; font-size: 27px; line-height: 1.4; color: ${t.muted}; max-width: 640px; }
.art { position: absolute; right: 72px; top: 150px; width: 330px; height: 330px; }
.art svg { width: 100%; height: 100%; }
.foot { position: absolute; left: 80px; bottom: 56px; font-size: 22px; color: ${t.accent}; font-weight: 500; }
</style></head><body>
<div class="brand">${logo('#C4553A')}<span>Atrium</span></div>
<h1>Your AI knows you. Atrium lets it know your people.</h1>
<p>Your assistant draws on what your family and friends chose to share.</p>
<div class="art">${hero}</div>
<div class="foot">Open source · self-hosted</div>
</body></html>`;
}
