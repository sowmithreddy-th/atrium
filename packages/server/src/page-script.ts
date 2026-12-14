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
 *   that section, so it is read where the person acted. Only an action's own message
 *   (`data-result`) moves; a standing warning stays where it is. The message is then taken out of
 *   the address, so reloading the page does not say it again.
 * - Busy: once a form is sent, its button says what is happening (`data-busy` on the form, or
 *   "One moment…") and cannot be pressed again, so a slow step is never mistaken for a broken one.
 * - Import: a form with `data-import-parts="<n>"` sends a long memories file n memories at a time,
 *   one request each, saying how far it got; each request stays within what one may do on
 *   Cloudflare's free plan. A short file, or one the server must judge whole, is sent as it is.
 * - Switches: a form with `data-switch` is sent as soon as its switch is flipped, and its Save
 *   button (`data-switch-save`), there for a browser without the script, is hidden.
 * - Photos: a form with `data-photo` makes the chosen picture a 256-pixel square JPEG before it is
 *   sent, which also leaves behind what photos carry inside (where they were taken, the camera).
 *   Without the script the server takes only a small JPEG, and removes those itself.
 * - Asking first: pressing a `<details data-confirm="<question>">` asks that question in the
 *   browser's own box, and OK sends its form; without the script the press opens a second button.
 * - Usernames: an `<input data-suggest-from="<id>">` is filled from that field as it is typed,
 *   "Priya Sharma" giving `priya.sharma`, until the person types in it themselves.
 * - Swapping: in a part marked `data-swap` (the questions, memory lists, people, blocks), a form, or
 *   a link to the same page with other choices, fetches the page and puts in only the new contents
 *   of every such part, so a row of actions moves on in place instead of reloading the whole page,
 *   and counts elsewhere on it stay true. Anything unexpected (signed out, a broken connection, a
 *   different page) falls back to opening the page as without the script.
 * Buttons it works are `hidden` in the page, so nothing is offered that would not work without it.
 */
