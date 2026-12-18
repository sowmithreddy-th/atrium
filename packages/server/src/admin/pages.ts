import { isStandIn, type Member, type MemberAccount } from '@clonaar/core';
import { escapeHtml, type Page, renderPage } from '../html.js';
import {
  describeModel,
  isLocalModel,
  type ModelSettings,
  modelHost,
  type ServerSettings,
} from '../settings.js';
import type { UpdateStatus } from '../updates.js';
import {
  action,
  avatar,
  banner,
  confirmed,
  copyBox,
  day,
  formToken,
  STYLE,
  shortList,
} from '../web/ui.js';

/** Said when the model answered its check slowly, as one without a graphics card does. */
const SLOW =
  'It answered slowly, as a model without a graphics card does, so Clonaar Memory may stop waiting before a few facts saved together are sorted, and keep those private. To give it longer, set CLONAAR_MODEL_TIMEOUT=900 in the server’s environment.';

/** Messages shown after an action. Only these fixed sentences are ever shown. */
export const NOTICES = {
  welcome: 'Clonaar Memory is ready. Invite the people who will use it.',
  'made-admin': 'Done. They can now open this page.',
  'admin-removed': 'Done. They are no longer an administrator.',
  'member-removed': 'Removed, with everything that was theirs.',
  'invitation-cancelled': 'The invitation is cancelled; its link no longer works.',
  'photo-removed': 'Their photo is removed. They can choose another.',
  'signed-out': 'Signed out everywhere. Their keys and connected assistants no longer work.',
  'address-saved': 'Saved. Links and assistant sign-in now use this address.',
  'address-removed': 'Removed. Assistants such as ChatGPT can no longer sign in.',
  'model-saved': 'Saved. New facts are sorted with this model from now on.',
  'model-saved-slow': `Saved. New facts are sorted with this model from now on. ${SLOW}`,
  'welcome-slow-model': `Clonaar Memory is ready. Invite the people who will use it. ${SLOW}`,
  'no-key': 'This server keeps its database only in memory, so there is no key to save.',
  'key-saved': 'Thank you. Keep that copy apart from your backups: together they open everything.',
  'updates-on': 'Done. Clonaar Memory checks once a day for a new version.',
  'updates-off': 'Done. Clonaar Memory no longer checks for new versions.',
} as const;

export type Notice = keyof typeof NOTICES;

export const PROBLEMS = {
  invalid: 'That did not work: check what you typed and try again.',
  not_found: 'That person is no longer a member.',
  forbidden: 'Someone must stay an administrator.',
  expired: 'This page was open too long, or came from somewhere else. Please try again.',
  internal: 'Something went wrong on the server. Please try again.',
} as const;

export type Problem = keyof typeof PROBLEMS;

/** How the database is locked, as this page shows it. */
export interface KeyStatus {
  readonly source: 'environment' | 'file' | 'cloudflare' | 'hosted';
  readonly path?: string | undefined;
  /** When an administrator last saved a copy. */
  readonly savedAt?: Date | undefined;
}

/** Until someone has a copy of the key, a reminder at the top of the page. */
export function keyReminder(key: KeyStatus | undefined): string {
  if (key?.source !== 'file' || key.savedAt) {
    return '';
  }
  return '<p class="notice alert" role="alert">Save a copy of the encryption key. Without it, nobody can open a backup of this server’s memories. <a href="#key">Save it below</a>.</p>';
}

