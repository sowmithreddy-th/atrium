import type { ClientBook, Network, PersonId, Photo } from '@atrium-memory/core';

/**
 * This server is one person's home, on a service that keeps each person's account and memories in
 * their own place and lets them share through groups (the hosted service in packages/cloudflare).
 * The service's own pages sign people up and in and keep the groups; the home keeps everything that
 * is the person's own: their memories, their lock, their assistants and their blocks. Nobody else
 * is a member here: the people they share with are cards (`Member.elsewhere`).
 */
export interface HomeHosting {
  /** The service's name, as its pages show it. */
  readonly service: string;
  /** Whose home this is: the username, which every secret the home gives out names. */
  readonly username: string;
  readonly network: Network;
  /** Where assistants that registered themselves are kept: one place for every home. */
  readonly clients: ClientBook;
  /** The groups the person is in, and what they can do in them. */
  readonly groups: HomeGroups;
  /** Another person's photo, while the two share a group; undefined otherwise. */
  photoOf(person: PersonId): Promise<Photo | undefined>;
  /** The versions of the photos of everyone the person shares a group with. */
  photoVersions(): Promise<ReadonlyMap<PersonId, string>>;
  /**
   * How many shared memories of each person in the person's groups they may read now, by id; a
   * person who shares none with them now is left out. Optional: a home without it shows no counts.
   */
  sharedCounts?(): Promise<ReadonlyMap<PersonId, number>>;
  /**
   * Deletes the home for good, when its person asks: they leave every group, their cards elsewhere
   * go, and everything kept here is wiped. Their username is never given to anyone else.
   */
  deleteHome(): Promise<void>;
  /** The service's own pages the home sends people to. */
  readonly links: HomeLinks;
}

/** A group as the list of the person's groups shows it. */
export interface GroupSummary {
  /** Its name, in its address (`/g/<name>`); never given to another group. */
  readonly name: string;
  /** What its people call it, such as "The Sharmas". */
  readonly title: string;
  readonly members: number;
  /** Whether the person shares with this group. */
  readonly shares: boolean;
  readonly admin: boolean;
  /** Whether they own it: no other administrator can remove them, and only they can end it. */
  readonly owner?: boolean;
}

/** Someone in a group, as its members see them: never whether they share, which is their own. */
export interface GroupMember {
  readonly username: string;
  readonly name: string;
  readonly admin: boolean;
  readonly owner?: boolean;
  readonly joinedAt: Date;
}

/** One group, as one of its members sees it. */
export interface GroupView extends GroupSummary {
  readonly createdAt: Date;
  /** Everyone in it, the person too, longest-standing first. */
  readonly people: readonly GroupMember[];
  /** For an administrator: people taken out, whom the link does not let back in. */
  readonly removed?: readonly { readonly username: string; readonly name: string }[];
}

/** An invitation into a group, as the person opening it sees it before they join. */
export interface GroupInvitation {
  readonly name: string;
  readonly title: string;
  /** Who is in it now: the people who would see what the person has shared. */
  readonly people: readonly string[];
  /** Already a member, so there is nothing to join. */
  readonly member: boolean;
  /** Taken out by an administrator: the link does not let them back in. */
  readonly removed?: boolean;
}

/** A group's invitation link: one for everyone, so a whole family is invited with one message. */
export interface GroupLink {
  readonly secret: string;
  readonly expiresAt: Date;
}

/**
 * What went wrong with a group, by a word: `taken` (the name was had before), `name` (not a
 * name a group can have), `gone` (the group, the invitation or the person is no longer there),
 * `admin` (only its administrators can), `full` (it has as many people as a group can),
 * `removed` (an administrator took them out, and has not let them back in),
 * `busy` (it could not be reached; nothing changed).
 */
export type GroupProblem =
  | 'taken'
  | 'name'
  | 'gone'
  | 'admin'
  | 'owner'
  | 'full'
  | 'removed'
  | 'busy';

/**
 * The person's groups, kept by the service. Each acts as the home's own person; the service checks
 * every rule (members only, administrators only, a link that works) in the group's own place.
 */
export interface HomeGroups {
  /** The groups the person is in now. */
  list(): Promise<readonly GroupSummary[]>;
  /** One group the person is in, or undefined. */
  view(name: string): Promise<GroupView | undefined>;
  /** Starts a group with the person as its administrator. */
  start(name: string, title: string): Promise<GroupProblem | undefined>;
  /** The group's invitation link, which anyone in it may send; it works for 7 days. */
  invite(name: string): Promise<GroupLink | GroupProblem>;
  /** For an administrator: a new invitation link, which ends the old one. */
  newLink(name: string): Promise<GroupLink | GroupProblem>;
  /** What an invitation leads to, while it can still be used. */
  invitation(name: string, token: string): Promise<GroupInvitation | undefined>;
  /** Joins with an invitation, sharing with the group or not. */
  join(name: string, token: string, shares: boolean): Promise<GroupProblem | undefined>;
  /** Turns sharing with the group on or off. */
  share(name: string, on: boolean): Promise<GroupProblem | undefined>;
  /** Leaves the group. Nothing of the person's is deleted. */
  leave(name: string): Promise<GroupProblem | undefined>;
  /** For an administrator: takes someone else out of the group. */
  remove(name: string, username: string): Promise<GroupProblem | undefined>;
  /** For an administrator: lets someone they took out join again with the link. */
  letBack(name: string, username: string): Promise<GroupProblem | undefined>;
  /** For an administrator: makes someone else an administrator too. */
  makeAdmin(name: string, username: string): Promise<GroupProblem | undefined>;
  /** For an administrator: someone else stops being one. Never yourself: you leave instead. */
  dismissAdmin(name: string, username: string): Promise<GroupProblem | undefined>;
  /** For an administrator: what the group is called. */
  rename(name: string, title: string): Promise<GroupProblem | undefined>;
  /** For an administrator: ends the group for everyone. Nobody's memories are deleted. */
  end(name: string): Promise<GroupProblem | undefined>;
}

export interface HomeLinks {
  /** The service's front page. */
  readonly front: string;
  /** The sign-in page, returning to `next` (a path here); `problem` names what went wrong. */
  signIn(next: string, problem?: { error: string; username?: string }): string;
  /** The sign-up page, returning to `next` (a path here) once the account is made. */
  signUpFor(next: string): string;
  /** The sign-up page, after a problem. */
  signUp(problem: { error: string; username?: string; name?: string; next?: string }): string;
  /** The forgotten-password page, after a problem. */
  forgot(problem: { error: string; username?: string }): string;
  /** The person's groups. */
  readonly groups: string;
  /** One group's page. */
  group(name: string): string;
}
