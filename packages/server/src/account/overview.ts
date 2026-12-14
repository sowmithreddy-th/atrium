import type { Access, Connection, Memory, Readers } from '@clonaar/core';
import { escapeHtml } from '../html.js';
import { action, formToken } from '../web/ui.js';

/**
 * The top of the member's page: the getting-started steps while they matter, a row of numbers
 * that say where things stand, and links to each part of the page. Plain links and forms, so the
 * page still runs no scripts.
 */

export interface OverviewInput {
  readonly form: string;
  readonly memories: readonly Memory[];
  readonly access: {
    readonly viewers: readonly Access[];
    readonly requests: readonly Access[];
    readonly reading: readonly Access[];
    readonly pending: readonly Access[];
  };
  /** Who may read the member's shared memories. */
  readonly readers: Readers;
  /** How many members may read them. */
  readonly readerCount: number;
  readonly connections: readonly Connection[];
  readonly keys: number;
  /** Questions about the member answered from what they share, lately. */
  readonly answered: number;
  /** For an administrator: how many people the server has, counting them. */
  readonly members?: number | undefined;
  readonly guideHidden: boolean;
  /**
   * Whether this browser can make the member's recovery key, and whether they have one. Absent
   * when it does not apply (no lock yet, or a browser that cannot open it).
   */
  readonly recoveryKey?: { readonly made: boolean } | undefined;
  /**
   * In a home (see home.ts): the person's groups, with how many people each has, and their name,
   * for a first group made with one press.
   */
  readonly home?:
    | {
        readonly groups: readonly { readonly name: string; readonly members?: number }[];
        readonly name: string;
      }
    | undefined;
}

interface Step {
  readonly done: boolean;
  readonly title: string;
  readonly detail: string;
  readonly href: string;
  readonly cta: string;
  /** The step is a press that does something here, sent to this path, not a link. */
  readonly post?: string;
  /** What the press sends besides the form token. */
  readonly fields?: Readonly<Record<string, string>>;
}

/**
 * Inviting people, in a home: one press makes a first group, named for the person, and opens it
 * with its link; someone already in a group with others has done it.
 */
function homeInvite(home: NonNullable<OverviewInput['home']>): Step {
  const withOthers = home.groups.some((group) => (group.members ?? 1) > 1);
  const first = home.groups[0];
  const detail =
    'One link for everyone: send it to your family chat. Once they join, your assistants can ask about each other.';
  return first
    ? {
        done: withOthers,
        title: 'Invite your family or friends',
        detail,
        href: `/g/${encodeURIComponent(first.name)}#invite`,
        cta: 'Get the link',
      }
    : {
        done: false,
        title: 'Invite your family or friends',
        detail,
        href: '/groups',
        cta: 'Get the link',
        post: '/groups',
        // The first name alone: "Asha’s family and friends", not "Asha Rao’s …".
        fields: { title: `${home.name.trim().split(/\s+/)[0] || home.name}’s family and friends` },
      };
}

function steps(input: OverviewInput): Step[] {
  const invite: Step[] = input.home
    ? [homeInvite(input.home)]
    : input.members === undefined
      ? []
      : [
          {
            done: input.members > 1,
            title: 'Invite your people',
            detail: 'Add someone on the administration page and send them their link.',
            href: '/admin#invite',
            cta: 'Invite someone',
          },
        ];
  const recovery: Step[] = input.recoveryKey
    ? [
        {
          done: input.recoveryKey.made,
          title: 'Make your recovery key',
          detail:
            'Your private memories are locked with your password. If you ever forget it, this key is the only way to open them again.',
          href: '#recovery-key',
          cta: 'Make my recovery key',
          post: '/account/recovery-key',
        },
      ]
    : [];
  // In a home, inviting comes first: everything else is worth more once someone is there.
  return [
    ...(input.home ? invite : []),
    ...recovery,
    ...(input.home ? [] : invite),
    {
      done: input.connections.length > 0 || input.keys > 0,
      title: 'Connect your assistant',
      detail: 'ChatGPT, Claude, Gemini and others then save to Clonaar Memory as you talk.',
      href: '#assistants',
      cta: 'Choose your assistant',
    },
    {
      done: input.memories.length > 0,
      title: 'Add a few facts about yourself',
      detail:
        'Tell your assistant, or type them here. Clonaar Memory decides which are safe to share.',
      href: '#add',
      cta: 'Add facts',
    },
  ];
}

