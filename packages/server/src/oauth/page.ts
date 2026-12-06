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

/** A page with no scripts and no outside resources; `nonce` admits its one style block. */
function layout(title: string, body: string): { html: string; csp: string } {
  const nonce = randomBytes(16).toString('base64');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(title)}</title>
<style nonce="${nonce}">
  :root { color-scheme: light dark; --ink: #1d1d1f; --muted: #5f6368; --line: #d9d9de; --panel: #ffffff; --ground: #f5f5f7; --accent: #1f5f8b; --danger: #b3261e; }
  @media (prefers-color-scheme: dark) { :root { --ink: #f2f2f4; --muted: #a1a1a8; --line: #3a3a3f; --panel: #1c1c1f; --ground: #111113; --accent: #8cc4ea; --danger: #f2b8b5; } }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; background: var(--ground); color: var(--ink); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  main { width: 100%; max-width: 440px; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 28px; }
  h1 { font-size: 20px; line-height: 1.3; margin: 0 0 12px; }
  p { margin: 0 0 12px; color: var(--muted); }
  ul { margin: 0 0 20px; padding-left: 20px; }
  li { margin-bottom: 4px; }
  label { display: block; font-weight: 600; margin-bottom: 6px; }
  input { width: 100%; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: transparent; color: inherit; font: inherit; }
  .hint { font-size: 14px; margin-top: 6px; }
  .error { color: var(--danger); font-weight: 600; }
  .warning { border-left: 3px solid var(--danger); padding-left: 10px; }
  /* Allow comes first in the form, so Enter allows; it is drawn on the right. */
  .actions { display: flex; flex-direction: row-reverse; gap: 12px; margin-top: 20px; }
  button { flex: 1; padding: 10px 16px; border-radius: 8px; border: 1px solid var(--line); background: transparent; color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
  button.primary { background: var(--accent); border-color: var(--accent); color: var(--panel); }
  @media (prefers-reduced-motion: no-preference) { button { transition: opacity .15s; } button:hover { opacity: .85; } }
</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>`;
  const csp = `default-src 'none'; style-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'`;
  return { html, csp };
}

export function consentPage(input: {
  requestId: string;
  clientName: string;
  serverName: string;
  returnTo: string;
  loopback: boolean;
  error?: string;
}): { html: string; csp: string } {
  const client = escapeHtml(input.clientName);
  const warning = input.loopback
    ? `<p class="warning">You will be sent back to a program on this computer. Allow only if you started this from ${client} yourself.</p>`
    : `<p>After you answer, you will return to <strong>${escapeHtml(input.returnTo)}</strong>.</p>`;
  const error = input.error ? `<p class="error" role="alert">${escapeHtml(input.error)}</p>` : '';
  return layout(
    `Connect ${input.clientName} to Atrium`,
    `<h1>Connect ${client} to your Atrium</h1>
<p>${client} is asking to use your account on <strong>${escapeHtml(input.serverName)}</strong>. It will be able to:</p>
<ul>
  <li>Save what you tell it about yourself</li>
  <li>See your own memories</li>
  <li>Ask about people who approved you, and read what they chose to share</li>
</ul>
${warning}
<form method="post" action="/oauth/authorize">
  <input type="hidden" name="request" value="${escapeHtml(input.requestId)}">
  <label for="key">Your access key</label>
  <input id="key" name="key" type="password" autocomplete="off" spellcheck="false" placeholder="atr_…" autofocus>
  <p class="hint">The key that starts with atr_, from whoever runs this server. Not needed to cancel.</p>
  ${error}
  <div class="actions">
    <button type="submit" name="decision" value="allow" class="primary">Allow</button>
    <button type="submit" name="decision" value="deny">Cancel</button>
  </div>
</form>
<p class="hint">You can disconnect ${client} at any time.</p>`,
  );
}

export function errorPage(message: string): { html: string; csp: string } {
  return layout(
    'Cannot connect',
    `<h1>This assistant cannot connect</h1>
<p>${escapeHtml(message)}</p>
<p>Start again from the assistant, or ask whoever runs this server.</p>`,
  );
}