function keySection(form: string, key: KeyStatus | undefined): string {
  if (!key) {
    return '';
  }
  const download = `${action(form, '/admin/key', 'Show the key to save it')}
  <p class="hint">${key.savedAt ? `A copy was last saved on ${day(key.savedAt)}.` : 'Nobody has saved a copy yet.'}</p>`;
  if (key.source === 'hosted') {
    return `<section aria-labelledby="key">
  <h2 id="key">Encryption key</h2>
  <p>Every memory is locked in the database with a key kept in a separate store, apart from the database. Both are kept by the service that runs this server for you.</p>
  <p>To take your family’s memories elsewhere, each person downloads theirs from their own page; you do not need the key for that.</p>
  ${download}
</section>`;
  }
  if (key.source === 'cloudflare') {
    return `<section aria-labelledby="key">
  <h2 id="key">Encryption key</h2>
  <p>Every memory, and the model’s API key, is locked in the database with a key Cloudflare keeps for you in a separate store (Workers KV), apart from the database. Cloudflare keeps both, and the database’s own backups, in your Cloudflare account.</p>
  <p>To move your family’s memories elsewhere, use each person’s download on their own page; you do not need the key for that.</p>
  ${download}
</section>`;
  }
  const where =
    key.source === 'environment'
      ? 'the key in <code>CLONAAR_ENCRYPTION_KEY</code>, in the server’s environment'
      : `a key kept in <code>${escapeHtml(key.path ?? '')}</code> on this server`;
  const copy =
    key.source === 'environment'
      ? '<p>You set that value yourself, so keep your copy of it safe.</p>'
      : download;
  return `<section aria-labelledby="key">
  <h2 id="key">Encryption key</h2>
  <p>Every memory, and the model’s API key, is locked in the database with ${where}. A copy of the database without the key shows only scrambled text.</p>
  <p><strong>Keep a copy of the key somewhere other than this server</strong>, such as a password manager. To restore a backup you need both the backup and the key. If the key is lost, nobody can open the memories again, not even you.</p>
  ${copy}
</section>`;
}

/** True for a link that opens only on the computer Clonaar Memory runs on. */
export function onlyThisComputer(url: string): boolean {
  const host = new URL(url).hostname;
  return (
    host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost')
  );
}

function handleOf(member: Member): string {
  return member.id.slice(0, member.id.lastIndexOf('@'));
}

function statusOf(account: MemberAccount): string {
  if (account.hasPassword) {
    return 'Has joined';
  }
  if (account.linkExpiresAt) {
    return `Invited; the link works until ${day(account.linkExpiresAt)}`;
  }
  return 'Their invitation link has run out. Make a new one to send them.';
}

function peopleList(
  form: string,
  me: Member,
  accounts: readonly MemberAccount[],
  photos?: ReadonlyMap<string, string>,
): string {
  const items = accounts.map((account) => {
    const { member } = account;
    const base = `/admin/members/${encodeURIComponent(handleOf(member))}`;
    if (isStandIn(member.id)) {
      // An invitation nobody has opened yet: a link, not a person.
      const status = account.linkExpiresAt
        ? `Made ${day(member.createdAt)}; the link works until ${day(account.linkExpiresAt)}`
        : `Made ${day(member.createdAt)}; the link has run out`;
      const cancel = confirmed(form, `${base}/remove`, 'Cancel', 'Cancel this invitation', {
        question: 'Cancel this invitation? Its link stops working.',
      });
      return `<li><span class="who"><span class="item-text">Invite link, not used yet<span class="meta">${status}</span></span></span><span class="row-actions">${action(form, `${base}/link`, 'New link')}${cancel}</span></li>`;
    }
    const self = member.id === me.id;
    const badges = [
      member.admin ? '<span class="badge">Administrator</span>' : '',
      self ? '<span class="badge">You</span>' : '',
    ].join('');
    const link = action(
      form,
      `${base}/link`,
      account.hasPassword ? 'Password reset link' : 'Invitation link',
    );
    const address = escapeHtml(member.id);
    const role = member.admin
      ? action(form, `${base}/admin`, 'Remove administrator', { fields: { admin: 'false' } })
      : action(form, `${base}/admin`, 'Make administrator', { fields: { admin: 'true' } });
    // Someone who has not joined has no sign-in, key or assistant to end.
    const signOut = !account.hasPassword
      ? ''
      : confirmed(form, `${base}/sign-out`, 'Sign out everywhere', 'Sign them out now', {
          question: `Sign ${member.displayName} out everywhere? Their assistants will need to connect again.`,
        });
    const more = self
      ? ''
      : `<details class="person-more"><summary class="plain" aria-label="More for ${escapeHtml(member.displayName)}" title="More">⋯</summary><div class="menu">${role}${signOut}${photos?.has(member.id) ? confirmed(form, `${base}/photo/remove`, 'Remove photo', 'Remove their photo', { question: `Remove ${member.displayName}’s photo? They can choose another.` }) : ''}${confirmed(form, `${base}/remove`, 'Remove', `Remove ${member.displayName} and all their memories`, { question: `Remove ${member.displayName} and all their memories? This cannot be undone.` })}</div></details>`;
    return `<li><span class="who">${avatar(member.id, member.displayName, photos)}<span class="item-text">${escapeHtml(member.displayName)}${badges}${address ? `<span class="meta">${address}</span>` : ''}<span class="meta">${statusOf(account)}</span></span></span><span class="row-actions">${link}${more}</span></li>`;
  });
  return shortList(items, PEOPLE_SHOWN);
}

