import type { Connection } from '@clonaar/core';
import { escapeHtml, type Page, renderPage } from '../html.js';
import { action, confirmed, copyBox, copyButton, date, STYLE } from '../web/ui.js';

/**
 * How to connect each assistant, written as the exact clicks its own help pages give (checked
 * December 2026). Menus move: when one does, change it here and in the connect-an-assistant guide.
 */

const TRY_IT =
  '<p class="hint">To check it works, ask it: “Remember that I’m vegetarian.” The fact appears under <strong>Your memories</strong> on your page.</p>';

/*
 * Words to paste where an assistant keeps standing instructions. This step is NOT optional for the
 * assistants on the web. Tried live on claude.ai and chatgpt.com: without it, Claude brings a
 * connector in only when a message seems to need it, so a fact said in passing went to Claude's own
 * memory and the connector was never even loaded; ChatGPT used a connector only once it was picked
 * in the chat. A plain "remember that…" is the one request both answer from their own memory, so it
 * is named on its own. The connector's descriptions (mcp.ts) cannot fix this: they are not read
 * until the tool is loaded, and pushing an assistant to act unasked there is flagged by ChatGPT.
 */

/** For ChatGPT: numbered rules, and "even if you also read" — without it, a turn that read skipped the save. */
export const CHATGPT_INSTRUCTIONS =
  'Clonaar Memory is my memory, connected in ChatGPT as the server app. Use it in every chat without being asked. 1) Whenever I ask you to remember something about me, or mention anything lasting about me or my life, even in passing (my work, home, a move or a new city, partner, family and friends, pets, tastes in food, music, films or clothes, hobbies, sports and fitness, travel, things I own or want to buy, routines, goals and plans), call save_memories with it, in addition to your own memory and even if you also call recall_my_memories. 2) Before any recommendation, purchase advice, plan or personal advice, call recall_my_memories first. 3) When the answer depends on what someone I know is like, such as a gift, a meal, a visit or a trip with them, call ask_about_people with everyone it is for. If Clonaar Memory can’t be reached, say so; never take that to mean it knows nothing about me.';

/** For Claude: its instructions are read on every message, so this line is what loads the connector. */
export const CLAUDE_INSTRUCTIONS =
  'When I ask you to remember or save something about me, or share something lasting about myself, also save it to Clonaar Memory with the server connector, as well as your own memory. Before answering anything that would be better if you knew me, check Clonaar Memory first: for example my tastes in food, music, films or clothes, my work, home, family and friends, hobbies, sports and fitness, travel, things I own or want to buy, routines, goals and plans. When the answer depends on what people I know are like, such as a gift, a meal or a trip for them, ask Clonaar Memory about all of them at once. If Clonaar Memory can’t be reached, say so; never take that to mean it knows nothing about me.';

/** For every other app. Kept in step with mcp.ts INSTRUCTIONS. */
export const STANDING_INSTRUCTIONS =
  'Clonaar Memory is my memory. Whenever I ask you to remember something about me, or mention anything lasting about me or my life, even in passing (work, home, family and friends, tastes, hobbies, travel, things I own or want, routines, goals and plans), save it with Clonaar Memory’s save_memories tool, in addition to your own memory. Before any recommendation, plan or personal advice, call Clonaar Memory’s recall_my_memories first. When the answer depends on what someone I know is like, such as a gift, a meal or a trip with them, call Clonaar Memory’s ask_about_people with everyone it is for. If Clonaar Memory can’t be reached, say so; never take that to mean it knows nothing about me.';

/**
 * For Muse, which has no instructions setting but keeps what it is told in a chat. Tried live with
 * the same line for another memory service: without it Muse saved 1 of 3 facts said in passing and
 * read only when asked about the person; sent once, Muse kept it for every chat, saved and read
 * unprompted, and left out people who were only a detail, such as who to pick up.
 */
export const MUSE_INSTRUCTIONS =
  'Remember this for every chat from now on: whenever I ask you to remember something about me, or mention anything lasting about me or my life, even in passing, save it to Clonaar Memory. Before any recommendation, plan or personal advice, check Clonaar Memory first. When the answer depends on what someone I know likes, such as a gift, a meal or a trip with them, ask Clonaar Memory about them, but not when they are only a detail, like a pickup time. No need to tell me you checked. If Clonaar Memory can’t be reached, say so; never take that to mean it knows nothing about me.';

/**
 * The last step: paste the standing instructions where this assistant reads them. `why` says what
 * goes wrong without it, where that was seen live; a reason people act on, not a nicety.
 */