/**
 * Whether the getting-started steps are on the page: until the member hides them. Once every step
 * is done they become one line about what to try next, so they never vanish without a word.
 */
export function guideShowing(input: OverviewInput): boolean {
  return !input.guideHidden;
}

function guide(input: OverviewInput): string {
  if (!guideShowing(input)) {
    return '';
  }
  const list = steps(input);
  if (list.every((step) => step.done)) {
    return `<section class="guide" aria-labelledby="start">
  <div class="guide-head"><h2 id="start">You are set up</h2><span class="meta">${list.length} of ${list.length} done</span></div>
  <p>Now try it: ask your assistant about someone here, such as “What could I get my sister for her birthday?” It answers from what they chose to share. And keep telling it about yourself, so the people who ask about you get a real answer.</p>
  <div class="guide-hide">${action(input.form, '/account/guide/hide', 'Hide this')}</div>
</section>`;
  }
  const done = list.filter((step) => step.done).length;
  const go = (step: Step) =>
    step.post
      ? `<form method="post" action="${step.post}" class="step-post">${formToken(input.form)}${Object.entries(
          step.fields ?? {},
        )
          .map(
            ([name, value]) =>
              `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
          )
          .join('')}<button type="submit" class="step-go">${step.cta}</button></form>`
      : `<a class="step-go" href="${step.href}">${step.cta}</a>`;
  const items = list
    .map(
      (step, index) =>
        `<li class="${step.done ? 'done' : ''}"><span class="step-mark" aria-hidden="true">${step.done ? '✓' : index + 1}</span><span class="step-text"><strong>${step.title}</strong><span class="meta">${step.done ? 'Done.' : step.detail}</span></span>${step.done ? '<span class="visually-hidden">Done</span>' : go(step)}</li>`,
    )
    .join('');
  return `<section class="guide" aria-labelledby="start">
  <div class="guide-head"><h2 id="start">Get started</h2><span class="meta">${done} of ${list.length} done</span></div>
  <ol class="guide-steps">${items}</ol>
  <div class="guide-hide">${action(input.form, '/account/guide/hide', 'Hide these steps')}</div>
</section>`;
}

function tile(href: string, value: string, label: string, detail: string, alert = false): string {
  return `<a class="tile${alert ? ' alert-tile' : ''}" href="${href}"><span class="tile-value">${value}</span><span class="tile-label">${label}</span><span class="tile-detail">${detail}</span></a>`;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function tiles(input: OverviewInput): string {
  const shared = input.memories.filter((memory) => memory.placement === 'shared').length;
  const kept = input.memories.length - shared;
  const asking = input.readers === 'approved' ? input.access.requests.length : 0;
  const readers = input.readerCount;
  const assistants = input.connections.length;
  const answered = input.answered;
  return `<div class="tiles" data-swap="tiles">
  ${tile('#memories', String(input.memories.length), input.memories.length === 1 ? 'Memory' : 'Memories', `${shared} shared · ${kept} private`)}
  ${
    asking > 0
      ? tile(
          '#people',
          String(asking),
          asking === 1 ? 'Person asking' : 'People asking',
          'to read what you share',
          true,
        )
      : tile(
          '#people',
          String(readers),
          readers === 1 ? 'Reader' : 'Readers',
          'can read what you share',
        )
  }
  ${tile('#assistants', String(assistants), assistants === 1 ? 'Assistant' : 'Assistants', assistants > 0 ? 'connected by signing in' : input.keys > 0 ? count(input.keys, 'access key made', 'access keys made') : 'none connected yet')}
  ${tile('#reads', String(answered), answered === 1 ? 'Question answered' : 'Questions answered', 'from what you share, last 30 days')}