/** How many people the list shows before "Show more". */
const PEOPLE_SHOWN = 20;

function providerChoice(
  model: ModelSettings | undefined,
): 'openai' | 'anthropic' | 'other' | 'own' {
  if (!model) {
    return 'openai';
  }
  if (model.baseURL) {
    return isLocalModel(model.baseURL) ? 'own' : 'other';
  }
  return model.provider;
}

/** OpenAI-compatible addresses of other providers, offered as you type the address. */
const OTHER_PROVIDERS: readonly (readonly [name: string, address: string])[] = [
  ['Google Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai/'],
  ['Groq', 'https://api.groq.com/openai/v1'],
  ['OpenRouter', 'https://openrouter.ai/api/v1'],
  ['Mistral', 'https://api.mistral.ai/v1'],
  ['DeepSeek', 'https://api.deepseek.com/v1'],
  ['Together AI', 'https://api.together.xyz/v1'],
];

/** A model that did not pass its check: what was typed (never the key), why, and what to pick. */
export interface ModelTry {
  values: Record<string, string>;
  problem: string;
  choices?: readonly string[] | undefined;
}

/** The local model that shared nothing it should not have in Clonaar Memory's placement benchmark. */
const TESTED_LOCAL_MODEL = 'qwen3:4b-instruct-2507-q4_K_M';

/** Where to read about choosing a model. */
const CHOOSE_A_MODEL = 'https://sowmithreddy-th.github.io/clonaar-memory/guides/choose-a-model/';

/**
 * The model fields, shared by the setup page and the administration page. The four choices are
 * cards that say what each means for the facts: who sees them, what they cost, how fast they are.
 * The page's style shows each choice's own fields and hints, with no script.
 */