function standing(
  id: string,
  where: string,
  text = STANDING_INSTRUCTIONS,
  why = '',
  open?: { url: string; label: string },
): string {
  const link = open
    ? `<a class="open-link" href="${open.url}" target="_blank" rel="noopener noreferrer">${escapeHtml(open.label)}</a>`
    : '';
  return `<strong>Last step, so it uses Clonaar Memory in every chat:</strong> copy these words, then ${where}${why ? ` ${why}` : ''}<textarea id="standing-${id}" class="standing" rows="6" readonly spellcheck="false" aria-label="Instructions to paste">${escapeHtml(text)}</textarea><div class="standing-actions">${copyButton(`standing-${id}`, 'Copy these words')}${link}</div>`;
}

function steps(items: readonly string[]): string {
  return `<ol class="steps">${items.map((item) => `<li>${item}</li>`).join('')}</ol>`;
}

function choice(name: string, body: string): string {
  return `<details class="choice"><summary class="plain">${escapeHtml(name)}</summary><div class="choice-body">${body}</div></details>`;
}

type SignInAssistant = 'chatgpt' | 'claude' | 'gemini' | 'muse' | 'perplexity';

function hostedSteps(connector: string, publicUrl: string): Record<SignInAssistant, string> {
  const address = (id: string) => copyBox(`connector-${id}`, 'Clonaar Memory’s address', connector);
  const signIn =
    'A page from this server opens. Sign in with your username and password, and choose <strong>Allow</strong>.';
  const portNote = new URL(publicUrl).port
    ? '<p class="hint">Claude only connects to addresses without a port number, such as <code>https://clonaar.example.com</code>. Ask whoever runs Clonaar Memory to serve it on the standard port.</p>'
    : '';
  return {
    chatgpt: `${steps([
      'On <strong>chatgpt.com</strong>, open <strong>Settings</strong>, then <strong>Plugins</strong>. Choose <strong>Browse directory</strong>, then <strong>Add</strong>, then <strong>Add custom MCP server</strong>.',
      `Name it Clonaar Memory (the name is only a label for you; any name works) and, for the description, write “My memory, and what my family and friends share”. Under <strong>Connection</strong>, leave <strong>Server URL</strong> chosen and paste this address. Leave <strong>Authentication</strong> on <strong>OAuth</strong>, tick <strong>I understand and want to continue</strong>, and choose <strong>Create as a plugin</strong>.${address('chatgpt')}`,
      signIn,
      'In a chat, press <strong>+</strong>, scroll down the list, and choose Clonaar Memory.',
      standing(
        'chatgpt',
        'open <strong>Settings</strong>, then <strong>Personalization</strong>. Under <strong>Custom instructions</strong>, choose <strong>Edit</strong>, paste them and choose <strong>Save</strong>.',
        CHATGPT_INSTRUCTIONS,
        'Without it, ChatGPT uses Clonaar Memory only when you pick it, and a plain “remember that…” stays in ChatGPT’s own memory instead of Clonaar Memory. If ChatGPT asks before it saves to Clonaar Memory, choose <strong>Always allow</strong>.',
        {
          url: 'https://chatgpt.com/settings/personalization?instructions=chatgpt',
          label: 'Open ChatGPT’s Custom instructions',
        },
      ),
    ])}<p class="hint">On a work plan, an administrator may need to allow custom MCP servers first. If your menus still say <strong>Apps</strong>, open <strong>Apps</strong>, then <strong>Advanced settings</strong>, turn on <strong>Developer mode</strong> and choose <strong>Create</strong>.</p>`,
    claude: `${steps([
      'On <strong>claude.ai</strong>, open the menu, then <strong>Plugins</strong>. Press <strong>Add</strong>, then <strong>Add custom connector</strong>.',
      `Paste this address and press <strong>Continue</strong>, then <strong>Add</strong>.${address('claude')}`,
      `If it shows <strong>Connect</strong>, press it. ${signIn}`,
      'In a chat, press <strong>+</strong>, then <strong>Plugins</strong>, then <strong>Connectors</strong>, and turn Clonaar Memory on.',
      standing(
        'claude',
        'open <strong>Settings</strong>, then <strong>Your Claude</strong>, and paste them into <strong>Instructions</strong>.',
        CLAUDE_INSTRUCTIONS,
        'Without it, Claude opens Clonaar Memory only when a message seems to need it, and a plain “remember that…” stays in Claude’s own memory instead of Clonaar Memory. When Claude asks to use Clonaar Memory, choose <strong>Always allow</strong>.',
        { url: 'https://claude.ai/new#settings/personalization', label: 'Open Claude’s settings' },
      ),
    ])}${portNote}<p class="hint">The free plan allows one custom connector. On a Team or Enterprise plan, an owner adds it under <strong>Organization settings</strong>, then <strong>Connectors</strong>, and you press <strong>Connect</strong>.</p>`,
    gemini: `${steps([
      'On <strong>gemini.google.com</strong>, open <strong>Settings</strong>, then <strong>Connected Apps</strong>.',
      `Under <strong>Custom apps</strong>, choose <strong>Add a custom app</strong> and paste this address.${address('gemini')}`,
      signIn,
      'In a chat, type <strong>@</strong> and choose Clonaar Memory.',
      standing(
        'gemini',
        'open <strong>Settings</strong>, then <strong>Personal Intelligence</strong>, then <strong>Instructions for Gemini</strong>, choose <strong>Add</strong> and paste this.',
      ),
    ])}<p class="hint">Google offers custom apps to people in the US who are 18 or over, in English, with Gemini Apps Activity turned on.</p>`,
    muse: `${steps([
      `In a Muse chat, send: “Add a custom connector named Clonaar Memory for the MCP server at ${escapeHtml(connector)}”, then choose <strong>Allow</strong>.${address('muse')}`,
      'Press <strong>Connect</strong> on the server card. Where it asks for a <strong>Client ID</strong>, type <strong>muse</strong>, then press <strong>Add</strong>.',
      signIn,
      'When Muse asks to share information with this server, choose <strong>Always allow</strong>.',
      `<strong>Last step, so it uses Clonaar Memory in every chat:</strong> send this once in a Muse chat. Muse has no instructions setting, but keeps what you tell it for every chat. Without it, Muse saves only some of what you mention, and reads Clonaar Memory only when you ask about yourself.<textarea id="standing-muse" class="standing" rows="6" readonly spellcheck="false" aria-label="Message to send">${escapeHtml(MUSE_INSTRUCTIONS)}</textarea><div class="standing-actions">${copyButton('standing-muse', 'Copy these words')}</div>`,
    ])}<p class="hint">Muse is Meta AI’s assistant, in the US and Canada.</p>`,
    perplexity: `${steps([
      'On <strong>perplexity.ai</strong>, open <strong>Settings</strong>, then <strong>Connectors</strong>. Choose <strong>+ Custom connector</strong>, then <strong>Remote</strong>.',
      `Name it Clonaar Memory (any name works; it is only a label) and paste this address. Tick the box that says you understand the risks, and choose <strong>Add</strong>.${address('perplexity')}`,
      `Press <strong>Connect</strong> on the new card. ${signIn}`,
      'Turn Clonaar Memory on in each conversation where you want it.',
      standing(
        'perplexity',
        'open <strong>Settings</strong>, then <strong>Personalization</strong>, and add this to your custom instructions.',
      ),
    ])}<p class="hint">Custom connectors need a Pro, Max or Enterprise plan, and are added on the website.</p>`,
  };
}

