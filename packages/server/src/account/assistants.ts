import type { Connection } from '@atrium-ai/core';
import { escapeHtml, type Page, renderPage } from '../html.js';
import { action, confirmed, copyBox, copyButton, date, STYLE } from '../web/ui.js';

/**
 * How to connect each assistant, written as the exact clicks its own help pages give (checked
 * December 2026). Menus move: when one does, change it here and in the connect-an-assistant guide.
 */

/** Programs that connect with an access key instead of signing in. */
export const KEY_TOOLS = ['claude-code', 'cursor', 'vscode', 'other'] as const;
export type KeyTool = (typeof KEY_TOOLS)[number];

export function keyTool(value: string | undefined): KeyTool {
  return (KEY_TOOLS as readonly string[]).includes(value ?? '') ? (value as KeyTool) : 'other';
}

const TRY_IT =
  '<p class="hint">To check it works, ask it: “Remember that I’m vegetarian.” The fact appears under <strong>Your memories</strong> on your page.</p>';

/** The name a key made for this program carries, so what it saves is shown as saved by it. */
export function keyToolLabel(tool: KeyTool): string | undefined {
  return tool === 'other' ? undefined : KEY_TOOL_NAMES[tool];
}

const KEY_TOOL_NAMES: Record<Exclude<KeyTool, 'other'>, string> = {
  'claude-code': 'Claude Code',
  cursor: 'Cursor',
  vscode: 'VS Code',
};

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
  'Atrium is my memory, connected in ChatGPT as the Atrium app. Use it in every chat without being asked. 1) Whenever I ask you to remember something about me, or mention anything lasting about me or my life, even in passing (my work, home, a move or a new city, partner, family and friends, pets, tastes in food, music, films or clothes, hobbies, sports and fitness, travel, things I own or want to buy, routines, goals and plans), call save_memories with it, in addition to your own memory and even if you also call recall_my_memories. 2) Before any recommendation, purchase advice, plan or personal advice, call recall_my_memories first. 3) When the answer depends on what someone I know is like, such as a gift, a meal, a visit or a trip with them, call ask_about_person. If Atrium can’t be reached, say so; never take that to mean it knows nothing about me.';

/** For Claude: its instructions are read on every message, so this line is what loads the connector. */
export const CLAUDE_INSTRUCTIONS =
  'When I ask you to remember or save something about me, or share something lasting about myself, also save it to Atrium with the Atrium connector, as well as your own memory. Before answering anything that would be better if you knew me, check Atrium first: for example my tastes in food, music, films or clothes, my work, home, family and friends, hobbies, sports and fitness, travel, things I own or want to buy, routines, goals and plans. When the answer depends on what someone I know is like, such as a gift, a meal or a trip for them, ask Atrium about them. If Atrium can’t be reached, say so; never take that to mean it knows nothing about me.';

/** For every other assistant, and Claude Code's CLAUDE.md. Kept in step with mcp.ts INSTRUCTIONS. */
export const STANDING_INSTRUCTIONS =
  'Atrium is my memory. Whenever I ask you to remember something about me, or mention anything lasting about me or my life, even in passing (work, home, family and friends, tastes, hobbies, travel, things I own or want, routines, goals and plans), save it with Atrium’s save_memories tool, in addition to your own memory. Before any recommendation, plan or personal advice, call Atrium’s recall_my_memories first. When the answer depends on what someone I know is like, such as a gift, a meal or a trip with them, call Atrium’s ask_about_person. If Atrium can’t be reached, say so; never take that to mean it knows nothing about me.';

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
  return `<strong>Last step, so it uses Atrium in every chat:</strong> copy these words, then ${where}${why ? ` ${why}` : ''}<textarea id="standing-${id}" class="standing" rows="6" readonly spellcheck="false" aria-label="Instructions to paste">${escapeHtml(text)}</textarea><div class="standing-actions">${copyButton(`standing-${id}`, 'Copy these words')}${link}</div>`;
}

function steps(items: readonly string[]): string {
  return `<ol class="steps">${items.map((item) => `<li>${item}</li>`).join('')}</ol>`;
}

