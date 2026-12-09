/**
 * The small script every page carries. Each page works without it; it only makes things easier:
 * - Copy: a button with `data-copy="<id>"` copies the value of that field and says "Copied".
 * - Share: a button with `data-share="<id>"` opens the phone's share sheet (WhatsApp, Messages…)
 *   with that field's value, and `data-share-text` as the message before it. Shown only where the
 *   browser can share.
 * - Times: a `<time data-local>` is rewritten in the reader's own time zone and language; the
 *   server writes UTC because it does not know where the reader is.
 * - Messages: after an action the server sends the page back to the section it came from
 *   (`#people`), with its message at the top of the page, out of sight. The message is moved into
 *   that section, so it is read where the person acted.
 * Buttons it works are `hidden` in the page, so nothing is offered that would not work without it.
 */
export const PAGE_SCRIPT = `(() => {
  const field = (id) => document.getElementById(id);
  for (const button of document.querySelectorAll('button[data-copy]')) {
    button.hidden = false;
    const label = button.textContent;
    button.addEventListener('click', async () => {
      const target = field(button.dataset.copy);
      if (!target) return;
      let copied = false;
      try {
        await navigator.clipboard.writeText(target.value ?? target.textContent);
        copied = true;
      } catch {
        if (target.select) {
          target.focus();
          target.select();
        } else {
          getSelection().selectAllChildren(target);
        }
        try { copied = document.execCommand('copy'); } catch {}
      }
      button.textContent = copied ? 'Copied' : 'Select and copy';
      setTimeout(() => { button.textContent = label; }, 2000);
    });
  }
  if (navigator.share) {
    for (const button of document.querySelectorAll('button[data-share]')) {
      button.hidden = false;
      button.addEventListener('click', () => {
        const target = field(button.dataset.share);
        if (!target) return;
        const text = button.dataset.shareText;
        navigator.share(text ? { text: text + ' ' + target.value } : { url: target.value }).catch(() => {});
      });
    }
  }
  for (const time of document.querySelectorAll('time[data-local]')) {
    const at = new Date(time.getAttribute('datetime'));
    if (Number.isNaN(at.getTime())) continue;
    time.textContent = time.dataset.local === 'day'
      ? at.toLocaleDateString(undefined, { dateStyle: 'medium' })
      : at.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }
  const notice = document.querySelector('main > .notice');
  const section = location.hash && document.getElementById(location.hash.slice(1));
  const home = section && section.closest('section');
  if (notice && home) {
    const heading = home.querySelector('h2');
    (heading || home.firstChild).after(notice);
    notice.classList.add('in-section');
  }
})();`;
