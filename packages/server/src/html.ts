import { randomBytes } from 'node:crypto';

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
  :root { color-scheme: light dark; --ink: #1d1d1f; --muted: #5f6368; --line: #d9d9de; --panel: #ffffff; --ground: #f5f5f7; --accent: #1f5f8b; --danger: #b3261e; }
  @media (prefers-color-scheme: dark) { :root { --ink: #f2f2f4; --muted: #a1a1a8; --line: #3a3a3f; --panel: #1c1c1f; --ground: #111113; --accent: #8cc4ea; --danger: #f2b8b5; } }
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
  button { padding: 10px 16px; border-radius: 8px; border: 1px solid var(--line); background: transparent; color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
  button.primary { background: var(--accent); border-color: var(--accent); color: var(--panel); }
  button.danger { color: var(--danger); }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  @media (prefers-reduced-motion: no-preference) { button { transition: opacity .15s; } button:hover { opacity: .85; } }
`;

export interface Page {
  readonly html: string;
  readonly csp: string;
}

/**
 * A page with no scripts and no outside resources; a fresh nonce admits its one style block.
 * `formsStayHere` limits forms to this server; leave it off where a form's answer is a redirect to
 * another site, as the assistant sign-in's is.
 */
export function renderPage(input: {
  title: string;
  body: string;
  style: string;
  formsStayHere?: boolean;
}): Page {
  const nonce = randomBytes(16).toString('base64');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(input.title)}</title>
<style nonce="${nonce}">${BASE_STYLE}${input.style}</style>
</head>
<body>
${input.body}
</body>
</html>`;
  const csp = [
    "default-src 'none'",
    `style-src 'nonce-${nonce}'`,
    ...(input.formsStayHere ? ["form-action 'self'"] : []),
    "frame-ancestors 'none'",
    "base-uri 'none'",
  ].join('; ');
  return { html, csp };
}
