import { escapeHtml, type Page, renderPage } from '../html.js';

/** Layout and controls shared by the members', administrator's and setup pages. */
export const STYLE = `
  .page { max-width: 760px; margin: 0 auto; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
  header p { margin: 0; }
  nav { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  nav a, nav button { font-weight: 600; text-decoration: none; padding: 6px 12px; border: 1px solid var(--line); border-radius: 8px; font-size: 14px; }
  section { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 20px 24px; margin-bottom: 16px; }
  h2 { font-size: 17px; margin: 0 0 4px; }
  h3 { font-size: 15px; margin: 16px 0 4px; }
  .spaced { margin-top: 20px; }
  ul.items { list-style: none; margin: 8px 0 0; padding: 0; }
  ul.items li { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line); }
  ul.items li:first-child { border-top: 0; }
  .item-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .who { display: flex; gap: 12px; flex: 1; min-width: 0; align-items: flex-start; }
  .avatar { width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0; object-fit: cover; display: inline-flex; align-items: center; justify-content: center; background: var(--line); color: var(--muted); font-weight: 600; font-size: 17px; }
  .avatar.large { width: 64px; height: 64px; font-size: 26px; }
  /* On a phone the name takes the row and the buttons go under it, never over it. */
  header .who { align-items: center; flex: 1 1 260px; }
  header .who > div { min-width: 0; overflow-wrap: anywhere; }
  .meta { display: block; font-size: 13px; color: var(--muted); }
  label .meta { display: inline; margin-left: 6px; font-weight: 400; }
  .badge { display: inline-block; margin-left: 6px; padding: 0 8px; border: 1px solid var(--line); border-radius: 999px; font-size: 12px; font-weight: 600; color: var(--muted); vertical-align: 2px; }
  [data-swap][aria-busy='true'] { opacity: 0.7; }
  .row-actions { display: flex; gap: 8px; flex-shrink: 0; align-items: flex-start; flex-wrap: wrap; justify-content: flex-end; }
  .row-actions button, .inline button { padding: 6px 12px; font-size: 14px; }
  details { position: relative; }
  summary { list-style: none; cursor: pointer; padding: 6px 12px; font-size: 14px; font-weight: 600; border: 1px solid var(--line); border-radius: 8px; color: var(--danger); }
  summary.plain { color: inherit; }
  /* As wide as its words, like every other button: never a bar across the card. */
  details[data-confirm] > summary { display: inline-block; }
  summary::-webkit-details-marker { display: none; }
  details[open] > summary { margin-bottom: 8px; }
  details.more { margin-top: 2px; }
  /* The last press of a two-step action, so it never looks like the press that opened it. */
  details > form > button.danger { background: var(--danger); border-color: var(--danger); color: var(--panel); }
  /* A person's other actions: a "⋯" button opening a small menu over the page, as on a list of
     people in Slack, Google or GitHub. It closes on a press outside it or Escape (page script). */
  .person-more > summary { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 32px; padding: 0; border: 0; border-radius: 8px; font-size: 20px; line-height: 1; letter-spacing: 1px; }
  .person-more > summary:hover, .person-more[open] > summary { background: var(--line); }
  .person-more[open] > summary { margin-bottom: 0; }
  .person-more > .menu { position: absolute; right: 0; top: calc(100% + 4px); z-index: 10; min-width: 220px; display: flex; flex-direction: column; padding: 6px; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 8px 24px rgb(0 0 0 / .18); }
  .person-more .menu form { margin: 0; }
  .person-more .menu button, .person-more .menu summary { display: block; width: 100%; text-align: left; border: 0; border-radius: 6px; background: none; padding: 9px 10px; font-size: 14px; font-weight: 500; color: var(--ink); }
  .person-more .menu button:hover, .person-more .menu summary:hover { background: var(--line); }
  .person-more .menu details[data-confirm] > summary { color: var(--danger); }
  /* Without the page's script, the last press of a confirmation opens in the menu: keep it red. */
  .person-more .menu details > form > button.danger { background: var(--danger); color: var(--panel); margin-top: 4px; }
  details.list-more .when-open, details.list-more[open] > summary .when-closed { display: none; }
  details.list-more[open] > summary .when-open { display: inline; }
  /* Drawn as a link, with a finger-sized place to press. */
  details.more summary { display: inline-block; color: var(--accent); border: 0; padding: 10px 0; }
  .empty { margin: 8px 0 0; }
  .inline { display: flex; gap: 8px; margin-top: 12px; }
  .inline input { flex: 1; }
  .notice { border-left: 3px solid var(--accent); padding: 8px 12px; background: var(--panel); border-radius: 8px; color: var(--ink); }
  .alert { border-left-color: var(--danger); }
  .notice.in-section { margin: 8px 0 12px; border: 1px solid var(--accent); border-left-width: 3px; }
  .notice.alert.in-section { border-color: var(--danger); }
  .copy-row { display: flex; gap: 8px; }
  .copy-row input { flex: 1; min-width: 0; }
  .copy-row button { flex-shrink: 0; }
  .narrow .copy-row button.primary { width: auto; margin-top: 0; }
  .copy-under { margin-top: 8px; }
  @supports selector(:has(a)) {
    .model-fields .for-openai, .model-fields .for-anthropic, .model-fields .for-listed, .model-fields .for-other, .model-fields .for-own, .model-fields .only-addressed { display: none; }
    .model-fields .not-own { display: block; }
    .model-fields:has(#provider option[value="openai"]:checked) .for-openai,
    .model-fields:has(#provider option[value="anthropic"]:checked) .for-anthropic,
    .model-fields:has(#provider option[value="gemini"]:checked) .for-listed,
    .model-fields:has(#provider option[value="groq"]:checked) .for-listed,
    .model-fields:has(#provider option[value="openrouter"]:checked) .for-listed,
    .model-fields:has(#provider option[value="mistral"]:checked) .for-listed,
    .model-fields:has(#provider option[value="deepseek"]:checked) .for-listed,
    .model-fields:has(#provider option[value="together"]:checked) .for-listed,
    .model-fields:has(#provider option[value="other"]:checked) .for-listed,
    .model-fields:has(#provider option[value="other"]:checked) .for-other,
    .model-fields:has(#provider option[value="other"]:checked) .only-addressed,
    .model-fields:has(#provider option[value="own"]:checked) .for-own,
    .model-fields:has(#provider option[value="own"]:checked) .only-addressed { display: block; }
    .model-fields:has(#provider option[value="own"]:checked) .not-own { display: none; }
  }
  fieldset.choices { border: 0; padding: 0; margin: 0; min-width: 0; display: grid; gap: 8px; }
  fieldset.choices legend { font-weight: 600; margin-bottom: 8px; padding: 0; }
  label.choice { display: flex; gap: 12px; align-items: flex-start; margin: 0; padding: 12px 14px; border: 1px solid var(--line); border-radius: 10px; font-weight: 400; cursor: pointer; }
  label.choice:has(input:checked) { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
  label.choice input { width: 18px; height: 18px; margin: 3px 0 0; flex-shrink: 0; accent-color: var(--accent); }
  label.choice strong { display: block; }
  label.choice .meta { display: block; margin: 2px 0 0; }
  .switch-row { display: flex; align-items: center; gap: 12px; margin-top: 8px; }
  label.switch { display: flex; align-items: flex-start; gap: 12px; margin: 0; font-weight: 400; cursor: pointer; }
  label.switch strong { display: block; }
  label.switch .meta { display: block; margin: 2px 0 0; }
  .switch-row button[hidden] { display: none; }
  label.switch input { appearance: none; flex-shrink: 0; width: 40px; height: 24px; margin: 0; border-radius: 999px; background: var(--line); position: relative; cursor: pointer; transition: background .15s; }
  label.switch input::before { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgb(0 0 0 / .25); transition: transform .15s; }
  label.switch input:checked { background: var(--accent); }
  label.switch input:checked::before { transform: translateX(16px); }
  label.switch input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  label.switch input:disabled, label.switch:has(input:disabled) { cursor: default; opacity: .6; }
  @media (prefers-reduced-motion: reduce) { label.switch input, label.switch input::before { transition: none; } }
  .stack { display: grid; gap: 12px; margin-top: 12px; }
  .stack .hint { margin: 0; }
  .grid-2 { display: grid; gap: 12px; grid-template-columns: 1fr 1fr; }
  pre { margin: 8px 0 0; padding: 12px; border: 1px solid var(--line); border-radius: 8px; white-space: pre-wrap; overflow-wrap: anywhere; font: 14px/1.5 ui-monospace, SFMono-Regular, Consolas, monospace; }
  input[readonly] { font: 14px/1.5 ui-monospace, SFMono-Regular, Consolas, monospace; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .narrow { max-width: 480px; margin: 8vh auto 0; }
  .narrow button.primary { width: 100%; margin-top: 16px; }
  /* Someone who shares nothing with the reader now: faint, as Clonaar draws a clone that cannot speak; the buttons beside them stay clear. */
  ul.items li.quiet .who { opacity: .5; }
  @media (max-width: 560px) { body { padding: 16px; } section { padding: 16px; } ul.items li { flex-direction: column; } .row-actions { justify-content: flex-start; } ul.items li.keep-row { flex-direction: row; align-items: center; } .grid-2 { grid-template-columns: 1fr; } }
`;