export function modelFields(input: {
  model?: ModelSettings | undefined;
  values?: Record<string, string> | undefined;
  keyOptional?: boolean;
  /** The models a server of your own has, when it was left without one named. */
  choices?: readonly string[] | undefined;
  /** Puts the cursor in the model field, so a page shown again opens where the problem is. */
  focus?: boolean;
  /** Why the model last entered did not pass its check, shown just above the model's name. */
  problem?: string | undefined;
}): string {
  const focus = input.focus ? ' autofocus' : '';
  const values = input.values ?? {};
  const chosen = values.provider ?? providerChoice(input.model);
  const model = values.model ?? input.model?.id ?? '';
  const baseUrl = values.baseUrl ?? input.model?.baseURL ?? '';
  const card = (value: string, title: string, detail: string) =>
    `<label class="choice"><input type="radio" name="provider" value="${value}"${chosen === value ? ' checked' : ''} required><span><strong>${title}</strong><span class="meta">${detail}</span></span></label>`;
  return `<div class="model-fields stack">
  <fieldset class="choices">
    <legend>Who runs the model</legend>
    ${card('openai', 'OpenAI', 'Recommended: Clonaar Memory is tested with its gpt-5.4-mini. Each fact you save is sent to OpenAI to be sorted, for a small fraction of a cent.')}
    ${card('anthropic', 'Anthropic', 'Each fact you save is sent to Anthropic to be sorted, for a small fraction of a cent.')}
    ${card('other', 'Another provider', 'Google Gemini, Groq, OpenRouter, Mistral, DeepSeek or any service with an OpenAI-compatible API. Each fact you save is sent to it to be sorted. Clonaar Memory is tested with OpenAI, Anthropic and Ollama, not with these.')}
    ${card('own', 'Your own computer, such as with Ollama', 'Nothing leaves your server and it costs nothing. Without a graphics card it is slow.')}
  </fieldset>
  <div class="only-own">
    <label for="baseUrl">The model’s address</label>
    <input id="baseUrl" name="baseUrl" value="${escapeHtml(baseUrl)}" list="provider-addresses" spellcheck="false" autocomplete="off" autocapitalize="none">
    <datalist id="provider-addresses">${OTHER_PROVIDERS.map(([name, address]) => `<option value="${address}">${name}</option>`).join('')}<option value="http://localhost:11434/v1">Ollama</option></datalist>
    <p class="hint for-own">Ollama’s is http://localhost:11434/v1 on the same computer. In Docker, use http://host.docker.internal:11434/v1.</p>
    <p class="hint for-other">The provider’s OpenAI-compatible address. ${OTHER_PROVIDERS.map(([name, address]) => `${name}: <code>${address}</code>`).join(' · ')}</p>
  </div>
  ${input.problem ? `<p class="notice alert in-section" role="alert">${escapeHtml(input.problem)}</p>` : ''}
  <div class="grid-2">
    <div>
      <label for="model">Model</label>
      ${
        input.choices?.length
          ? `<select id="model" name="model" required${focus}>${input.choices
              .map((name) => {
                const tested = name === TESTED_LOCAL_MODEL ? ' — tested' : '';
                const picked =
                  name === (input.choices?.includes(model) ? model : TESTED_LOCAL_MODEL)
                    ? ' selected'
                    : '';
                return `<option value="${escapeHtml(name)}"${picked}>${escapeHtml(name)}${tested}</option>`;
              })
              .join('')}</select>`
          : `<input id="model" name="model" value="${escapeHtml(model)}" spellcheck="false" autocomplete="off" autocapitalize="none" maxlength="200"${focus}>`
      }
      <p class="hint for-openai">Left empty, Clonaar Memory uses gpt-5.4-mini.</p>
      <p class="hint for-anthropic">The name of an Anthropic model, such as claude-haiku-5-5.</p>
      <p class="hint for-other">The model’s name, as the provider writes it in its documentation.</p>
      ${input.choices?.length ? '' : `<p class="hint for-own">Left empty, Clonaar Memory uses the model your server has, or lists them for you to choose. In Clonaar Memory’s tests, ${TESTED_LOCAL_MODEL} shared nothing it should not have.</p>`}
    </div>
    <div>
      <label for="apiKey">API key</label>
      <input id="apiKey" name="apiKey" type="password" autocomplete="off" spellcheck="false"${
        input.keyOptional && input.model?.apiKey
          ? ` placeholder="Leave empty to keep the saved ${input.model.baseURL ? 'one' : input.model.provider === 'openai' ? 'OpenAI key' : 'Anthropic key'}"`
          : ''
      }>
      <p class="hint for-openai">From platform.openai.com, under API keys. Stored in Clonaar Memory’s database and used only to sort facts.</p>
      <p class="hint for-anthropic">From console.anthropic.com, under API keys. Stored in Clonaar Memory’s database and used only to sort facts.</p>
      <p class="hint for-other">From the provider’s website. Stored in Clonaar Memory’s database and used only to sort facts.</p>
      <p class="hint for-own">Only if your model server asks for one. Ollama does not.</p>
    </div>
  </div>
  <p class="hint"><a href="${CHOOSE_A_MODEL}" rel="noreferrer" target="_blank">How to choose a model</a>, with what each one got right in Clonaar Memory’s tests.</p>
  </div>`;
}

/** How this server gets a new version: Cloudflare copies update themselves; Docker is pulled. */
function howToUpdate(cloudflare: boolean): string {
  return cloudflare
    ? 'Your copy on GitHub brings it in within a week, and Cloudflare deploys it. To update now, open <strong>Actions</strong> in that repository, choose <strong>Update Clonaar Memory</strong> and press <strong>Run workflow</strong>.'
    : 'In the folder with your <code>compose.yaml</code>, run <code>docker compose pull</code> and then <code>docker compose up --detach</code>.';
}

/** A line at the top of the page while a newer version is out. */
function newerNotice(updates: UpdateStatus | undefined): string {
  if (!updates?.newer) {
    return '';
  }
  return `<p class="notice">Clonaar Memory ${escapeHtml(updates.newer.version)} is out. <a href="#updates">How to update</a></p>`;
}

