import { escapeHtml, type Page, renderPage } from '../html.js';
import { STYLE } from './ui.js';

/**
 * The moment after the account service signed this browser in: the page moves on to `next` by
 * itself, and says so with a link for a browser that does not.
 */
export function continuePage(next: string): Page {
  const to = escapeHtml(next);
  const content = renderPage({
    title: 'Signing you in',
    style: STYLE,
    head: `<meta http-equiv="refresh" content="0;url=${to}">`,
    body: `<main class="page narrow"><section>
<h1>Signing you in…</h1>
<p><a href="${to}">Continue</a></p>
</section></main>`,
  });
  return content;
}