function choice(name: string, where: string, body: string): string {
  return `<details class="choice"><summary class="plain">${escapeHtml(name)}<span class="where">${escapeHtml(where)}</span></summary><div class="choice-body">${body}</div></details>`;
}

type SignInAssistant = 'chatgpt' | 'claude' | 'gemini' | 'perplexity';

function hostedSteps(connector: string, publicUrl: string): Record<SignInAssistant, string> {
  const address = (id: string) => copyBox(`connector-${id}`, 'Atrium’s address', connector);
  const signIn =
    'A page from this Atrium opens. Sign in with your username and password, and choose <strong>Allow</strong>.';
  const portNote = new URL(publicUrl).port
    ? '<p class="hint">Claude only connects to addresses without a port number, such as <code>https://atrium.example.com</code>. Ask whoever runs Atrium to serve it on the standard port.</p>'
    : '';
  return {
    chatgpt: `${steps([
      'On <strong>chatgpt.com</strong>, open <strong>Settings</strong>, then <strong>Apps</strong> (called <strong>Connectors</strong> on some plans), then <strong>Advanced settings</strong>, and turn on <strong>Developer mode</strong>.',
      `Back in <strong>Apps</strong>, choose <strong>Create</strong>. Name it Atrium, paste this address, and choose <strong>OAuth</strong> if it asks how to sign in.${address('chatgpt')}`,
      signIn,
      'In a chat, press <strong>+</strong> and choose Atrium.',
      standing(
        'chatgpt',
        'open <strong>Settings</strong>, then <strong>Personalization</strong>, paste them into <strong>Custom instructions</strong> and save.',
        CHATGPT_INSTRUCTIONS,
        'Without it, ChatGPT uses Atrium only when you pick it, and a plain “remember that…” stays in ChatGPT’s own memory instead of Atrium. If ChatGPT asks before it saves to Atrium, choose <strong>Always allow</strong>.',
        {
          url: 'https://chatgpt.com/settings/personalization?instructions=chatgpt',
          label: 'Open ChatGPT’s Custom instructions',
        },
      ),
    ])}<p class="hint">ChatGPT decides by plan whether Developer mode is offered. On a work plan, an administrator may need to allow it first.</p>`,
    claude: `${steps([
      'On <strong>claude.ai</strong>, open <strong>Customize</strong>, then <strong>Connectors</strong>. Press <strong>+ Add</strong>, then <strong>Add custom connector</strong>.',
      `Paste this address and press <strong>Continue</strong>, then <strong>Add</strong>.${address('claude')}`,
      `If it shows <strong>Connect</strong>, press it. ${signIn}`,
      'In a chat, press <strong>+</strong>, then <strong>Connectors</strong>, and turn Atrium on.',
      standing(
        'claude',
        'open <strong>Settings</strong>, paste them into the instructions Claude follows in every chat (<strong>Instructions for Claude</strong>, called personal preferences in older menus) and save.',
        CLAUDE_INSTRUCTIONS,
        'Without it, Claude opens Atrium only when a message seems to need it, and a plain “remember that…” stays in Claude’s own memory instead of Atrium. When Claude asks to use Atrium, choose <strong>Always allow</strong>.',
        { url: 'https://claude.ai/new#settings/personalization', label: 'Open Claude’s settings' },
      ),
    ])}${portNote}<p class="hint">The free plan allows one custom connector. On a Team or Enterprise plan, an owner adds it under <strong>Organization settings</strong>, then <strong>Connectors</strong>, and you press <strong>Connect</strong>.</p>`,
    gemini: `${steps([
      'On <strong>gemini.google.com</strong>, open <strong>Settings</strong>, then <strong>Connected Apps</strong>.',
      `Under <strong>Custom apps</strong>, choose <strong>Add a custom app</strong> and paste this address.${address('gemini')}`,
      signIn,
      'In a chat, type <strong>@</strong> and choose Atrium.',
      standing(
        'gemini',
        'open <strong>Settings</strong>, then <strong>Personal Intelligence</strong>, then <strong>Instructions for Gemini</strong>, choose <strong>Add</strong> and paste this.',
      ),
    ])}<p class="hint">Google offers custom apps to people in the US who are 18 or over, in English, with Gemini Apps Activity turned on.</p>`,
    perplexity: `${steps([
      'On <strong>perplexity.ai</strong>, open <strong>Settings</strong>, then <strong>Connectors</strong>. Choose <strong>+ Custom connector</strong>, then <strong>Remote</strong>.',
      `Name it Atrium and paste this address. Tick the box that says you understand the risks, and choose <strong>Add</strong>.${address('perplexity')}`,
      `Press <strong>Connect</strong> on the new card. ${signIn}`,
      'Turn Atrium on in each conversation where you want it.',
      standing(
        'perplexity',
        'open <strong>Settings</strong>, then <strong>Personalization</strong>, and add this to your custom instructions.',
      ),
    ])}<p class="hint">Custom connectors need a Pro, Max or Enterprise plan, and are added on the website.</p>`,
  };
}