function updatesSection(
  form: string,
  updates: UpdateStatus | undefined,
  cloudflare: boolean,
): string {
  if (!updates) {
    return '';
  }
  const what =
    'Once a day, on a day Clonaar Memory is used, it downloads one small file from GitHub to see whether a newer Clonaar Memory is out. It sends nothing about you or the people here: no names, no memories, no numbers. As with any download, GitHub sees the internet address it comes from. GitHub counts how often the file is downloaded, which tells the people who make Clonaar Memory how many Clonaar Memory servers are in use, and nothing else. The same file can carry one announcement from them; each person here sees it on their own page until they close it. Its links can only lead to a few sites fixed in Clonaar Memory’s code. Turning this off stops both.';
  const label = (on: boolean, note: string, attributes = '') =>
    `<label class="switch"><input type="checkbox" role="switch" name="on" value="true"${on ? ' checked' : ''}${attributes}><span><strong>Tell me when a new version is out</strong><span class="meta">${note}</span></span></label>`;
  const newer = updates.newer
    ? `<p><strong>Clonaar Memory ${escapeHtml(updates.newer.version)} is out.</strong> <a href="${escapeHtml(updates.newer.url)}" rel="noreferrer">What changed</a>. ${howToUpdate(cloudflare)}</p>`
    : '';
  // One switch that saves as it is flipped; without the page's script, its Save button does.
  const control = updates.fixed
    ? `<div class="switch-row">${label(false, 'Turned off by <code>CLONAAR_UPDATE_CHECK</code> in the server’s environment; change it there.', ' disabled')}</div>`
    : `<form method="post" action="/admin/settings/updates#updates" class="switch-row" data-switch>
    ${formToken(form)}
    ${label(updates.on, 'Clonaar Memory checks GitHub once a day. Nothing about you or your people is sent. Turning it off also stops announcements from the makers of Clonaar Memory.')}
    <button type="submit" data-switch-save>Save</button>
  </form>`;
  const announcement = updates.announcement
    ? `<p><strong>Shown to everyone here until they close it:</strong> ${escapeHtml(updates.announcement.text)} <a href="${escapeHtml(updates.announcement.url)}" target="_blank" rel="noopener noreferrer">Learn more</a></p>`
    : '';
  return `<h3 id="updates">New versions</h3>
  ${newer}
  ${announcement}
  ${control}
  <details class="more"><summary>What the check sends</summary><p class="hint">${what}</p></details>`;
}

function serverSection(
  form: string,
  settings: ServerSettings,
  origin: string,
  updates: UpdateStatus | undefined,
  cloudflare: boolean,
  modelTry?: ModelTry,
  typedAddress?: string,
): string {
  const address = settings.fixed.publicUrl
    ? `<p>${escapeHtml(settings.publicUrl ?? '')}. Set by <code>CLONAAR_PUBLIC_URL</code> in the server’s environment; change it there.</p>`
    : `<form method="post" action="/admin/settings/address#server" class="stack">
    ${formToken(form)}
    <div>
      <label for="publicUrl" class="visually-hidden">Web address</label>
      <input id="publicUrl" name="publicUrl" value="${escapeHtml(typedAddress ?? settings.publicUrl ?? '')}"${typedAddress === undefined ? '' : ' autofocus'} placeholder="${escapeHtml(origin.startsWith('https:') ? origin : 'https://clonaar.example.com')}" spellcheck="false" autocomplete="off">
      <p class="hint">The https address people use to reach this server. ChatGPT, Claude and other hosted assistants can sign in only once it is set. Leave it empty if Clonaar Memory is used only on this computer or network.</p>
    </div>
    <div><button type="submit">Save address</button></div>
  </form>`;
  const model = settings.model
    ? `<p>Facts are sorted by <strong>${escapeHtml(describeModel(settings.model))}</strong>. ${
        settings.model.baseURL
          ? isLocalModel(settings.model.baseURL)
            ? 'Nothing leaves your server to be sorted.'
            : `Each fact saved is sent to ${escapeHtml(modelHost(settings.model.baseURL))} to be sorted.`
          : `Each fact saved is sent to ${settings.model.provider === 'openai' ? 'OpenAI' : 'Anthropic'} to be sorted.`
      }</p>`
    : '';
  const modelForm = settings.fixed.model
    ? '<p>Set by <code>CLONAAR_MODEL_PROVIDER</code> and <code>CLONAAR_MODEL</code> in the server’s environment; change it there.</p>'
    : `<details class="more"${modelTry ? ' open' : ''}><summary>Change the model</summary>
  <form method="post" action="/admin/settings/model#sorting" class="stack" data-busy-text="Checking the model… this can take a minute">
    ${formToken(form)}
    ${modelFields({ model: settings.model, values: modelTry?.values, keyOptional: true, choices: modelTry?.choices, focus: modelTry !== undefined, problem: modelTry?.problem })}
    <p class="hint">Clonaar Memory checks the model answers before saving it. The check is one tiny request.</p>
    <div><button type="submit">Check and save</button></div>
  </form>
  </details>`;
  return `<section aria-labelledby="server">
  <h2 id="server">Server</h2>
  <h3>Name</h3>
  <p><strong>${escapeHtml(settings.serverName ?? '')}</strong>. It is part of every member’s address, so it cannot change.</p>
  <h3>Web address</h3>
  ${address}
  <h3 id="sorting">The model that sorts facts</h3>
  ${model}
  ${modelForm}
  ${updatesSection(form, updates, cloudflare)}
</section>`;
}