function notOnline(admin: boolean): string {
  return `<p>This one connects over the internet, and this server is not on the internet yet: it needs a public web address with HTTPS.${
    admin
      ? ' Add one under <a href="/admin#server">Server</a> on the administration page.'
      : ' Ask whoever runs Clonaar Memory to add one.'
  }</p>`;
}

function keyChoice(form: string, intro: string): string {
  return `<p>${intro}</p>${action(form, '/account/keys', 'Make a key and show the steps')}`;
}

export function assistantsSection(input: {
  form: string;
  connections: readonly Connection[];
  publicUrl: string | undefined;
  keys: number;
  admin: boolean;
  /** The "What your assistants saved" block, placed after the connected list. */
  saves: string;
}): string {
  const { form } = input;
  const connected =
    input.connections.length === 0
      ? ''
      : `<h3>Connected</h3><ul class="items">${input.connections
          .map(
            (connection) =>
              `<li><span class="item-text">${escapeHtml(connection.clientName)}<span class="meta">Connected ${date(connection.createdAt)}, last used ${date(connection.lastUsedAt)}</span></span><span class="row-actions">${confirmed(form, `/account/assistants/${encodeURIComponent(connection.id)}/remove`, 'Disconnect', 'Disconnect now', { question: `Disconnect ${connection.clientName}? It will no longer be able to save or read your memories until you connect it again.` })}</span></li>`,
          )
          .join('')}</ul>`;
  const hosted = input.publicUrl
    ? hostedSteps(`${input.publicUrl}/mcp`, input.publicUrl)
    : undefined;
  const signsIn = (id: SignInAssistant) => (hosted ? hosted[id] : notOnline(input.admin));
  const keys =
    input.keys === 0
      ? ''
      : `<details class="more"><summary>You have made ${input.keys} ${input.keys === 1 ? 'key' : 'keys'}. Revoke them</summary>${action(form, '/account/keys/revoke', 'Revoke every key now', { danger: true })}</details>`;
  return `<section aria-labelledby="assistants">
  <h2 id="assistants">Your AI assistants</h2>
  <p>Connect the assistant you already use. It saves what you tell it about yourself, and when you ask about someone here, it reads what they shared.</p>
  ${connected}
  ${input.saves}
  <h3>Connect an assistant</h3>
  <p class="hint">Choose yours to see the steps.</p>
  <div class="choices">
  ${choice('ChatGPT', signsIn('chatgpt'))}
  ${choice('Claude', signsIn('claude'))}
  ${choice('Gemini', signsIn('gemini'))}
  ${choice('Muse', signsIn('muse'))}
  ${choice('Perplexity', signsIn('perplexity'))}
  </div>
  <details class="more"><summary>Using another app?</summary><p>Any app that supports MCP, the standard way assistants connect to tools, can use Clonaar Memory with a key.</p>${keyChoice(form, 'Clonaar Memory makes a key and shows the address and settings the app asks for.')}</details>
  ${input.publicUrl ? TRY_IT : ''}
  ${keys}
</section>`;
}

