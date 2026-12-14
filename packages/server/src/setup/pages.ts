import { HANDLE_RULES, PASSWORD_LENGTH } from '@clonaar/core';
import { modelFields } from '../admin/pages.js';
import { escapeHtml, type Page, renderPage } from '../html.js';
import { describeModel, type ModelSettings } from '../settings.js';
import { HANDLE_PATTERN, STYLE } from '../web/ui.js';

export interface SetupView {
  /**
   * The server has people but no model to sort facts (one set only in its environment, then
   * removed): the page asks for the model alone, and nobody's account changes.
   */
  readonly resuming?: boolean | undefined;
  /** The name, if it can no longer be chosen here. */
  readonly fixedServerName?: string | undefined;
  /** The public address, if it is set in the environment. */
  readonly fixedPublicUrl?: string | undefined;
  /** The model, if it is set in the environment. */
  readonly fixedModel?: ModelSettings | undefined;
  /** A model saved earlier, offered again. */
  readonly savedModel?: ModelSettings | undefined;
  /** The address this page was opened at, offered as the public address when it is https. */
  readonly suggestedPublicUrl?: string | undefined;
  /** True when the person chose the setup code when deploying (Cloudflare), not read from a log. */
  readonly codeChosen?: boolean | undefined;
  /** The service that runs this server, when it is hosted: its code came with the sign-up link. */
  readonly hostedBy?: string | undefined;
}