export function adminPage(input: {
  form: string;
  me: Member;
  accounts: readonly MemberAccount[];
  settings: ServerSettings;
  encryption?: KeyStatus | undefined;
  updates?: UpdateStatus | undefined;
  origin: string;
  /** The version of each member's photo, for those who have one. */
  photos?: ReadonlyMap<string, string> | undefined;
  /** A model that did not pass its check: what was typed (never the key), and why. */
  modelTry?: ModelTry | undefined;
  /** What was typed into a form that was refused, shown again with its message. */
  typed?: { publicUrl?: string } | undefined;
  notice?: Notice;
  problem?: Problem;
  message?: string;
}): Page {
  const { form, settings, typed } = input;
  const message = input.message
    ? { text: input.message, alert: true }
    : input.problem
      ? { text: PROBLEMS[input.problem], alert: true }
      : input.notice
        ? { text: NOTICES[input.notice] }
        : undefined;
  return renderPage({
    title: 'Clonaar Memory administration',
    style: STYLE,
    formsStayHere: true,
    body: `<main class="page">
<header>
  <div><h1>Administration</h1><p>${escapeHtml(settings.serverName ?? '')}</p></div>
  <nav><a href="/account">Your page</a>${action(form, '/account/sign-out', 'Sign out')}</nav>
</header>
${banner(message)}
${keyReminder(input.encryption)}
${newerNotice(input.updates)}
<section aria-labelledby="invite">
  <h2 id="invite">Invite someone</h2>
  <p>Make a link and send it to the person you are inviting, in a private message. They choose their own name, username and password when they open it; you never see the password. Nothing here lets you read their memories.</p>
  ${settings.publicUrl ? '' : '<p class="notice alert">Clonaar Memory has no web address yet, so links open only on this computer, and ChatGPT and Claude cannot connect. Set the web address under <a href="#server">Server</a> before inviting people.</p>'}
  <form method="post" action="/admin/invite#invite" class="stack">
    ${formToken(form)}
    <div><button type="submit" class="primary">Create invite link</button></div>
  </form>
</section>
<section aria-labelledby="people">
  <h2 id="people">People (${input.accounts.length})</h2>
  <p>Someone who forgot their password gets a reset link here. A new link replaces the old one. A reset link does not open their private memories: only their own recovery key does, so nobody else can read them with it.</p>
  ${peopleList(form, input.me, input.accounts, input.photos)}
</section>
${serverSection(form, settings, input.origin, input.updates, input.encryption?.source === 'cloudflare', input.modelTry, typed?.publicUrl)}
${keySection(form, input.encryption)}
</main>`,
  });
}

export function linkPage(input: {
  member: Member;
  url: string;
  expiresAt: Date;
  invitation: boolean;
}): Page {
  if (input.invitation && isStandIn(input.member.id)) {
    return invitationLinkPage(input);
  }
  const name = escapeHtml(input.member.displayName);
  return renderPage({
    title: `A link for ${input.member.displayName}`,
    style: STYLE,
    formsStayHere: true,
    body: `<main class="page narrow"><section>
<h1>Send this link to ${name}</h1>
<p>${
      input.invitation
        ? `${name} opens it, checks their name and username, chooses a password, and lands on their own page.`
        : `${name} opens it and chooses a new password. Their old one stops working, and they are signed out of other browsers.`
    }</p>
${copyBox('link', 'Link', input.url, {
  share: input.invitation
    ? 'Here is your link to join our server. Open it to choose your password:'
    : 'Here is your link to choose a new Clonaar Memory password:',
})}
${onlyThisComputer(input.url) ? '<p class="notice alert">This link opens only on this computer, because Clonaar Memory has no web address yet. To send it to someone on another phone or computer, set Clonaar Memory’s web address under <a href="/admin#server">Server</a> first, then make a new link.</p>' : ''}
<p class="hint">It works once, until ${day(input.expiresAt)}. Whoever opens it can set ${name}’s password, so send it only to them, in a private message.</p>
<p>${
      input.invitation
        ? `Their username is <strong>${escapeHtml(handleOf(input.member))}</strong> for now. They can change it, and their name, when they open the link.`
        : `Their username is <strong>${escapeHtml(handleOf(input.member))}</strong>.`
    }</p>
<p><a href="/admin#people">Back to administration</a></p>
</section></main>`,
  });
}

