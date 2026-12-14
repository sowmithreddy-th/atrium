import { randomBytes } from 'node:crypto';
import { PAGE_SCRIPT } from './page-script.js';
import { PASSWORD_SCRIPT } from './password-script.js';

const escapes: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => escapes[character] ?? character);
}

/** Colours, type and controls shared by every page the server draws. */
const BASE_STYLE = `
  /* Terracotta, the colour of Roman roof tiles, for everything to act on; a crimson well apart from it
     for warnings and deleting, so a warning never reads as an ordinary highlight. */
  :root { color-scheme: light dark; --ink: #1d1d1f; --muted: #5f6368; --line: #d9d9de; --panel: #ffffff; --ground: #f5f5f7; --accent: #b24a2f; --danger: #b8123a; --logo: #c4553a; }
  @media (prefers-color-scheme: dark) { :root { --ink: #f2f2f4; --muted: #a1a1a8; --line: #3a3a3f; --panel: #1c1c1f; --ground: #111113; --accent: #e0785a; --danger: #f47b95; } }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; padding: 24px; background: var(--ground); color: var(--ink); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  h1 { font-size: 20px; line-height: 1.3; margin: 0 0 12px; }
  p { margin: 0 0 12px; color: var(--muted); }
  label { display: block; font-weight: 600; margin-bottom: 6px; }
  input, textarea, select { width: 100%; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: transparent; color: inherit; font: inherit; }
  select option { background: var(--panel); color: var(--ink); }
  a { color: var(--accent); }
  textarea { resize: vertical; min-height: 88px; }
  .hint { font-size: 14px; margin-top: 6px; }
  .error { color: var(--danger); font-weight: 600; }
  .warning { border-left: 3px solid var(--danger); padding-left: 10px; }
  button, a.button { display: inline-block; text-decoration: none; padding: 10px 16px; border-radius: 8px; border: 1px solid var(--line); background: transparent; color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
  button.primary, a.button.primary { background: var(--accent); border-color: var(--accent); color: var(--panel); }
  button.danger { color: var(--danger); }
  .brand { display: flex; align-items: center; gap: 8px; max-width: 760px; margin: 0 auto 16px; font-weight: 700; font-size: 15px; letter-spacing: .01em; }
  .brand svg { width: 22px; height: 22px; color: var(--logo); flex-shrink: 0; }
  .brand:has(+ .narrow) { max-width: 480px; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  code { overflow-wrap: anywhere; }
  @media (prefers-reduced-motion: no-preference) { button { transition: opacity .15s; } button:hover { opacity: .85; } }
`;

/**
 * The mark from the website and the social image, drawn in the page so no image is loaded: an clonaar
 * seen from above, its roof sloping in on four sides to the opening in the middle.
 */
const LOGO =
  '<svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M4.34 2.5L27.66 2.5L20.16 10L11.84 10ZM29.5 4.34L29.5 27.66L22 20.16L22 11.84ZM27.66 29.5L4.34 29.5L11.84 22L20.16 22ZM2.5 27.66L2.5 4.34L10 11.84L10 20.16Z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';

/** The same mark for the browser tab, in the page itself, so no icon file is fetched. */
const TAB_ICON = `data:image/svg+xml,${encodeURIComponent(LOGO.replace('aria-hidden="true"', 'xmlns="http://www.w3.org/2000/svg" color="#c4553a"'))}`;

export interface Page {
  readonly html: string;
  readonly csp: string;
}

/**
 * A page with no outside resources; a fresh nonce admits its one style block and its one script:
 * the copy, share and local-time helpers every page has (`page-script.ts`), and on a page with a
 * password form, the part that works it (`password-script.ts`).
 * `formsStayHere` limits forms to this server; leave it off where a form's answer is a redirect to
 * another site, as the assistant sign-in's is.
 */
export function renderPage(input: {
  title: string;
  body: string;
  style: string;
  formsStayHere?: boolean;
  passwordForms?: boolean;
  /**
   * The page's script sends requests back to this server (an import in parts). A page with a part
   * that changes in place (`data-swap`) is given this on its own: without it the browser refuses
   * the script's requests and the part's buttons would never answer.
   */
  sendsRequests?: boolean;
  /** Trusted markup for the head, such as a refresh; never anything a person typed. */
  head?: string;
}): Page {
  const nonce = randomBytes(16).toString('base64');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(input.title)}</title>
${input.head ?? ''}<link rel="icon" href="${TAB_ICON}">
<style nonce="${nonce}">${BASE_STYLE}${input.style}</style>
</head>
<body>
<div class="brand">${LOGO}<span>Clonaar Memory</span></div>
${input.body}
<script nonce="${nonce}">${PAGE_SCRIPT}${input.passwordForms ? PASSWORD_SCRIPT : ''}</script>
</body>
</html>`;
  const csp = [
    "default-src 'none'",
    // Members' photos come from this server (/account/photos/…); nothing is loaded from elsewhere.
    "img-src data: 'self'",
    `style-src 'nonce-${nonce}'`,
    `script-src 'nonce-${nonce}'`,
    ...(input.formsStayHere ? ["form-action 'self'"] : []),
    ...(input.sendsRequests || input.body.includes('data-swap') ? ["connect-src 'self'"] : []),
    "frame-ancestors 'none'",
    "base-uri 'none'",
  ].join('; ');
  return { html, csp };
}
