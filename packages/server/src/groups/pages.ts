import type { GroupInvitation, GroupProblem, GroupSummary, GroupView } from '../home.js';
import { escapeHtml, type Page, renderPage } from '../html.js';
import { action, avatar, banner, confirmed, copyBox, day, formToken, STYLE } from '../web/ui.js';

/**
 * The pages of a person's groups, in their home (see home.ts): their list of groups, one group,
 * and an invitation. A group is only a list of people; what each person shares stays in their
 * own home, so nothing here deletes anyone's memories.
 */

/** How many memories, as short as a tab: "Memories (6)". */
const memories = (n: number) => `Memories (${n.toLocaleString('en-US')})`;

export const GROUP_NOTICES = {
  started:
    'Your group is started. Send its link to everyone you want in it: one message to the family chat is enough.',
  'new-link': 'Here is a new link. The old one no longer works.',
  joined: 'You are in. They can now see what you share with them, and you can see what they share.',
  'sharing-on': 'You share with this group now.',
  'sharing-off': 'You no longer share with this group. You still see what they share.',
  left: 'You left the group. Your memories are all still yours.',
  removed: 'Done. They are no longer in this group, and its link will not let them back in.',
  'admin-made': 'Done. They are an administrator of this group too.',
  'admin-dismissed': 'Done. They are no longer an administrator. They are still in the group.',
  withheld:
    'Done. They see nothing you share now, in this group or any other, until you share with them again. They are not told.',
  'shared-again': 'You share with them again, as with everyone else in your groups.',
  'let-back': 'Done. They can join again with the link.',
  renamed: 'Saved.',
  ended: 'The group is ended. Nobody’s memories were deleted.',
} as const;

export type GroupNotice = keyof typeof GROUP_NOTICES;

export const GROUP_PROBLEMS: Record<GroupProblem | 'expired' | 'title', string> = {
  taken: 'That address is taken. Choose another.',
  name: 'Use lowercase letters, numbers and dashes for the address, up to 63, starting and ending with a letter or number.',
  gone: 'That is no longer there. The group may have ended, or the person may have left.',
  admin: 'Only the group’s administrators can do that.',
  owner:
    'Only the group’s owner can do that, and nobody can remove the owner or dismiss them as an administrator.',
  full: 'This group already has as many people as a group can have.',
  removed: 'You were taken out of this group, so its link does not let you back in.',
  busy: 'The group could not be reached, so nothing was changed. Please try again.',
  expired: 'This page was open too long, or came from somewhere else. Please try again.',
  title: 'Give the group a name of 1 to 100 characters.',
};

const GROUP_STYLE = `
  .meta.amount { display: block; }
  .group-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
  .group-list a { display: block; padding: 12px 16px; border: 1px solid var(--line); border-radius: 10px; text-decoration: none; color: inherit; }
  .group-list a strong { color: var(--accent); }
  .group-list .meta { display: block; }
  label.choice { display: flex; gap: 10px; align-items: flex-start; font-weight: 400; cursor: pointer; padding: 6px 0; }
  label.choice input { width: 20px; height: 20px; margin-top: 2px; flex-shrink: 0; accent-color: var(--accent); }
  label.choice > span { display: grid; }
  .address { display: flex; align-items: center; gap: 6px; }
  .address span { color: var(--muted); white-space: nowrap; }
  .address input { flex: 1; min-width: 0; }
  .back { display: inline-block; margin-bottom: 8px; font-weight: 600; text-decoration: none; }
  header h1 { margin: 0 0 2px; }
`;

function status(notice: string | undefined, problem: string | undefined): string {
  if (notice && notice in GROUP_NOTICES) {
    return banner({ text: GROUP_NOTICES[notice as GroupNotice] });
  }
  if (problem && problem in GROUP_PROBLEMS) {
    return banner({ text: GROUP_PROBLEMS[problem as keyof typeof GROUP_PROBLEMS], alert: true });
  }
  return '';
}

function people(count: number): string {
  return count === 1 ? '1 person' : `${count} people`;
}

