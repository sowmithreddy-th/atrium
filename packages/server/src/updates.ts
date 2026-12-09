import type { AtriumStore } from '@atrium-ai/core';

/**
 * Once a day, on a day the server is used, Atrium asks GitHub whether a newer version is out, so the
 * administration page can say so. It downloads one small file attached to the newest release and
 * sends nothing of its own: no name, no address, no count of people, no identifier. GitHub counts
 * downloads of release files, so the daily count of this file is how many Atriums were used that
 * day. Administrators can turn it off on the administration page, or with `ATRIUM_UPDATE_CHECK=off`.
 */
export const LATEST_URL =
  'https://github.com/sowmithreddy-th/atrium/releases/latest/download/latest.json';

/** A check at most this often: a day. */
export const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;

const NAMES = {
  off: 'update_check_off',
  checkedAt: 'update_checked_at',
  newest: 'update_newest',
  url: 'update_url',
} as const;

export interface UpdateStatus {
  /** Whether the daily check runs. */
  readonly on: boolean;
  /** Set in the environment, so the page cannot change it. */
  readonly fixed: boolean;
  /** The newest version and its release page, when it is newer than this one. */
  readonly newer?: { readonly version: string; readonly url: string } | undefined;
}

export interface UpdateCheck {
  /** Starts the day's check if one is due; returns its promise, or undefined when none is due. */
  due(): Promise<void> | undefined;
  status(): UpdateStatus;
  /** Turns the daily check on or off. Returns a problem in words, or undefined. */
  turn(on: boolean): Promise<string | undefined>;
}

export async function createUpdateCheck(options: {
  store: AtriumStore;
  /** This server's version. */
  version: string;
  /** `false` when `ATRIUM_UPDATE_CHECK=off`. */
  allowed: boolean;
  fetch?: typeof fetch | undefined;
  now?: () => number;
  url?: string;
}): Promise<UpdateCheck> {
  const { store, version } = options;
  const now = options.now ?? Date.now;
  const get = options.fetch ?? fetch;
  const saved = await store.getSettings();
  let off = saved[NAMES.off] === 'true';
  let checkedAt = Number(saved[NAMES.checkedAt] ?? 0) || 0;
  let newest = saved[NAMES.newest];
  let url = saved[NAMES.url];
  let running: Promise<void> | undefined;

  async function check(): Promise<void> {
    // Claimed before asking, so a slow or failing answer never makes a second check that day.
    checkedAt = now();
    await store.putSettings({ [NAMES.checkedAt]: String(checkedAt) });
    try {
      const response = await get(options.url ?? LATEST_URL, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        return;
      }
      const latest = readLatest(await response.json());
      if (latest) {
        newest = latest.version;
        url = latest.url;
        await store.putSettings({ [NAMES.newest]: newest, [NAMES.url]: url });
      }
    } catch {
      // Offline, or GitHub did not answer: tried again tomorrow. Nothing depends on it.
    }
  }

  return {
    due() {
      if (!options.allowed || off || running || now() - checkedAt < CHECK_EVERY_MS) {
        return undefined;
      }
      running = check().finally(() => {
        running = undefined;
      });
      return running;
    },
    status() {
      const on = options.allowed && !off;
      return {
        on,
        fixed: !options.allowed,
        newer:
          on && newest && url && isNewer(newest, version) ? { version: newest, url } : undefined,
      };
    },
    async turn(value) {
      if (!options.allowed) {
        return 'The check is turned off by ATRIUM_UPDATE_CHECK in the server’s environment; change it there.';
      }
      off = !value;
      await store.putSettings({ [NAMES.off]: off ? 'true' : null });
      return undefined;
    },
  };
}

/** The release's `latest.json`: `{ "version": "1.2.3", "url": "https://github.com/…" }`. */
function readLatest(value: unknown): { version: string; url: string } | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const { version, url } = value as Record<string, unknown>;
  if (typeof version !== 'string' || !parseVersion(version) || typeof url !== 'string') {
    return undefined;
  }
  // Only a page on GitHub is ever linked from the administration page.
  return url.startsWith('https://github.com/') && url.length < 500 ? { version, url } : undefined;
}

function parseVersion(value: string): [number, number, number, boolean] | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/.exec(value);
  return match
    ? [Number(match[1]), Number(match[2]), Number(match[3]), match[4] !== undefined]
    : undefined;
}

/** Whether `candidate` is a later version than `current`. A pre-release comes before its release. */
export function isNewer(candidate: string, current: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) {
    return false;
  }
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) {
      return (a[i] as number) > (b[i] as number);
    }
  }
  return !a[3] && b[3];
}