export function setupPage(
  input: SetupView & {
    values?: Record<string, string>;
    error?: string;
    /** A model that did not pass its check, shown beside the model fields. */
    modelProblem?: { text: string; choices?: readonly string[] | undefined };
  },
): Page {
  const values = input.values ?? {};
  const value = (name: string, fallback = '') => escapeHtml(values[name] ?? fallback);

  const name = input.fixedServerName
    ? `<p>The server is called <strong>${escapeHtml(input.fixedServerName)}</strong>.</p>`
    : `<div>
    <label for="serverName">Name of this server</label>
    <input id="serverName" name="serverName" required maxlength="253" value="${value('serverName')}" placeholder="smith-family" autocapitalize="none" spellcheck="false" autocomplete="off">
    <p class="hint">A short name for your group, such as your family name. It becomes part of everyone’s address, like mom@smith-family, and cannot change later.</p>
  </div>`;
  const address = input.fixedPublicUrl
    ? `<p>People reach it at <strong>${escapeHtml(input.fixedPublicUrl)}</strong>.</p>`
    : input.suggestedPublicUrl
      ? // Opened over https, so the address is known: say it, rather than ask for it.
        `<div>
    <p><strong>Web address</strong></p>
    <p>People and their assistants reach this server at <strong>${escapeHtml(input.suggestedPublicUrl)}</strong>.</p>
    <details class="more"><summary>Use a different address</summary>
      <label for="publicUrl" class="visually-hidden">Web address</label>
      <input id="publicUrl" name="publicUrl" value="${value('publicUrl', input.suggestedPublicUrl)}" autocapitalize="none" spellcheck="false" autocomplete="off">
      <p class="hint">Only if people will use another address for it, such as your own domain. You can change it later on the administration page.</p>
    </details>
  </div>`
      : `<div>
    <label for="publicUrl">Web address <span class="meta">Optional</span></label>
    <input id="publicUrl" name="publicUrl" value="${value('publicUrl', input.suggestedPublicUrl)}" placeholder="https://clonaar.example.com" autocapitalize="none" spellcheck="false" autocomplete="off">
    <p class="hint">The https address people use to reach Clonaar Memory. ChatGPT and Claude need it to connect. Leave it empty if Clonaar Memory is used only on this computer or your home network; you can add it later.</p>
  </div>`;
  const model = input.fixedModel
    ? `<p>Facts are sorted by <strong>${escapeHtml(describeModel(input.fixedModel))}</strong>, ${input.hostedBy ? `included with ${escapeHtml(input.hostedBy)}` : 'set in the server’s environment'}.</p>`
    : `<p>Clonaar Memory asks a language model whether each fact is safe to share. With OpenAI or Anthropic, saving a fact costs a small fraction of a cent; a model on your own server costs nothing.</p>
  ${modelFields({ model: input.savedModel, values: input.values, keyOptional: input.savedModel?.apiKey !== undefined, choices: input.modelProblem?.choices, focus: input.modelProblem !== undefined, problem: input.modelProblem && (input.resuming ? input.modelProblem.text : `${input.modelProblem.text} Then enter your password again below: it is never sent back to the page.`) })}`;
  const codeSection = `<section aria-labelledby="code">
  <h2 id="code">Setup code</h2>
  <p>${input.hostedBy ? 'Filled in from your sign-up, so only you can set it up.' : input.codeChosen ? 'The setup code you made up when you deployed Clonaar Memory, so only you can set it up.' : values.code ? 'Filled in from the setup link Clonaar Memory printed when it started, so only you can set it up.' : 'The code Clonaar Memory printed when it started, so only you can set it up. Find it in Clonaar Memory’s log; with Docker, run <code>docker compose logs clonaar</code>.'}</p>
  <label for="setupCode" class="visually-hidden">Setup code</label>
  <input id="setupCode" name="code" required value="${value('code')}" placeholder="${input.codeChosen ? '' : 'ABCD-EFGH-JKLM'}" autocapitalize="none" spellcheck="false" autocomplete="off">
</section>`;

  if (input.resuming) {
    return renderPage({
      title: 'Choose a model for Clonaar Memory',
      style: STYLE,
      formsStayHere: true,
      body: `<main class="page">
<header><div><h1>Choose a model again</h1><p>${input.fixedServerName ? `<strong>${escapeHtml(input.fixedServerName)}</strong> keeps its people and memories, but ` : 'This server keeps its people and memories, but '}has no model to sort new facts, so it is paused. This happens when the model was set in the server’s environment and that setting was removed.</p></div></header>
${input.error ? `<p class="notice alert" role="alert">${escapeHtml(input.error)}</p>` : ''}
<form method="post" action="/setup" data-busy-text="Checking the model… this can take a minute">
${codeSection}
<section aria-labelledby="model-heading">
  <h2 id="model-heading">The model that sorts facts</h2>
  <div class="stack">
  ${model}
  <p class="hint">Or set the model in the server’s environment again and restart it. Nobody’s account changes either way.</p>
  </div>
</section>
<button type="submit" class="primary">Save and start Clonaar Memory</button>
</form>
</main>`,
    });
  }

  return renderPage({
    title: 'Set up Clonaar Memory',
    style: STYLE,
    formsStayHere: true,
    passwordForms: true,
    body: `<main class="page">
<header><div><h1>Set up Clonaar Memory</h1><p>A few questions, once. You become its administrator.</p></div></header>
${input.error ? `<p class="notice alert" role="alert">${escapeHtml(input.error)}</p>` : ''}
<form method="post" action="/setup" data-busy-text="${input.fixedModel ? 'Setting up your server…' : 'Checking the model… this can take a minute'}" data-password data-username="handle" ${input.fixedServerName ? `data-server="${escapeHtml(input.fixedServerName)}"` : 'data-server-field="serverName"'}>
${codeSection}
<section aria-labelledby="server">
  <h2 id="server">This server</h2>
  <div class="stack">
  ${name}
  ${address}
  </div>
</section>
<section aria-labelledby="model-heading">
  <h2 id="model-heading">The model that sorts facts</h2>
  <div class="stack">
  ${model}
  </div>
</section>
<section aria-labelledby="you">
  <h2 id="you">You</h2>
  <div class="stack">
  <div class="grid-2">
    <div>
      <label for="displayName">Your name</label>
      <input id="displayName" name="displayName" required maxlength="100" value="${value('displayName')}" placeholder="Priya" autocomplete="name">
    </div>
    <div>
      <label for="handle">Username</label>
      <input id="handle" name="handle" required maxlength="30" value="${value('handle')}" placeholder="priya" autocomplete="username" autocapitalize="none" spellcheck="false" pattern="${HANDLE_PATTERN}" title="${escapeHtml(HANDLE_RULES)}">
    </div>
  </div>
  <div>
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="new-password" minlength="${PASSWORD_LENGTH.min}" maxlength="${PASSWORD_LENGTH.max}" required data-hash="new">
    <p class="hint">At least ${PASSWORD_LENGTH.min} characters. A few words with spaces between them is easiest to remember, such as “tomatoes grow in june”. No space at the start or end.</p>
  </div>
  <div>
    <label for="confirm">Type it again</label>
    <input id="confirm" name="confirm" type="password" autocomplete="new-password" minlength="${PASSWORD_LENGTH.min}" maxlength="${PASSWORD_LENGTH.max}" required data-hash="new">
  </div>
  </div>
</section>
<button type="submit" class="primary">Finish setup</button>
</form>
</main>`,
  });
}