/** The list of the person's groups, and starting one. */
export function groupsPage(input: {
  form: string;
  groups: readonly GroupSummary[];
  notice?: string | undefined;
  problem?: string | undefined;
  /** What was typed, after a problem. */
  title?: string | undefined;
  name?: string | undefined;
}): Page {
  const list =
    input.groups.length > 0
      ? `<ul class="group-list">${input.groups
          .map(
            (group) =>
              `<li><a href="/g/${encodeURIComponent(group.name)}"><strong>${escapeHtml(group.title)}</strong>${group.owner ? '<span class="badge">Owner</span>' : group.admin ? '<span class="badge">Admin</span>' : ''}<span class="meta">${people(group.members)} · ${group.shares ? 'You share with them' : 'You don’t share with them'}</span></a></li>`,
          )
          .join('')}</ul>`
      : '<p class="empty">You are in no groups yet. Start one below, or open an invitation link someone sent you.</p>';
  return renderPage({
    title: 'Your groups',
    style: STYLE + GROUP_STYLE,
    formsStayHere: true,
    body: `<main class="page">
<header><div><h1>Your groups</h1><p><a href="/account">Back to your page</a></p></div></header>
${status(input.notice, input.problem)}
<section aria-labelledby="list">
  <h2 id="list" class="visually-hidden">Your groups</h2>
  <p>Everyone in a group sees what the others share with it, and their assistants can ask about them. Your memories are yours: leaving a group, or a group ending, never deletes them.</p>
  ${list}
</section>
<section aria-labelledby="start">
  <h2 id="start">Start a group</h2>
  <p>For your family, your friends, a team: one for each set of people. You can be in as many as you like.</p>
  <form method="post" action="/groups" class="stack">
    ${formToken(input.form)}
    <div>
      <label for="title">Its name</label>
      <input id="title" name="title" required maxlength="100" placeholder="The Sharmas" value="${escapeHtml(input.title ?? '')}">
    </div>
    <details class="more"${input.name ? ' open' : ''}><summary>Choose its web address</summary>
    <div>
      <label for="name">Its address</label>
      <div class="address"><span>/g/</span><input id="name" name="name" maxlength="63" pattern="[a-z0-9]([a-z0-9-]*[a-z0-9])?" placeholder="sharmas" autocapitalize="none" spellcheck="false" value="${escapeHtml(input.name ?? '')}"></div>
      <p class="hint">The end of the group’s link. Left empty, it is made from the name. Lowercase letters, numbers and dashes; it can’t be changed later.</p>
    </div>
    </details>
    <div><button type="submit" class="primary">Start the group</button></div>
  </form>
</section>
</main>`,
  });
}