function notOnline(admin: boolean): string {
  return `<p>This one connects over the internet, and this Atrium is not on the internet yet: it needs a public web address with HTTPS.${
    admin
      ? ' Add one under <a href="/admin#server">Server</a> on the administration page.'
      : ' Ask whoever runs Atrium to add one.'
  } Until then, Claude Code, Cursor and VS Code work.</p>`;
}

function keyChoice(form: string, tool: KeyTool, intro: string): string {
  return `<p>${intro}</p>${action(form, '/account/keys', 'Make a key and show the steps', { fields: { tool } })}`;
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
              `<li><span class="item-text">${escapeHtml(connection.clientName)}<span class="meta">Connected ${date(connection.createdAt)}, last used ${date(connection.lastUsedAt)}</span></span><span class="row-actions">${confirmed(form, `/account/assistants/${encodeURIComponent(connection.id)}/remove`, 'Disconnect', 'Disconnect now')}</span></li>`,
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
  <p>Connect the assistant you already use. It saves what you tell it about yourself, and when you ask about someone who approved you, it reads what they shared.</p>
  ${connected}
  ${input.saves}
  <h3>Connect an assistant</h3>
  <p class="hint">Choose yours to see the steps.</p>
  <div class="choices">
  ${choice('ChatGPT', 'website', signsIn('chatgpt'))}
  ${choice('Claude', 'website and apps', signsIn('claude'))}
  ${choice('Gemini', 'website and apps', signsIn('gemini'))}
  ${choice('Perplexity', 'website', signsIn('perplexity'))}
  ${choice('Claude Code', 'terminal', keyChoice(form, 'claude-code', 'Atrium makes a key and shows you one command to run.'))}
  ${choice('Cursor', 'code editor', keyChoice(form, 'cursor', 'Atrium makes a key and shows you what to paste into Cursor’s settings.'))}
  ${choice('VS Code', 'with GitHub Copilot', keyChoice(form, 'vscode', 'Atrium makes a key and shows you what to paste into VS Code’s settings.'))}
  ${choice('Something else', 'any program that supports MCP', keyChoice(form, 'other', 'Atrium makes a key and shows the address and settings most programs ask for.'))}
  </div>
  ${input.publicUrl ? TRY_IT : ''}
  ${keys}
</section>`;
}

function keySteps(tool: KeyTool, mcp: string, key: string): { name: string; body: string } {
  const header = `Bearer ${key}`;
  let blocks = 0;
  /** Text to paste as it is, with its own Copy button. */
  const code = (text: string) => {
    blocks += 1;
    return `<pre id="paste-${blocks}">${escapeHtml(text)}</pre>${copyButton(`paste-${blocks}`)}`;
  };
  const json = (value: unknown) => code(JSON.stringify(value, null, 2));
  switch (tool) {
    case 'claude-code':
      return {
        name: 'Claude Code',
        body: steps([
          `Open a terminal and run this command:${code(`claude mcp add --transport http --scope user atrium ${mcp} --header "Authorization: ${header}"`)}`,
          'Start Claude Code and type <strong>/mcp</strong>. Atrium is listed as connected.',
          standing(
            'claude-code',
            'add this to <code>~/.claude/CLAUDE.md</code>, the instructions file Claude Code reads in every project. Make the file if it is not there.',
          ),
        ]),
      };
    case 'cursor':
      return {
        name: 'Cursor',
        body: steps([
          'In Cursor, open <strong>Settings</strong>, then <strong>MCP</strong>, and choose to add a new MCP server. Cursor opens its settings file, <code>mcp.json</code>.',
          `Paste this in. If the file already lists other servers, add the <code>atrium</code> part beside them.${json({ mcpServers: { atrium: { url: mcp, headers: { Authorization: header } } } })}`,
          'Save the file and restart Cursor. Atrium appears in the MCP list.',
          standing(
            'cursor',
            'open <strong>Settings</strong>, then <strong>Rules</strong>, and add this as a <strong>User Rule</strong>, which applies in every project.',
          ),
        ]),
      };
    case 'vscode':
      return {
        name: 'VS Code',
        body: steps([
          'In VS Code, open the Command Palette (<strong>Ctrl+Shift+P</strong>, or <strong>Cmd+Shift+P</strong> on a Mac) and run <strong>MCP: Open User Configuration</strong>.',
          `Paste this in. If the file already lists other servers, add the <code>atrium</code> part beside them.${json({ servers: { atrium: { type: 'http', url: mcp, headers: { Authorization: header } } } })}`,
          'Save the file. In Copilot Chat, switch to <strong>Agent</strong> mode; Atrium’s tools are in the tools list.',
          standing(
            'vscode',
            'run <strong>Chat: Open Customizations</strong> from the Command Palette, open <strong>Instructions</strong>, choose <strong>+</strong> beside <strong>User</strong> and paste this as the new file.',
            `---
description: Saving facts about me and asking about people I know, with Atrium
applyTo: '**'
---
${STANDING_INSTRUCTIONS}`,
          ),
        ]),
      };
    case 'other':
      return {
        name: 'your program',
        body: `<p>Add a remote MCP server (it may be called “Streamable HTTP”) with this address, and send this header with every request.</p>${copyBox('mcp-address', 'Address', mcp)}${copyBox('mcp-header', 'Authorization header', header)}<p>Programs that read an <code>mcpServers</code> settings file usually take this:</p>${json({ mcpServers: { atrium: { type: 'http', url: mcp, headers: { Authorization: header } } } })}${standing('other', 'paste this where the program keeps its standing instructions or rules.')}`,
      };
  }
}

export function keyPage(input: { key: string; origin: string; tool: KeyTool }): Page {
  const mcp = `${input.origin}/mcp`;
  const chosen = keySteps(input.tool, mcp, input.key);
  const others = KEY_TOOLS.filter((tool) => tool !== input.tool)
    .map((tool) => {
      const other = keySteps(tool, mcp, input.key);
      return choice(tool === 'other' ? 'Something else' : other.name, '', other.body);
    })
    .join('');
  return renderPage({
    title: 'Your new access key',
    style: STYLE + KEY_STYLE,
    formsStayHere: true,
    body: `<main class="page">
<section>
<h1>Connect ${escapeHtml(chosen.name)}</h1>
<p class="warning">Your new key is in the steps below. This is the only time it is shown. Anyone who has it can act as you, so put it only into a program you trust.</p>
${chosen.body}
${TRY_IT}
<h2 class="spaced">Using another program?</h2>
<p class="hint">The same key works there too.</p>
<div class="choices">${others}</div>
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
  .where { margin-left: auto; font-size: 13px; font-weight: 400; color: var(--muted); }
  .choice-body { padding: 4px 14px 14px; }
  ol.steps { margin: 8px 0 0; padding-left: 22px; }
  ol.steps li { margin-top: 10px; }
  ol.steps li label { display: block; margin-top: 8px; }
  code { font: 14px ui-monospace, SFMono-Regular, Consolas, monospace; }
  textarea.standing { display: block; width: 100%; margin-top: 8px; resize: vertical; font: inherit; line-height: 1.45; }
`;
