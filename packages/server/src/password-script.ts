import {
  PASSWORD_KEY_ROUNDS,
  PASSWORD_LENGTH,
  PASSWORD_PROBLEMS,
  passwordKeySalt,
} from '@atrium-memory/core';

/**
 * The script a page with a password form carries. Before the form is sent it turns each password
 * into a password key (see `passwords.ts` in core): 600,000 rounds of PBKDF2 in the person's own
 * browser, so the server never has to run them. Where the browser has no Web Crypto, as on a page
 * opened over plain http from another computer, it does nothing and the server runs the same step.
 *
 * A form opts in with `data-password`, and names whose password it is:
 * - `data-member="<address>"` for a known member (changing a password, a sign-in link), or
 * - `data-username="<field>"`, with `data-server="<name>"` or `data-server-field="<field>"`, for a
 *   form where the person types it (signing in, setup).
 * Each password field carries `data-hash="new"` (checked, and compared with the other new one) or
 * `data-hash="current"`. A button with `data-plain` sends the form as it is (Cancel).
 */

export interface PageConfig {
  rounds: number;
  saltPrefix: string;
  min: number;
  max: number;
  problems: { short: string; long: string; username: string; edges: string; mismatch: string };
}

export const PAGE_CONFIG: PageConfig = {
  rounds: PASSWORD_KEY_ROUNDS,
  saltPrefix: passwordKeySalt(''),
  min: PASSWORD_LENGTH.min,
  max: PASSWORD_LENGTH.max,
  problems: PASSWORD_PROBLEMS,
};

// The two functions below are sent to the browser as their source, so they use nothing from
// outside themselves. Tests run them here against core's own versions.

/** The page's copy of `derivePasswordKey`. */
export async function deriveInPage(
  config: PageConfig,
  password: string,
  member: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password.normalize('NFC')),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: encoder.encode(config.saltPrefix + member),
        iterations: config.rounds,
      },
      material,
      256,
    ),
  );
  let binary = '';
  for (const byte of bits) {
    binary += String.fromCharCode(byte);
  }
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `pk1:${encoded}:${member}`;
}

/** The page's copy of `passwordProblem`, for a new password. */
export function problemInPage(
  config: PageConfig,
  password: string,
  member: string,
): string | undefined {
  const length = [...password].length;
  if (length < config.min) {
    return config.problems.short;
  }
  if (length > config.max) {
    return config.problems.long;
  }
  const plain = password.trim().toLowerCase();
  if (plain === member || plain === member.slice(0, member.lastIndexOf('@'))) {
    return config.problems.username;
  }
  if (password !== password.trim()) {
    return config.problems.edges;
  }
  return undefined;
}

/** The part that works the forms; plain page script, since this package has no browser types. */
const FORMS = `function (config, derive, problem) {
  function field(form, name) {
    var element = name ? form.elements.namedItem(name) : null;
    return element && 'value' in element ? element.value.trim().toLowerCase() : '';
  }
  function memberOf(form) {
    if (form.dataset.member) return form.dataset.member;
    var username = field(form, form.dataset.username);
    if (username.indexOf('@') >= 0) return username;
    var server = form.dataset.serverField ? field(form, form.dataset.serverField) : (form.dataset.server || '');
    return username + '@' + server;
  }
  function buttons(form, disabled) {
    form.querySelectorAll('button').forEach(function (button) { button.disabled = disabled; });
  }
  // Puts a form back as it was drawn: after a failure, or when the browser shows the page again.
  function restore(form) {
    form.querySelectorAll('input[data-key]').forEach(function (added) { added.remove(); });
    form.querySelectorAll('input[data-hash]').forEach(function (input) {
      if (input.dataset.name) input.name = input.dataset.name;
    });
    buttons(form, false);
    delete form.dataset.ready;
  }
  var forms = document.querySelectorAll('form[data-password]');
  forms.forEach(function (form) {
    // A message shown on a field lasts until the person changes any of them.
    form.addEventListener('input', function () {
      form.querySelectorAll('input[data-hash]').forEach(function (input) { input.setCustomValidity(''); });
    });
    form.addEventListener('submit', async function (event) {
      var button = event.submitter;
      if (form.dataset.ready || (button && button.hasAttribute('data-plain'))) return;
      if (!(window.crypto && window.crypto.subtle)) return;
      event.preventDefault();
      var member = memberOf(form);
      var inputs = Array.prototype.slice.call(form.querySelectorAll('input[data-hash]'));
      var fresh = inputs.filter(function (input) { return input.dataset.hash === 'new'; });
      inputs.forEach(function (input) { input.setCustomValidity(''); });
      if (fresh.length) {
        var why = problem(config, fresh[0].value, member);
        var shown = fresh[0];
        if (!why && fresh.some(function (input) { return input.value !== fresh[0].value; })) {
          why = config.problems.mismatch;
          shown = fresh[fresh.length - 1];
        }
        if (why) {
          shown.setCustomValidity(why);
          shown.reportValidity();
          return;
        }
      }
      buttons(form, true);
      try {
        for (var i = 0; i < inputs.length; i++) {
          var input = inputs[i];
          if (!input.value) continue;
          var key = document.createElement('input');
          key.type = 'hidden';
          key.name = input.name;
          key.setAttribute('data-key', '');
          key.value = await derive(config, input.value, member);
          input.dataset.name = input.name;
          input.removeAttribute('name');
          form.append(key);
        }
      } catch (error) {
        restore(form); // sent as typed; the server runs the same step
      }
      form.dataset.ready = '1';
      buttons(form, false);
      if (button) form.requestSubmit(button); else form.requestSubmit();
    });
  });
  window.addEventListener('pageshow', function (event) {
    if (event.persisted) forms.forEach(restore);
  });
}`;

/** The script, ready for a page. */
export const PASSWORD_SCRIPT = `(${FORMS})(${JSON.stringify(PAGE_CONFIG)}, ${deriveInPage.toString()}, ${problemInPage.toString()});`;
