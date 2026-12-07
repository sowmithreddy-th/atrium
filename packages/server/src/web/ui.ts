import { escapeHtml } from '../html.js';

/** Layout and controls shared by the members', administrator's and setup pages. */
export const STYLE = `
  .page { max-width: 760px; margin: 0 auto; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
  header p { margin: 0; }
  nav { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  nav a { font-weight: 600; text-decoration: none; padding: 6px 12px; border: 1px solid var(--line); border-radius: 8px; font-size: 14px; }
  section { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 20px 24px; margin-bottom: 16px; }
  h2 { font-size: 17px; margin: 0 0 4px; }
  h3 { font-size: 15px; margin: 16px 0 4px; }
  .spaced { margin-top: 20px; }
  ul.items { list-style: none; margin: 8px 0 0; padding: 0; }
  ul.items li { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line); }
  ul.items li:first-child { border-top: 0; }
  .item-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .meta { display: block; font-size: 13px; color: var(--muted); }
  .badge { display: inline-block; margin-left: 6px; padding: 0 8px; border: 1px solid var(--line); border-radius: 999px; font-size: 12px; font-weight: 600; color: var(--muted); vertical-align: 2px; }
  .row-actions { display: flex; gap: 8px; flex-shrink: 0; align-items: flex-start; flex-wrap: wrap; justify-content: flex-end; }
  .row-actions button, .inline button { padding: 6px 12px; font-size: 14px; }
  details { position: relative; }
  summary { list-style: none; cursor: pointer; padding: 6px 12px; font-size: 14px; font-weight: 600; border: 1px solid var(--line); border-radius: 8px; color: var(--danger); }
  summary.plain { color: inherit; }
  summary::-webkit-details-marker { display: none; }
  details[open] summary { margin-bottom: 8px; }
  details.more { margin-top: 12px; }
  details.more summary { display: inline-block; color: var(--accent); border: 0; padding: 0; }
  .empty { margin: 8px 0 0; }
  .inline { display: flex; gap: 8px; margin-top: 12px; }
  .inline input { flex: 1; }
  .notice { border-left: 3px solid var(--accent); padding: 8px 12px; background: var(--panel); border-radius: 8px; color: var(--ink); }
  .alert { border-left-color: var(--danger); }
  .stack { display: grid; gap: 12px; margin-top: 12px; }
  .stack .hint { margin: 0; }
  .grid-2 { display: grid; gap: 12px; grid-template-columns: 1fr 1fr; }
  pre { margin: 8px 0 0; padding: 12px; border: 1px solid var(--line); border-radius: 8px; white-space: pre-wrap; overflow-wrap: anywhere; font: 14px/1.5 ui-monospace, SFMono-Regular, Consolas, monospace; }
  input[readonly] { font: 14px/1.5 ui-monospace, SFMono-Regular, Consolas, monospace; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .narrow { max-width: 480px; margin: 8vh auto 0; }
  .narrow button.primary { width: 100%; margin-top: 16px; }
  @media (max-width: 560px) { body { padding: 16px; } section { padding: 16px; } ul.items li { flex-direction: column; } .row-actions { justify-content: flex-start; } .grid-2 { grid-template-columns: 1fr; } }
`;

export function formToken(token: string): string {
  return `<input type="hidden" name="form" value="${escapeHtml(token)}">`;
}

export function date(value: Date): string {
  const iso = value.toISOString();
  return `<time datetime="${iso}">${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC</time>`;
}

export function day(value: Date): string {
  const iso = value.toISOString();
  return `<time datetime="${iso}">${iso.slice(0, 10)}</time>`;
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

/** A destructive action behind a second, explicit press. Needs no script. */
export function confirmed(form: string, path: string, label: string, confirm: string): string {
  return `<details><summary>${escapeHtml(label)}</summary>${action(form, path, confirm, { danger: true })}</details>`;
}

/** A one-line message at the top of a page. */
export function banner(message: { text: string; alert?: boolean } | undefined): string {
  if (!message) {
    return '';
  }
  return message.alert
    ? `<p class="notice alert" role="alert">${escapeHtml(message.text)}</p>`
    : `<p class="notice" role="status">${escapeHtml(message.text)}</p>`;
}

/** An error under a form, or nothing. */
export function formError(message: string | undefined): string {
  return message ? `<p class="error" role="alert">${escapeHtml(message)}</p>` : '';
}

/** A read-only text box holding something to copy, such as a link or a key. */
export function copyBox(id: string, label: string, value: string): string {
  return `<label for="${id}">${escapeHtml(label)}</label><input id="${id}" type="text" readonly value="${escapeHtml(value)}" spellcheck="false" autocomplete="off">`;
}
