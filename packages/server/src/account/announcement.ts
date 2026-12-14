import { escapeHtml } from '../html.js';
import type { Announcement } from '../updates.js';
import { action } from '../web/ui.js';

/** Which app store, if any, fits the phone a page was opened on. */
export type Device = 'android' | 'ios' | 'other';

/** Read from the browser's user agent; a tablet or computer is `other`. */
export function deviceOf(userAgent: string | undefined): Device {
  if (!userAgent) {
    return 'other';
  }
  if (/Android/i.test(userAgent)) {
    return 'android';
  }
  return /iPhone|iPad|iPod/i.test(userAgent) ? 'ios' : 'other';
}

const link = (href: string, label: string, primary: boolean) =>
  `<a class="button${primary ? ' primary' : ''}" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;

/**
 * The makers' announcement on a member's page, until they close it. On a phone, the button leads to
 * that phone's app store; elsewhere, to the web page, with both stores beside it. The links open
 * without telling the site which Clonaar Memory they came from.
 */
export function announcementCard(form: string, announcement: Announcement, device: Device): string {
  const store =
    device === 'android' && announcement.android
      ? link(announcement.android, 'Get it on Google Play', true)
      : device === 'ios' && announcement.ios
        ? link(announcement.ios, 'Download on the App Store', true)
        : undefined;
  const links = store
    ? [store, link(announcement.url, 'Learn more', false)]
    : [
        link(announcement.url, 'Learn more', true),
        ...(announcement.android ? [link(announcement.android, 'Google Play', false)] : []),
        ...(announcement.ios ? [link(announcement.ios, 'App Store', false)] : []),
      ];
  return `<aside class="notice announcement" aria-label="From the makers of Clonaar Memory">
  <p class="meta">From the makers of Clonaar Memory</p>
  <p>${escapeHtml(announcement.text)}</p>
  <div class="row-actions">${links.join('')}${action(form, '/account/announcement/close', 'Close', { fields: { announcement: announcement.id } })}</div>
</aside>`;
}

export const ANNOUNCEMENT_STYLE = `
  .announcement p { margin: 0 0 8px; }
  .announcement .row-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .announcement a.button { display: inline-block; padding: 6px 14px; border-radius: 8px; border: 1px solid var(--line); color: var(--ink); text-decoration: none; }
  .announcement a.button.primary { background: var(--accent); border-color: var(--accent); color: var(--panel); }
`;