export function formToken(token: string): string {
  return `<input type="hidden" name="form" value="${escapeHtml(token)}">`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 16, 2026": the month named, so it reads the same in every country. */
function dayText(value: Date): string {
  return `${MONTHS[value.getUTCMonth()]} ${value.getUTCDate()}, ${value.getUTCFullYear()}`;
}

/**
 * A moment, written in UTC; the page script rewrites it in the reader's own time zone and language
 * (`page-script.ts`).
 */
export function date(value: Date): string {
  const iso = value.toISOString();
  return `<time datetime="${iso}" data-local>${dayText(value)}, ${iso.slice(11, 16)} UTC</time>`;
}

/** A day, such as when a link stops working. */
export function day(value: Date): string {
  return `<time datetime="${value.toISOString()}" data-local="day">${dayText(value)}</time>`;
}

/** A button that sends one form to this server. */
export function action(
  form: string,
  path: string,
  label: string,
  options: { danger?: boolean; fields?: Record<string, string> } = {},
): string {
  const fields = Object.entries(options.fields ?? {})
    .map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`)
    .join('');
  const style = options.danger ? ' class="danger"' : '';
  return `<form method="post" action="${escapeHtml(path)}">${formToken(form)}${fields}<button type="submit"${style}>${escapeHtml(label)}</button></form>`;
}

/**
 * A destructive action that asks first. With the page's script, one press of `label` asks `question`
 * in the browser's own box, and OK does it. Without it, the press opens a second button, `confirm`.
 */
export function confirmed(
  form: string,
  path: string,
  label: string,
  confirm: string,
  options: { fields?: Record<string, string>; question?: string; plain?: boolean } = {},
): string {
  // `plain`: asks first, but is not destructive (a new link), so it is not drawn in red.
  const { question = `${confirm}?`, plain = false, ...rest } = options;
  return `<details data-confirm="${escapeHtml(question)}"><summary${plain ? ' class="plain"' : ''}>${escapeHtml(label)}</summary>${action(form, path, confirm, { danger: !plain, ...rest })}</details>`;
}

/**
 * A list that can grow without end, shown short: the first `shown` rows, and the rest one press
 * away, so the sections after it stay within reach. Needs no script.
 */
export function shortList(items: readonly string[], shown: number): string {
  if (items.length <= shown) {
    return `<ul class="items">${items.join('')}</ul>`;
  }
  const rest = items.length - shown;
  return `<ul class="items">${items.slice(0, shown).join('')}</ul><details class="more list-more"><summary><span class="when-closed">Show ${rest} more</span><span class="when-open">Show less</span></summary><ul class="items">${items.slice(shown).join('')}</ul></details>`;
}

/**
 * A username as the browser checks it while typing: letters and numbers, single dots or
 * underscores between them (capitals are fine; the server lowercases them). Same rule as
 * `handleProblem` in core.
 */
export const HANDLE_PATTERN = '[A-Za-z0-9]+([._][A-Za-z0-9]+)*';

/**
 * A person's photo, or the first letter of their name on a plain circle for someone without one,
 * so a list of people lines up either way. Photos are served only to people signed in here.
 */
export function avatar(
  id: string,
  name: string | undefined,
  photos: ReadonlyMap<string, string> | undefined,
  size: 'small' | 'large' = 'small',
): string {
  const version = photos?.get(id);
  const large = size === 'large' ? ' large' : '';
  if (version) {
    const handle = id.slice(0, id.lastIndexOf('@'));
    return `<img class="avatar${large}" src="/account/photos/${encodeURIComponent(handle)}?v=${encodeURIComponent(version)}" alt="" loading="lazy">`;
  }
  const letter = [...(name?.trim() || id)][0]?.toLocaleUpperCase() ?? '';
  return `<span class="avatar${large}" aria-hidden="true">${escapeHtml(letter)}</span>`;
}

/** A one-line message at the top of a page. */
export function banner(message: { text: string; alert?: boolean } | undefined): string {
  if (!message) {
    return '';
  }
  return message.alert
    ? `<p class="notice alert" role="alert" data-result>${escapeHtml(message.text)}</p>`
    : `<p class="notice" role="status" data-result>${escapeHtml(message.text)}</p>`;
}

/** An error under a form, or nothing. */
export function formError(message: string | undefined): string {
  return message ? `<p class="error" role="alert">${escapeHtml(message)}</p>` : '';
}

/**
 * A read-only text box holding something to copy, such as a link or a key, with a Copy button
 * and, given `share`, a Share button that opens the phone's share sheet with that message first.
 */
export function copyBox(
  id: string,
  label: string,
  value: string,
  options: { share?: string; hideLabel?: boolean } = {},
): string {
  const share =
    options.share === undefined
      ? ''
      : `<button type="button" data-share="${id}" data-share-text="${escapeHtml(options.share)}" hidden>Share</button>`;
  return `<label for="${id}"${options.hideLabel ? ' class="visually-hidden"' : ''}>${escapeHtml(label)}</label><div class="copy-row"><input id="${id}" type="text" readonly value="${escapeHtml(value)}" spellcheck="false" autocomplete="off"><button type="button" class="primary" data-copy="${id}" hidden>Copy</button>${share}</div>`;
}

/** A Copy button under a longer read-only text, such as words to paste into an assistant. */
export function copyButton(id: string, label = 'Copy'): string {
  return `<div class="copy-under"><button type="button" class="primary" data-copy="${id}" hidden>${escapeHtml(label)}</button></div>`;
}

/** What a person sees at an address Clonaar Memory does not have, such as a mistyped one. */
export function notFoundPage(): Page {
  return renderPage({
    title: 'Page not found',
    style: STYLE,
    body: `<main class="page narrow"><section>
<h1>There is no page here</h1>
<p>The address may be mistyped, or the page may have moved.</p>
<p><a class="button primary" href="/account">Go to your page</a></p>
</section></main>`,
  });
}