/** One group, for one of its members. */
export function groupPage(input: {
  form: string;
  group: GroupView;
  username: string;
  /** Photo versions by person id, when photos are on; everyone else gets the first letter. */
  photos?: ReadonlyMap<string, string> | undefined;
  /** A username's person id, for its photo. */
  personId?: ((username: string) => string) | undefined;
  /** Usernames the person does not share with; undefined where that cannot be chosen. */
  /** How much each person shares with the reader, by id (missing: none now), and the reader with the group. */
  counts?: { others: ReadonlyMap<string, number>; mine: number } | undefined;
  withheld?: ReadonlySet<string> | undefined;
  /** The group's invitation link, for everyone in it; undefined when it could not be had. */
  invite?: { url: string; expiresAt: Date } | undefined;
  notice?: string | undefined;
  problem?: string | undefined;
}): Page {
  const { form, group } = input;
  const base = `/g/${encodeURIComponent(group.name)}`;
  const rows = group.people.map((person) => {
    const you = person.username === input.username;
    const fields = { person: person.username };
    // Choices about someone else, in one "⋯" menu, as WhatsApp's group info has: for anyone, not
    // sharing with them (in every group, silently); for an administrator, running the group. The
    // owner's row has no administrator's choices: nobody can remove them or dismiss them.
    const held = input.withheld?.has(person.username) ?? false;
    const first = person.name.split(' ')[0] || person.name;
    const own = input.withheld
      ? held
        ? action(form, `${base}/share-again`, `Share with ${first} again`, { fields })
        : confirmed(
            form,
            `${base}/withhold`,
            `Stop sharing with ${first}`,
            `Stop sharing with ${first}`,
            {
              fields,
              plain: true,
              question: `Stop sharing with ${person.name}? They stop seeing everything you share, in this group and any other, until you share with them again. They are not told, and you still see what they share.`,
            },
          )
      : '';
    const run =
      group.admin && !person.owner
        ? `${
            person.admin
              ? action(form, `${base}/admins/dismiss`, 'Dismiss as admin', { fields })
              : action(form, `${base}/admins`, 'Make admin', { fields })
          }${confirmed(form, `${base}/remove`, 'Remove from the group', 'Remove from the group', {
            fields,
            question: `Take ${person.name} out of ${group.title}? They stop seeing what the group shares, and the group stops seeing theirs. Nobody’s memories are deleted.`,
          })}`
        : '';
    const menu =
      !you && (own || run)
        ? `<span class="row-actions"><details class="person-more"><summary class="plain" aria-label="More for ${escapeHtml(person.name)}" title="More">⋯</summary><div class="menu">${own}${run}</div></details></span>`
        : '';
    const id = input.personId?.(person.username) ?? person.username;
    // How much they share with the reader, as Clonaar's cast list says "12 things shared"; someone
    // who shares nothing with them now is drawn faint, for any reason alike, never saying which.
    const counts = input.counts;
    const shared = counts
      ? you
        ? group.shares
          ? counts.mine
          : undefined
        : counts.others.get(id)
      : undefined;
    const quiet = counts !== undefined && shared === undefined;
    const amount = !counts
      ? ''
      : you
        ? group.shares
          ? memories(counts.mine)
          : 'Not sharing with this group'
        : shared === undefined
          ? 'Not sharing now'
          : memories(shared);
    // One small control ("⋯") stays beside the name on a phone, where its menu has room to open.
    return `<li class="keep-row${quiet ? ' quiet' : ''}"><span class="who">${avatar(id, person.name, input.photos)}<span class="item-text"><strong>${escapeHtml(person.name)}</strong>${you ? ' (you)' : ''}${person.owner ? '<span class="badge">Owner</span>' : person.admin ? '<span class="badge">Admin</span>' : ''}<span class="meta">${escapeHtml(person.username)} · joined ${day(person.joinedAt)}${held ? ' · <strong>You don’t share with them</strong>' : ''}</span>${amount ? `<span class="meta amount">${amount}</span>` : ''}</span></span>${menu}</li>`;
  });
  const invite = `<section aria-labelledby="invite">
  <h2 id="invite">Invite people</h2>
  ${
    input.invite
      ? `${copyBox('invite-link', 'Send this link to everyone you want in the group', input.invite.url, { share: `Join ${group.title} on Atrium:` })}
  <p class="hint">Anyone with it can join until ${day(input.invite.expiresAt)}, so send it only to people you want in the group. They make an account first if they have none.</p>
  ${
    group.admin
      ? `<p class="hint">Sent it to the wrong person, or it was passed on? Reset it: the old link stops working at once, and everyone already in stays in.</p>
  ${confirmed(form, `${base}/invite`, 'Reset link', 'Reset link', {
    plain: true,
    question:
      'Reset the link? The old one stops working at once, so anyone who has it but has not joined cannot join with it. Everyone already in the group stays in.',
  })}`
      : ''
  }`
      : '<p>The link could not be loaded just now. Reload the page to try again.</p>'
  }
</section>`;
  const owner = group.people.find((person) => person.owner);
  // Who takes over if the owner leaves: the administrator in longest, else whoever is in longest.
  const others = group.people.filter((person) => person.username !== input.username);
  const heir = others.find((person) => person.admin) ?? others[0];
  // Just started, with nobody else in it yet: inviting is the one thing to do.
  const alone = group.members === 1;
  const manage = group.admin
    ? `<section aria-labelledby="manage">
  <h2 id="manage">Manage the group</h2>
  <form method="post" action="${base}/rename" class="inline">
    ${formToken(form)}
    <input name="title" aria-label="The group’s name" required maxlength="100" value="${escapeHtml(group.title)}">
    <button type="submit">Save name</button>
  </form>
  ${
    group.owner
      ? `<p class="hint">Ending the group takes everyone out of it, for good. Each person keeps all their memories.</p>
  ${confirmed(form, `${base}/end`, 'End the group', 'End it for everyone', {
    question: `End ${group.title} for everyone? Nobody’s memories are deleted; they just stop seeing each other’s here.`,
  })}`
      : `<p class="hint">Only ${escapeHtml(owner?.name ?? 'the owner')}, who owns the group, can end it. Nobody can remove the owner or dismiss them as an administrator.</p>`
  }
</section>`
    : '';
  return renderPage({
    title: group.title,
    style: STYLE + GROUP_STYLE,
    formsStayHere: true,
    body: `<main class="page">
<header><div><a class="back" href="/groups">← Your groups</a><h1>${escapeHtml(group.title)}</h1><p class="meta">${people(group.members)}</p></div></header>
${status(input.notice, input.problem)}
${alone ? invite : ''}
<section aria-labelledby="sharing">
  <h2 id="sharing">What you share with this group</h2>
  ${
    group.shares
      ? `<p><strong>You share with this group.</strong> Everyone in it sees the memories you share, except ones you chose for other groups only. You choose that for each memory on <a href="/account#memories">your page</a>.</p>
  ${action(form, `${base}/sharing`, 'Stop sharing with this group', { fields: { on: 'off' } })}`
      : `<p><strong>You don’t share with this group.</strong> They see nothing of yours. You still see what they share.</p>
  ${action(form, `${base}/sharing`, 'Share with this group', { fields: { on: 'on' } })}`
  }
</section>
<section aria-labelledby="people" data-swap="people">
  <h2 id="people">People</h2>
  <ul class="items">${rows.join('')}</ul>
  ${
    group.removed && group.removed.length > 0
      ? `<h3>Taken out</h3>
  <p class="hint">The link does not let them back in.</p>
  <ul class="items">${group.removed
    .map(
      (gone) =>
        `<li class="keep-row"><span class="who">${avatar(input.personId?.(gone.username) ?? gone.username, gone.name, input.photos)}<span class="item-text"><strong>${escapeHtml(gone.name)}</strong><span class="meta">${escapeHtml(gone.username)}</span></span></span><span class="row-actions">${action(form, `${base}/let-back`, 'Let back in', { fields: { person: gone.username } })}</span></li>`,
    )
    .join('')}</ul>`
      : ''
  }
</section>
${alone ? '' : invite}
${manage}
<section aria-labelledby="leave">
  <h2 id="leave">Leave</h2>
  <p>They stop seeing what you share, and you stop seeing theirs. Your memories stay yours. To come back, ask someone in it for the link.</p>${
    group.owner && heir
      ? `\n  <p>You own this group. If you leave, ${escapeHtml(heir.name)} becomes its owner.</p>`
      : ''
  }
  ${confirmed(form, `${base}/leave`, 'Leave the group', 'Leave it', {
    question: `Leave ${group.title}? Your memories stay yours.`,
  })}
</section>
<p class="hint">Started ${day(group.createdAt)}.</p>
</main>`,
  });
}

