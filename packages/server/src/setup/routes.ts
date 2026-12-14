import { timingSafeEqual } from 'node:crypto';
import { HANDLE_RULES, handleProblem, parsePersonId, passwordProblem } from '@clonaar/core';
import { Hono } from 'hono';
import type { ModelCheck } from '../model.js';
import { checkServerName, type ModelSettings, publicOrigin, readModelForm } from '../settings.js';
import { formFields, noStore, page, sameSiteForms } from '../web/session.js';
import { type SetupView, setupPage } from './pages.js';

/** What the setup page needs from the server it sets up. */
export interface SetupHost {
  /** The code printed in the server's log, as `XXXX-XXXX-XXXX`. */
  readonly code: string;
  /** What the page shows as fixed, and what it offers again. */
  view(): Promise<SetupView>;
  /** True once an administrator exists and the server runs: setup is over. */
  done(): Promise<boolean>;
  /** Saves the model of a server that has people but lost its model, and starts it. */
  resume(model: ModelSettings): Promise<void>;
  checkModel(model: ModelSettings): Promise<ModelCheck>;
  /**
   * Saves what was entered, creates the administrator and returns their id. Returns a problem in
   * words instead when the username cannot be used.
   */
  finish(input: {
    serverName?: string;
    publicUrl?: string;
    model?: ModelSettings;
    handle: string;
    displayName: string;
    password: string;
  }): Promise<{ member: string } | { problem: string }>;
  /** Signs the new administrator in on this browser. */
  signIn(c: Parameters<typeof page>[0], member: string): Promise<void>;
}

/** Up to this many wrong setup codes; after that only a restart, with a new code, opens setup. */
const MAX_WRONG_CODES = 20;

/**
 * The page that sets up a new server, at `/setup`. It asks once for what the server needs and
 * creates its first administrator. Only someone who can read the server's log has the code.
 */
export function createSetupRoutes(host: SetupHost) {
  const app = new Hono();
  let wrongCodes = 0;
  let busy = false;

  app.use(noStore);
  app.use(sameSiteForms);
  app.use(async (c, next) => {
    if (await host.done()) {
      return c.redirect('/account', 303);
    }
    await next();
  });

  app.get('/', async (c) => {
    const code = c.req.query('code');
    const values = code ? { code } : undefined;
    const view = { ...(await host.view()), suggestedPublicUrl: suggestedAddress(c.req.url) };
    return page(c, setupPage({ ...view, ...(values ? { values } : {}) }));
  });

  app.post('/', async (c) => {
    const form = await formFields(c);
    const view = { ...(await host.view()), suggestedPublicUrl: suggestedAddress(c.req.url) };
    const again = (error: string, model?: { choices?: readonly string[] | undefined }) => {
      const { password: _p, confirm: _c, apiKey: _k, ...kept } = form;
      const shown = model ? { modelProblem: { text: error, choices: model.choices } } : { error };
      return page(c, setupPage({ ...view, values: kept, ...shown }), 400);
    };

    if (wrongCodes >= MAX_WRONG_CODES) {
      return again(
        view.codeChosen
          ? 'Too many wrong codes. Wait a few minutes, then try again.'
          : 'Too many wrong codes. Restart Clonaar Memory and use the new code it prints.',
      );
    }
    if (!sameCode(form.code ?? '', host.code)) {
      wrongCodes += 1;
      return again(
        view.codeChosen
          ? 'That setup code is not right. Use the one you made up when you deployed Clonaar Memory.'
          : 'That setup code is not right. Copy it from the server’s log.',
      );
    }

    if (view.resuming) {
      const read = readModelForm(form, view.savedModel);
      if ('problem' in read) {
        return again(read.problem, {});
      }
      if (busy) {
        return again(
          'Setup is already being finished in another window. Wait a moment, then reload.',
        );
      }
      busy = true;
      try {
        const checked = await host.checkModel(read.model);
        if ('problem' in checked) {
          return again(checked.problem, { choices: checked.choices });
        }
        await host.resume(checked.model);
        return c.redirect(
          `/admin?done=${'slow' in checked ? 'model-saved-slow' : 'model-saved'}#sorting`,
          303,
        );
      } finally {
        busy = false;
      }
    }

    let serverName = view.fixedServerName;
    if (!serverName) {
      const checked = checkServerName(form.serverName ?? '');
      if ('problem' in checked) {
        return again(checked.problem);
      }
      serverName = checked.name;
    }

    let publicUrl: string | undefined;
    const enteredUrl = (form.publicUrl ?? '').trim();
    if (!view.fixedPublicUrl && enteredUrl) {
      publicUrl = publicOrigin(enteredUrl);
      if (!publicUrl) {
        return again(
          'The web address must start with https:// and have nothing after the name, such as https://clonaar.example.com.',
        );
      }
    }

    const handle = (form.handle ?? '').trim().toLowerCase();
    const displayName = (form.displayName ?? '').trim();
    if (!displayName || displayName.length > 100) {
      return again('Give your name.');
    }
    let member: string;
    try {
      member = parsePersonId(`${handle}@${serverName}`).id;
    } catch {
      return again(HANDLE_RULES);
    }
    const badHandle = handleProblem(handle);
    if (badHandle) {
      return again(badHandle);
    }
    const password = form.password ?? '';
    if (password !== (form.confirm ?? '')) {
      return again('The two passwords are not the same.');
    }
    const weak = passwordProblem(password, member);
    if (weak) {
      return again(weak);
    }

    let model: ModelSettings | undefined;
    if (!view.fixedModel) {
      const read = readModelForm(form, view.savedModel);
      if ('problem' in read) {
        return again(read.problem, {});
      }
      model = read.model;
    }

    if (busy) {
      return again(
        'Setup is already being finished in another window. Wait a moment, then reload.',
      );
    }
    busy = true;
    try {
      let slow = false;
      if (model) {
        // The check may name the model: a server of your own left without one says which it has.
        const checked = await host.checkModel(model);
        if ('problem' in checked) {
          return again(checked.problem, { choices: checked.choices });
        }
        model = checked.model;
        slow = 'slow' in checked;
      }
      const result = await host.finish({
        handle,
        displayName,
        password,
        ...(view.fixedServerName ? {} : { serverName }),
        ...(publicUrl ? { publicUrl } : {}),
        ...(model ? { model } : {}),
      });
      if ('problem' in result) {
        return again(result.problem);
      }
      await host.signIn(c, result.member);
      return c.redirect(`/admin?done=${slow ? 'welcome-slow-model' : 'welcome'}`, 303);
    } finally {
      busy = false;
    }
  });

  return app;
}

/** A new setup code: twelve letters and digits that cannot be mistaken for each other. */
export function newSetupCode(random: (size: number) => Uint8Array): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = random(12);
  const letters = [...bytes].map((byte) => alphabet[byte % alphabet.length]).join('');
  return `${letters.slice(0, 4)}-${letters.slice(4, 8)}-${letters.slice(8)}`;
}

function sameCode(given: string, expected: string): boolean {
  const clean = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const a = Buffer.from(clean(given));
  const b = Buffer.from(clean(expected));
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The address the setup page was opened at, when it is a public https one: on a host that gives
 * Clonaar Memory its own address, such as Cloudflare's workers.dev, it is the right answer already. Behind
 * a proxy that does not pass the address on, the page sees http and suggests nothing.
 */
function suggestedAddress(url: string): string | undefined {
  return url.startsWith('https://') ? publicOrigin(new URL(url).origin) : undefined;
}
