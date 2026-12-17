import { escapeHtml, type Page, renderPage } from '../html.js';

const STYLE = `
  body { display: grid; place-items: center; }
  main { width: 100%; max-width: 440px; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 28px; }
  ul { margin: 0 0 20px; padding-left: 20px; }
  li { margin-bottom: 4px; }
  /* Allow comes first in the form, so Enter allows; it is drawn on the right. */
  .actions { display: flex; flex-direction: row-reverse; gap: 12px; margin-top: 20px; }
  .actions button { flex: 1; }
  .spaced { margin-top: 12px; }
  details { margin-top: 12px; }
  summary { cursor: pointer; color: var(--accent); font-size: 14px; font-weight: 600; margin-bottom: 8px; }
`;

function layout(title: string, body: string, passwordForms = false): Page {
  return renderPage({
    title,
    style: STYLE,
    passwordForms,
    body: `<main>
${body}
</main>`,
  });
}

export function consentPage(input: {
  requestId: string;
  clientName: string;
  serverName: string;
  returnTo: string;
  loopback: boolean;
  error?: string;
  username?: string;
  /** Already signed in through their account: no password is asked. */
  signedInAs?: { id: string; displayName: string };
}): Page {
  const client = escapeHtml(input.clientName);
  const warning = input.loopback
    ? `<p class="warning">You will be sent back to a program on this computer. Allow only if you started this from ${client} yourself.</p>`
    : `<p>After you answer, you will return to <strong>${escapeHtml(input.returnTo)}</strong>.</p>`;
  const error = input.error ? `<p class="error" role="alert">${escapeHtml(input.error)}</p>` : '';
  const who = input.signedInAs
    ? `<p>You are signed in as <strong>${escapeHtml(input.signedInAs.displayName)}</strong> (${escapeHtml(input.signedInAs.id.slice(0, input.signedInAs.id.lastIndexOf('@')))}).</p>`
    : undefined;
  const fields =
    who ??
    `<label for="username">Your username</label>
  <input id="username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" value="${escapeHtml(input.username ?? '')}"${input.username ? '' : ' autofocus'}>
  <label for="password" class="spaced">Your password</label>
  <input id="password" name="password" type="password" autocomplete="current-password" data-hash="current"${input.username ? ' autofocus' : ''}>
  <p class="hint">The ones you use for your Clonaar Memory page. Not needed to cancel.</p>
  <details><summary>Use an access key instead</summary>
  <input id="key" name="key" type="password" autocomplete="off" spellcheck="false" placeholder="cmk_…" aria-label="Access key">
  </details>`;
  return layout(
    `Connect ${input.clientName} to Clonaar Memory`,
    `<h1>Connect ${client} to your server</h1>
<p>${client} is asking to use your account on <strong>${escapeHtml(input.serverName)}</strong>. It will be able to:</p>
<ul>
  <li>Save what you tell it about yourself</li>
  <li>See your own memories</li>
  <li>Ask about the people on your server, and read what they chose to share</li>
</ul>
${warning}
<form method="post" action="/oauth/authorize" data-password data-username="username" data-server="${escapeHtml(input.serverName)}">
  <input type="hidden" name="request" value="${escapeHtml(input.requestId)}">
  ${fields}
  ${error}
  <div class="actions">
    <button type="submit" name="decision" value="allow" class="primary">Allow</button>
    <button type="submit" name="decision" value="deny" data-plain>Cancel</button>
  </div>
</form>
<p class="hint">You can disconnect ${client} at any time.</p>`,
    true,
  );
}

export function errorPage(message: string): Page {
  return layout(
    'Cannot connect',
    `<h1>This assistant cannot connect</h1>
<p>${escapeHtml(message)}</p>
<p>Start again from the assistant, or ask whoever runs this server.</p>`,
  );
}