/** An invitation, before joining: who is in the group, and whether to share with them. */
export function joinGroupPage(input: {
  form: string;
  invitation: GroupInvitation;
  token: string;
  problem?: string | undefined;
}): Page {
  const { invitation } = input;
  const names = invitation.people;
  const who =
    names.length === 0
      ? 'Nobody is in it yet.'
      : `${people(names.length)} ${names.length === 1 ? 'is' : 'are'} in it: ${names.map(escapeHtml).join(', ')}.`;
  return renderPage({
    title: `Join ${invitation.title}`,
    style: STYLE + GROUP_STYLE,
    formsStayHere: true,
    body: `<main class="page narrow"><section>
<h1>Join ${escapeHtml(invitation.title)}</h1>
${status(undefined, input.problem)}
<p>${who}</p>
<form method="post" action="/g/${encodeURIComponent(invitation.name)}/join" class="stack">
  ${formToken(input.form)}
  <input type="hidden" name="invite" value="${escapeHtml(input.token)}">
  <label class="choice"><input type="checkbox" name="share" value="on" checked><span><strong>Share with them</strong><span class="meta">${names.length === 0 ? 'The people who join' : names.length === 1 ? 'They' : `These ${names.length} people`} will see the memories you have already shared, and the ones you share from now on, except ones you keep for other groups. Your private memories are never shown. You can turn this off any time.</span></span></label>
  <div><button type="submit" class="primary">Join</button></div>
</form>
<p><a href="/account">Not now</a></p>
</section></main>`,
  });
}

/** An invitation that cannot be used, or a group the person is not in. */
export function groupGonePage(input: { title: string; text: string }): Page {
  return renderPage({
    title: input.title,
    style: STYLE,
    body: `<main class="page narrow"><section>
<h1>${escapeHtml(input.title)}</h1>
<p>${escapeHtml(input.text)}</p>
<p><a class="button primary" href="/groups">Your groups</a></p>
</section></main>`,
  });
}
