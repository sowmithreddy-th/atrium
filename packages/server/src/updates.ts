import { createHash } from 'node:crypto';
import type { ClonaarMemoryStore } from '@clonaar/core';

/**
 * Once a day, on a day the server is used, Clonaar Memory asks GitHub whether a newer version is out, so the
 * administration page can say so. It downloads one small file attached to the newest release and
 * sends nothing of its own: no name, no address, no count of people, no identifier. GitHub counts
 * downloads of release files, so the daily count of this file is how many Clonaar Memory servers were used that
 * day. Administrators can turn it off on the administration page, or with `CLONAAR_UPDATE_CHECK=off`.
 *
 * The same file can carry one announcement from Clonaar Memory's makers. Members see it on
 * their page until they close it. Its links may only lead to the sites in `ANNOUNCEMENT_SITES`, so
 * nobody who gains control of the file can send people anywhere else; turning the check off stops it.
 */
export const LATEST_URL =
  'https://github.com/sowmithreddy-th/clonaar-memory/releases/latest/download/latest.json';

/** A check at most this often: a day. */
export const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;

/**
 * Where an announcement's links may lead, each host written as the SHA-256 of its name: `url` the
 * makers' own site, `android` play.google.com, `ios` apps.apple.com. `siteHash` makes one.
 */
export const ANNOUNCEMENT_SITES: AnnouncementSites = {
  url: [
    '50a456168524f931230ce4de19ed719ecdf3c69c6cf098e8b45a4d5b60b7cd64',
    '6189058f72c462d2e7058ccd98afd82446b264fcc323bd838e1eeaf6e53d9520',
  ],
  android: ['8e08d6d89d17a98111aa2a58b3c467be830d624ed246792d63ba20575a79ea55'],
  ios: ['3bbd7c83445a9c06df0b615ad21407572f4960068bd41cdcc63da3b03961a464'],
};

export interface AnnouncementSites {
  readonly url: readonly string[];
  readonly android: readonly string[];
  readonly ios: readonly string[];
}

/** How a host is written in `ANNOUNCEMENT_SITES`. */
export function siteHash(host: string): string {
  return createHash('sha256').update(host.toLowerCase()).digest('hex');
}

/** One announcement from Clonaar Memory's makers, shown to every member until they close it. */
export interface Announcement {
  /** Changes when the announcement does, so a new one shows again to those who closed the last. */
  readonly id: string;
  readonly text: string;
  /** A web page about it. */
  readonly url: string;
  /** The app on Google Play, shown on Android phones. */
  readonly android?: string | undefined;
  /** The app on the App Store, shown on iPhones and iPads. */
  readonly ios?: string | undefined;
}

const NAMES = {
  off: 'update_check_off',
  announcement: 'update_announcement',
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
  /** The makers' current announcement, while the check is on. */
  readonly announcement?: Announcement | undefined;
}

export interface UpdateCheck {
  /** Starts the day's check if one is due; returns its promise, or undefined when none is due. */
  due(): Promise<void> | undefined;
  status(): UpdateStatus;
  /** Turns the daily check on or off. Returns a problem in words, or undefined. */
  turn(on: boolean): Promise<string | undefined>;
}

export async function createUpdateCheck(options: {
  store: ClonaarMemoryStore;
  /** This server's version. */
  version: string;
  /** `false` when `CLONAAR_UPDATE_CHECK=off`. */
  allowed: boolean;
  fetch?: typeof fetch | undefined;
  now?: () => number;
  url?: string;
  /** For tests: where announcements may link instead of `ANNOUNCEMENT_SITES`. */
  sites?: AnnouncementSites | undefined;
}): Promise<UpdateCheck> {
  const { store, version } = options;
  const now = options.now ?? Date.now;
  const get = options.fetch ?? fetch;
  const saved = await store.getSettings();
  let off = saved[NAMES.off] === 'true';
  let checkedAt = Number(saved[NAMES.checkedAt] ?? 0) || 0;
  let newest = saved[NAMES.newest];
  let url = saved[NAMES.url];
  let announcement = readAnnouncement(parseJson(saved[NAMES.announcement]), options.sites);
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
      const body: unknown = await response.json();
      // Taken down when the file no longer carries one, so an announcement can be withdrawn.
      announcement = readAnnouncement(
        (body as { announcement?: unknown } | null)?.announcement,
        options.sites,
      );
      await store.putSettings({
        [NAMES.announcement]: announcement ? JSON.stringify(announcement) : null,
      });
      const latest = readLatest(body);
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
        announcement: on ? announcement : undefined,
      };
    },
    async turn(value) {
      if (!options.allowed) {
        return 'The check is turned off by CLONAAR_UPDATE_CHECK in the server’s environment; change it there.';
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

function parseJson(value: string | undefined): unknown {
  try {
    return value === undefined ? undefined : JSON.parse(value);
  } catch {
    return undefined;
  }
}

/** A link to one of `sites` (hashed hosts), over https, or undefined. */
function siteLink(value: unknown, sites: readonly string[]): string | undefined {
  if (typeof value !== 'string' || value.length > 500) {
    return undefined;
  }
  try {
    const link = new URL(value);
    return link.protocol === 'https:' && sites.includes(siteHash(link.hostname)) && !link.username
      ? link.href
      : undefined;
  } catch {
    return undefined;
  }
}

/** The announcement in `latest.json`, if it is whole and every link leads where it may. */
export function readAnnouncement(
  value: unknown,
  sites: AnnouncementSites = ANNOUNCEMENT_SITES,
): Announcement | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const { id, text, url, android, ios } = value as Record<string, unknown>;
  const page = siteLink(url, sites.url);
  if (
    typeof id !== 'string' ||
    !/^[a-z0-9-]{1,64}$/.test(id) ||
    typeof text !== 'string' ||
    text.trim() === '' ||
    text.length > 300 ||
    !page
  ) {
    return undefined;
  }
  // A store link that is there but leads elsewhere spoils the whole announcement, not just itself.
  const googlePlay = android === undefined ? undefined : siteLink(android, sites.android);
  const appStore = ios === undefined ? undefined : siteLink(ios, sites.ios);
  if ((android !== undefined && !googlePlay) || (ios !== undefined && !appStore)) {
    return undefined;
  }
  return {
    id,
    text: text.trim(),
    url: page,
    ...(googlePlay ? { android: googlePlay } : {}),
    ...(appStore ? { ios: appStore } : {}),
  };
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