</div>`;
}

const SECTIONS: readonly (readonly [string, string])[] = [
  ['assistants', 'Assistants'],
  ['add', 'Add'],
  ['questions', 'Questions'],
  ['memories', 'Memories'],
  ['people', 'People'],
  ['reads', 'Asked about you'],
  // Your name, password, blocked people and deleting the account: one place, as an app's settings.
  ['name', 'Settings'],
];

export function overview(input: OverviewInput): string {
  return `${guide(input)}
${tiles(input)}
<nav class="jump" aria-label="Parts of this page">${SECTIONS.map(([id, label]) => `<a href="#${id}">${label}</a>`).join('')}</nav>`;
}

export const OVERVIEW_STYLE = `
  html { scroll-behavior: smooth; scroll-padding-top: 64px; }
  @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
  .guide { border-color: var(--accent); }
  .guide-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
  .guide-head .meta { display: inline; }
  ol.guide-steps { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 10px; }
  ol.guide-steps li { display: flex; align-items: center; gap: 12px; }
  .step-mark { flex-shrink: 0; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-size: 14px; font-weight: 700; border: 2px solid var(--accent); color: var(--accent); }
  li.done .step-mark { background: var(--accent); color: var(--panel); }
  li.done .step-text strong { color: var(--muted); font-weight: 600; }
  .step-text { flex: 1; min-width: 0; }
  .step-go { flex-shrink: 0; font-weight: 600; font-size: 14px; text-decoration: none; padding: 6px 12px; border: 1px solid var(--accent); border-radius: 8px; }
  .step-post { flex-shrink: 0; }
  button.step-go { color: var(--accent); background: transparent; line-height: inherit; }
  .guide-hide { margin-top: 2px; }
  .guide-hide button { padding: 10px 0; border: 0; font-size: 14px; font-weight: 500; color: var(--muted); text-decoration: underline; }
  .tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 12px; }
  .tile { display: grid; align-content: start; gap: 2px; padding: 14px 16px; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; color: inherit; text-decoration: none; }
  .tile:hover { border-color: var(--accent); }
  .tile-value { font-size: 26px; font-weight: 700; line-height: 1.1; }
  .tile-label { font-weight: 600; font-size: 14px; }
  .tile-detail { font-size: 13px; color: var(--muted); }
  .alert-tile { border-color: var(--accent); }
  .alert-tile .tile-value { color: var(--accent); }
  nav.jump { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: nowrap; gap: 4px; overflow-x: auto; margin: 0 -4px 16px; padding: 8px 4px; background: var(--ground); scrollbar-width: none; }
  nav.jump a { flex-shrink: 0; border: 0; padding: 6px 10px; font-size: 14px; font-weight: 600; color: var(--muted); border-radius: 8px; text-decoration: none; }
  nav.jump a:hover { color: var(--ink); background: var(--panel); }
  /* The part of the page being read (page script), so the bar says where you are. */
  nav.jump a[aria-current] { color: var(--ink); background: var(--panel); box-shadow: inset 0 -2px 0 var(--accent); }
  /* More to the right: the last words fade, so the bar reads as one that scrolls. */
  /* Drawn over the bar, not cut out of it, so nothing behind the bar shows through. */
  nav.jump::after { content: ''; position: sticky; right: -4px; flex: 0 0 40px; margin-left: -40px; background: linear-gradient(to right, transparent, var(--ground) 80%); pointer-events: none; opacity: 0; transition: opacity .15s; }
  nav.jump.more-right::after { opacity: 1; }
  @media (max-width: 560px) { .tiles { grid-template-columns: 1fr 1fr; } ol.guide-steps li { flex-wrap: wrap; } .step-text { flex-basis: calc(100% - 40px); } .step-go, .step-post { margin-left: 40px; } .step-post .step-go { margin-left: 0; } }
`;