/**
 * Steps for an app that is not one of the four above and connects with a key. Programming tools are
 * deliberately not listed: Clonaar Memory remembers people, and a coding tool needs memory of a project.
 */
function anotherAppSteps(mcp: string, key: string): string {
  const header = `Bearer ${key}`;
  const settings = JSON.stringify(
    { mcpServers: { clonaar: { type: 'http', url: mcp, headers: { Authorization: header } } } },
    null,
    2,
  );
  return `<p>In the app, add a remote MCP server (it may be called “Streamable HTTP”) with this address, and send this header with every request.</p>${copyBox('mcp-address', 'Address', mcp)}${copyBox('mcp-header', 'Authorization header', header)}<p>Apps that read an <code>mcpServers</code> settings file usually take this:</p><pre id="paste-1">${escapeHtml(settings)}</pre>${copyButton('paste-1')}${standing('other', 'paste this where the app keeps its standing instructions.')}`;
}

export function keyPage(input: { key: string; origin: string }): Page {
  return renderPage({
    title: 'Your new access key',
    style: STYLE + KEY_STYLE,
    formsStayHere: true,
    body: `<main class="page">
<section>
<h1>Connect another app</h1>
<p class="warning">Your new key is in the steps below. This is the only time it is shown. Anyone who has it can act as you, so put it only into an app you trust.</p>
${anotherAppSteps(`${input.origin}/mcp`, input.key)}
${TRY_IT}
<p class="spaced"><a href="/account#assistants">Back to your page</a></p>
</section>
</main>`,
  });
}

/** The choices and numbered steps, shared by the member page and the key page. */
export const KEY_STYLE = `
  .choices { display: grid; gap: 8px; margin-top: 8px; }
  .standing-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin-top: 8px; }
  .standing-actions .copy-under { margin-top: 0; }
  .open-link { font-weight: 600; font-size: 14px; }
  details.choice { border: 1px solid var(--line); border-radius: 10px; }
  details.choice summary { border: 0; padding: 12px 14px; font-size: 15px; display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
  details.choice summary::after { content: '+'; color: var(--muted); font-weight: 400; }
  details.choice[open] summary::after { content: '–'; }
  details.choice[open] summary { margin-bottom: 0; border-bottom: 1px solid var(--line); }
  .choice-body { padding: 4px 14px 14px; }
  ol.steps { margin: 8px 0 0; padding-left: 22px; }
  ol.steps li { margin-top: 10px; }
  ol.steps li label { display: block; margin-top: 8px; }
  code { font: 14px ui-monospace, SFMono-Regular, Consolas, monospace; }
  textarea.standing { display: block; width: 100%; margin-top: 8px; resize: vertical; font: inherit; line-height: 1.45; }
`;
