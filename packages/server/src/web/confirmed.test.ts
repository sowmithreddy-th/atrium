import { describe, expect, it } from 'vitest';
import { PAGE_SCRIPT } from '../page-script.js';
import { confirmed } from './ui.js';

describe('a destructive action asks first', () => {
  it('asks its question in one press with the script, and keeps a second button without it', () => {
    const html = confirmed('token', '/account/people/ravi/remove', 'Remove', 'Stop them reading', {
      question: 'Stop "Ravi" reading what you share?',
    });
    // The question, escaped, for the script's box.
    expect(html).toContain(
      '<details data-confirm="Stop &quot;Ravi&quot; reading what you share?">',
    );
    expect(html).toContain('<summary>Remove</summary>');
    // The second, explicit press for a browser without the script.
    expect(html).toContain('<button type="submit" class="danger">Stop them reading</button>');
    expect(html).toContain('action="/account/people/ravi/remove"');
  });

  it('asks the second button’s words when no question is given', () => {
    expect(confirmed('token', '/x', 'Delete', 'Delete for good')).toContain(
      'data-confirm="Delete for good?"',
    );
  });

  it('is wired in the page script: the browser’s box, then the form is sent', () => {
    // One listener for the whole page, so a box drawn by an in-place update asks too.
    expect(PAGE_SCRIPT).toContain("closest('details[data-confirm] > summary')");
    expect(PAGE_SCRIPT).toContain('confirm(ask.dataset.confirm)');
    expect(PAGE_SCRIPT).toContain('form.requestSubmit(');
  });
});