export const PAGE_SCRIPT = `(() => {
  const field = (id) => document.getElementById(id);
  for (const input of document.querySelectorAll('input[data-suggest-from]')) {
    const from = field(input.dataset.suggestFrom);
    if (!from) continue;
    let own = input.value !== '';
    input.addEventListener('input', () => { own = input.value !== ''; });
    from.addEventListener('input', () => {
      if (own) return;
      input.value = from.value.normalize('NFKD').toLowerCase()
        .replace(/[^a-z0-9]+/g, '.').replace(/^[.]+|[.]+$/g, '')
        .slice(0, Number(input.maxLength) > 0 ? Number(input.maxLength) : 30).replace(/[.]+$/, '');
    });
  }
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
  // Also run on parts that change in place, which arrive written in UTC like the page did.
  const localTimes = (root) => {
    for (const time of root.querySelectorAll('time[data-local]')) {
      const at = new Date(time.getAttribute('datetime'));
      if (Number.isNaN(at.getTime())) continue;
      time.textContent = time.dataset.local === 'day'
        ? at.toLocaleDateString(undefined, { dateStyle: 'medium' })
        : at.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    }
  };
  localTimes(document);
  // Listened for on the whole page, so parts that change in place (people, lists) keep working.
  document.addEventListener('click', (event) => {
    const summary = event.target instanceof Element && event.target.closest('details[data-confirm] > summary');
    if (!summary) return;
    const ask = summary.parentElement;
    const form = ask.querySelector('form');
    if (!form) return;
    event.preventDefault();
    if (form.dataset.busy === 'sent' || !confirm(ask.dataset.confirm)) return;
    const menu = ask.closest('details.person-more');
    if (menu) menu.open = false;
    form.requestSubmit(form.querySelector('button[type="submit"]') || undefined);
  });
  // Menus ("⋯"): one open at a time, closed by a press outside or Escape.
  const menus = () => document.querySelectorAll('details.person-more');
  document.addEventListener('toggle', (event) => {
    const menu = event.target;
    if (!(menu instanceof HTMLDetailsElement) || !menu.classList.contains('person-more') || !menu.open) return;
    for (const other of menus()) if (other !== menu) other.open = false;
  }, true);
  document.addEventListener('click', (event) => {
    for (const menu of menus()) if (menu.open && !menu.contains(event.target)) menu.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    for (const menu of menus()) {
      if (!menu.open) continue;
      menu.open = false;
      menu.querySelector('summary').focus();
    }
  });
  // A bar of the page's parts (nav.jump): marks the part being read, keeps it in view in the bar,
  // and fades the bar's right edge while more of it is out of sight.
  for (const bar of document.querySelectorAll('nav.jump')) {
    const links = [...bar.querySelectorAll('a[href^="#"]')];
    const parts = links.map((link) => document.getElementById(link.hash.slice(1))).map((h) => h && (h.closest('section') || h));
    let shown = -1;
    const edge = () => bar.classList.toggle('more-right', bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 4);
    const spy = () => {
      // The part being read is the one crossing a line a third of the way down what shows under the
      // bar, not the sliver of the one above it; at the very bottom, the last part that shows.
      const top = bar.getBoundingClientRect().bottom;
      const line = top + (innerHeight - top) / 3;
      const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
      let at = -1;
      parts.forEach((part, i) => { if (part && part.getBoundingClientRect().top <= (end ? innerHeight - 40 : line)) at = i; });
      if (at === shown) return;
      shown = at;
      links.forEach((link, i) => { if (i === at) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current'); });
      const link = links[at];
      if (link) {
        const left = link.offsetLeft - bar.offsetLeft;
        if (left < bar.scrollLeft || left + link.offsetWidth > bar.scrollLeft + bar.clientWidth) {
          bar.scrollTo({ left: Math.max(0, left - 24), behavior: 'smooth' });
        }
      }
    };
    bar.addEventListener('scroll', edge, { passive: true });
    addEventListener('scroll', spy, { passive: true });
    addEventListener('resize', () => { edge(); spy(); });
    edge();
    spy();
  }
  for (const form of document.querySelectorAll('form[data-switch]')) {
    const save = form.querySelector('[data-switch-save]');
    if (save) save.hidden = true;
    form.addEventListener('change', () => form.requestSubmit());
  }
  // An action's message is shown once: the address loses it, so reloading does not say it again.
  if (/[?&](done|error)=/.test(location.search)) {
    const query = new URLSearchParams(location.search);
    query.delete('done');
    query.delete('error');
    const rest = query.toString();
    history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
  }
  const notice = document.querySelector('main > .notice[data-result]');
  const section = location.hash && document.getElementById(location.hash.slice(1));
  const home = section && section.closest('section');
  if (notice && home) {
    const heading = home.querySelector('h2');
    (heading || home.firstChild).after(notice);
    notice.classList.add('in-section');
  }
  for (const form of document.querySelectorAll('form[data-photo]')) {
    const input = form.querySelector('input[type="file"]');
    form.addEventListener('submit', async (event) => {
      const file = input && input.files && input.files[0];
      if (form.dataset.ready || !file || !window.createImageBitmap || typeof DataTransfer === 'undefined') return;
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      if (button) { button.disabled = true; button.textContent = 'One moment…'; }
      try {
        const image = await createImageBitmap(file);
        const side = Math.min(image.width, image.height);
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const draw = canvas.getContext('2d');
        draw.fillStyle = '#ffffff';
        draw.fillRect(0, 0, 256, 256);
        draw.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256);
        const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
        if (blob) {
          const files = new DataTransfer();
          files.items.add(new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
          input.files = files.files;
        }
      } catch {
        // Sent as chosen: the server says plainly if it cannot use it.
      }
      form.dataset.ready = '1';
      if (button) button.disabled = false;
      form.requestSubmit(button || undefined);
    });
  }
  // Status a page was sent back with; once shown, it is taken out of the address.
  const STATUS = ['done', 'error', 'saved', 'after', 'imported'];
  const live = () => document.querySelectorAll('[data-swap]');
  // A page read for its parts. Its style block is left out: the browser would refuse it under this
  // page's policy (its nonce is the other page's) and say so in the console on every action.
  const parse = (text) => new DOMParser().parseFromString(text.replace(/<style[^>]*>[\\s\\S]*?<\\/style>/g, ''), 'text/html');
  // Opens a page as without the script. A change only after the "#" opens nothing, so that reloads.
  const open = (url) => {
    const next = new URL(url, location.href);
    if (next.pathname === location.pathname && next.search === location.search) {
      history.replaceState(history.state, '', next.href);
      location.reload();
    } else {
      location.assign(next.href);
    }
  };
  const swap = async (part, url, init, form) => {
    part.setAttribute('aria-busy', 'true');
    let response;
    try {
      response = await fetch(url, Object.assign({ credentials: 'same-origin' }, init));
      const page = parse(await response.text());
      const at = new URL(response.url);
      const found = (name) => page.querySelector('[data-swap="' + name + '"]');
      if (!response.ok || at.pathname !== location.pathname || !found(part.dataset.swap)) throw new Error('not this page');
      // Every live part is brought up to date together, so counts elsewhere never go stale.
      for (const each of live()) {
        const next = found(each.dataset.swap);
        if (next) { each.replaceChildren(...next.childNodes); localTimes(each); }
      }
      // An action's own message is shown here, where the person acted.
      const notice = page.querySelector('main > .notice[data-result]');
      if (notice) {
        const heading = part.querySelector('h2');
        (heading || part.firstChild).after(document.adoptNode(notice));
        notice.classList.add('in-section');
      }
      sayIn();
      for (const name of STATUS) at.searchParams.delete(name);
      at.searchParams.delete('saving');
      history.replaceState(history.state, '', at.pathname + at.search + '#' + part.dataset.swap);
      if (part.getBoundingClientRect().top < 0) part.scrollIntoView();
      const field = part.querySelector('.now textarea, .now input');
      if (field) field.focus({ preventScroll: true });
    } catch {
      // Never reached the server (offline, refused): the form is sent as without the script.
      if (!response && form) { form.submit(); return; }
      open(response && response.redirected ? response.url : (init ? location.pathname + '#' + part.dataset.swap : url));
    } finally {
      part.removeAttribute('aria-busy');
    }
  };
  // Answers saved ahead: the next question shows at once while the answer is placed, which can take
  // a minute on a slow model. A line in the card says how saving went, with Try again on a failure.
  const pending = new Map();
  const failed = new Map();
  let said = '';
  const sayIn = () => {
    const part = document.querySelector('[data-swap="questions"]');
    if (!part) return;
    let box = part.querySelector('[data-saving]');
    const failure = failed.values().next().value;
    const text = failure ? 'Your answer to “' + failure.question + '” could not be saved.'
      : pending.size ? (pending.size > 1 ? 'Saving your answers…' : 'Saving your answer…') : said;
    if (!text) { if (box) box.remove(); return; }
    if (!box) {
      box = document.createElement('p');
      box.className = 'said';
      box.dataset.saving = '';
      box.setAttribute('role', 'status');
      (part.querySelector('.now') || part).prepend(box);
    }
    box.textContent = text;
    if (failure) {
      const again = document.createElement('button');
      again.type = 'button';
      again.textContent = 'Try again';
      again.addEventListener('click', () => send(failure));
      box.append(' ', again);
    }
  };
  const send = async (entry) => {
    pending.set(entry.id, entry);
    failed.delete(entry.id);
    sayIn();
    let page;
    let at;
    try {
      const response = await fetch(entry.action, { method: 'POST', body: new URLSearchParams(entry.body), credentials: 'same-origin' });
      at = new URL(response.url);
      page = parse(await response.text());
      if (!response.ok || at.pathname !== location.pathname || at.searchParams.has('error') || !page.querySelector('[data-swap]')) page = undefined;
    } catch {
      page = undefined;
    }
    pending.delete(entry.id);
    if (page) {
      // Everything but the question being answered now: the answers below, the counts, the lists.
      for (const each of live()) {
        if (each.dataset.swap === 'questions') continue;
        const next = page.querySelector('[data-swap="' + each.dataset.swap + '"]');
        if (next) { each.replaceChildren(...next.childNodes); localTimes(each); }
      }
      said = at.searchParams.get('saved') === '0.0.1'
        ? 'Your answer to “' + entry.question + '” was not saved: it held something Clonaar Memory never keeps, such as a password or an ID number.'
        : 'Saved.';
    } else {
      failed.set(entry.id, entry);
    }
    sayIn();
  };
  addEventListener('beforeunload', (event) => {
    if (pending.size) event.preventDefault();
  });
  if (window.fetch && window.DOMParser && window.FormData) {
    for (const part of live()) {
      part.addEventListener('click', (event) => {
        const link = event.target instanceof Element && event.target.closest('a[href]');
        if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const url = new URL(link.href);
        // Only this same page with other choices; a jump within it, or another page, is a plain link.
        if (url.origin !== location.origin || url.pathname !== location.pathname || !url.search) return;
        event.preventDefault();
        swap(part, url.href);
      });
      part.addEventListener('submit', (event) => {
        const form = event.target;
        if (!(form instanceof HTMLFormElement) || (form.method || '').toLowerCase() !== 'post') return;
        // A form's own script (passwords, photos, imports) has taken this submit, and sends it again
        // when it is ready; sending it now as well raced two requests and lost a password change.
        if (event.defaultPrevented) return;
        event.preventDefault();
        const button = event.submitter;
        const body = new URLSearchParams(new FormData(form, button || undefined));
        if (form.hasAttribute('data-save-ahead')) {
          const id = decodeURIComponent(new URL(form.action).pathname.split('/').pop() || '');
          const text = part.querySelector('.now .question-text');
          send({ id, action: form.action, body: body.toString(), question: text ? text.textContent : 'that question' });
          swap(part, location.pathname + '?after=' + encodeURIComponent(id) + '&saving=' + [...pending.keys()].map(encodeURIComponent).join(','));
          return;
        }
        if (button) {
          button.textContent = form.dataset.busyText || 'One moment…';
          button.setAttribute('aria-busy', 'true');
          button.disabled = true;
        }
        swap(part, form.action, { method: 'POST', body }, form);
      });
    }
  }
  // Listens last, so a form's own script (passwords, imports) has already had its say.
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.dataset.busy === 'sent') { event.preventDefault(); return; }
    if (event.defaultPrevented || (form.method || '').toLowerCase() !== 'post') return;
    const button = event.submitter || form.querySelector('button[type="submit"], button:not([type])');
    setTimeout(() => {
      if (!button) return;
      button.dataset.label = button.textContent;
      button.textContent = form.dataset.busyText || 'One moment…';
      button.setAttribute('aria-busy', 'true');
      button.disabled = true;
      form.dataset.busy = 'sent';
    });
  });
  // Going back to a page the browser kept shows it as it was left: buttons pressed, not usable.
  addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    for (const form of document.querySelectorAll('form[data-busy="sent"]')) {
      delete form.dataset.busy;
      for (const button of form.querySelectorAll('button[aria-busy]')) {
        button.textContent = button.dataset.label || button.textContent;
        button.removeAttribute('aria-busy');
        button.disabled = false;
      }
    }
  });
  for (const form of document.querySelectorAll('form[data-import-parts]')) {
    if (!window.fetch || !window.FormData || !window.Blob) continue;
    const size = Number(form.dataset.importParts) || 50;
    const limit = Number(form.dataset.importLimit) || Infinity;
    const progress = form.querySelector('[data-import-progress]');
    const say = (text) => { if (progress) { progress.hidden = false; progress.textContent = text; } };
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const chosen = form.elements.namedItem('file');
      const upload = chosen && chosen.files && chosen.files[0];
      let file;
      try { file = JSON.parse(await upload.text()); } catch { file = undefined; }
      // Anything the server should judge whole (not a memories file, too many, few enough) is sent as it is.
      if (!file || typeof file !== 'object' || !Array.isArray(file.memories) ||
          file.memories.length <= size || file.memories.length > limit) {
        const whole = form.querySelector('button[type="submit"]');
        if (whole) {
          whole.dataset.label = whole.textContent;
          whole.textContent = form.dataset.busyText || 'One moment…';
          whole.setAttribute('aria-busy', 'true');
          whole.disabled = true;
          form.dataset.busy = 'sent';
        }
        form.submit();
        return;
      }
      const button = form.querySelector('button[type="submit"]');
      if (button) button.disabled = true;
      const token = form.elements.namedItem('form').value;
      const total = file.memories.length;
      const sum = { shared: 0, private: 0, refused: 0, alreadyThere: 0 };
      for (let start = 0; start < total; start += size) {
        say('Importing… ' + start.toLocaleString() + ' of ' + total.toLocaleString() + ' checked.');
        const part = Object.assign({}, file, { memories: file.memories.slice(start, start + size) });
        const body = new FormData();
        body.append('form', token);
        body.append('file', new Blob([JSON.stringify(part)], { type: 'application/json' }), 'part.json');
        let answer;
        try {
          const response = await fetch(form.action, {
            method: 'POST', body, credentials: 'same-origin', headers: { accept: 'application/json' },
          });
          answer = await response.json();
        } catch {
          answer = { message: 'The connection broke off.' };
        }
        if (answer.message || typeof answer.shared !== 'number') {
          say((answer.message || 'Something went wrong on the server.') + ' ' +
            start.toLocaleString() + ' of ' + total.toLocaleString() +
            ' were imported first. Import the file again to add the rest: memories you already have are not added twice.');
          if (button) button.disabled = false;
          return;
        }
        for (const name of Object.keys(sum)) sum[name] += answer[name] || 0;
      }
      say('Imported. ' + total.toLocaleString() + ' of ' + total.toLocaleString() + ' checked.');
      location.assign('/account?imported=' + [sum.shared, sum.private, sum.refused, sum.alreadyThere].join('.') + '#memories');
    });
  }
})();`;