/**
 * The encryption key, shown so the administrator can save a copy: as text for a password manager, or
 * as a file that explains itself and that the server reads back as its key file.
 */
export function keyPage(form: string, key: string, source: KeyStatus['source']): Page {
  return renderPage({
    title: 'The encryption key',
    style: STYLE,
    formsStayHere: true,
    body: `<main class="page narrow"><section>
<h1>Save a copy of the encryption key</h1>
<p class="warning">Keep it somewhere other than this server, such as a password manager. Anyone who has it and a copy of the database can read every memory, so keep it to yourself.</p>
${copyBox('key', 'Encryption key', key)}
<form method="post" action="/admin/key/file" class="spaced">${formToken(form)}<button type="submit">Download it as a file</button></form>
<p class="hint">To restore a backup, you need the backup and this key. ${escapeHtml(RESTORE[source])}</p>
<form method="post" action="/admin/key/saved" class="spaced">${formToken(form)}<button type="submit" class="primary">I have saved it</button></form>
</section></main>`,
  });
}

/** How the key goes back, for each place a server keeps it. */
const RESTORE: Readonly<Record<KeyStatus['source'], string>> = {
  file: 'Put the file back as the server’s key file (clonaar-memory.key, beside the database), or give the key in CLONAAR_ENCRYPTION_KEY.',
  environment: 'Give the key in CLONAAR_ENCRYPTION_KEY, as now.',
  cloudflare:
    'Put the key back in the Workers KV store bound as KEYS, under the name encryption-key.',
  hosted: 'The service that runs this server keeps the key; this copy is yours to keep.',
};

/** The key as a file: a few lines saying what it is and how to put it back, then the key. */
export function keyFile(
  key: string,
  serverName: string,
  at: Date,
  source: KeyStatus['source'],
): string {
  return [
    `# The encryption key of the server "${serverName}", saved on ${at.toISOString().slice(0, 10)}.`,
    '# It opens every memory on that server, and its backups. Keep it apart from them.',
    `# To restore a backup: ${RESTORE[source]} The key is the last line.`,
    key,
    '',
  ].join('\n');
}

export function notAdminPage(): Page {
  return renderPage({
    title: 'Administrators only',
    style: STYLE,
    body: `<main class="page narrow"><section>
<h1>Administrators only</h1>
<p>This page is for whoever runs Clonaar Memory.</p>
<p><a href="/account">Go to your page</a></p>
</section></main>`,
  });
}

/** A new invitation's link: for whoever the administrator sends it to. */
function invitationLinkPage(input: { url: string; expiresAt: Date }): Page {
  return renderPage({
    title: 'Your invite link',
    style: STYLE,
    formsStayHere: true,
    body: `<main class="page narrow"><section>
<h1>Send this link to the person you are inviting</h1>
<p>They open it, choose their name, username and password, and land on their own page.</p>
${copyBox('link', 'Link', input.url, { share: 'Here is your link to join our server:' })}
${onlyThisComputer(input.url) ? '<p class="notice alert">This link opens only on this computer, because Clonaar Memory has no web address yet. To send it to someone on another phone or computer, set Clonaar Memory’s web address under <a href="/admin#server">Server</a> first, then make a new link.</p>' : ''}
<p class="hint">It works once, until ${day(input.expiresAt)}, for whoever opens it first, so send it only to them, in a private message. When they join, you see them under People.</p>
<p><a href="/admin#people">Back to administration</a></p>
</section></main>`,
  });
}
