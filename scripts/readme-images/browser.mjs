// Takes screenshots with a Chromium browser already on the machine (Chrome or Edge), run headless.
// Set CHROME to its path if it is somewhere else.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CANDIDATES = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

const browser = CANDIDATES.find((path) => existsSync(path));

/** Renders an HTML document to a PNG of exactly `width` × `height` CSS pixels at `scale`. */
export function screenshot(html, out, { width, height, scale = 2, dark = false }) {
  if (!browser) {
    throw new Error('No Chrome or Edge found. Set CHROME to its path.');
  }
  const folder = mkdtempSync(join(tmpdir(), 'clonaar-memory-shot-'));
  try {
    const page = join(folder, 'page.html');
    writeFileSync(page, html);
    execFileSync(
      browser,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--no-first-run',
        `--user-data-dir=${join(folder, 'profile')}`,
        `--force-device-scale-factor=${scale}`,
        `--window-size=${width},${height}`,
        ...(dark
          ? ['--force-dark-mode', '--blink-settings=preferredColorScheme=0']
          : ['--blink-settings=preferredColorScheme=1']),
        `--screenshot=${out}`,
        pathToFileURL(page).href,
      ],
      { stdio: 'ignore', timeout: 60_000 },
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
