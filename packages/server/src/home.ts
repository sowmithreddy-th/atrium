import type { ClientBook, Network, PersonId, Photo } from '@atrium-ai/core';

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
  /** The groups the person is in now, for choosing who sees a memory. */
  groups(): Promise<ReadonlyArray<{ readonly name: string; readonly title: string }>>;
  /** Another person's photo, while the two share a group; undefined otherwise. */
  photoOf(person: PersonId): Promise<Photo | undefined>;
  /** The versions of the photos of everyone the person shares a group with. */
  photoVersions(): Promise<ReadonlyMap<PersonId, string>>;
  /**
   * Deletes the home for good, when its person asks: they leave every group, their cards elsewhere
   * go, and everything kept here is wiped. Their username is never given to anyone else.
   */
  deleteHome(): Promise<void>;
  /** The service's own pages the home sends people to. */
  readonly links: HomeLinks;
}

export interface HomeLinks {
  /** The service's front page. */
  readonly front: string;
  /** The sign-in page, returning to `next` (a path here); `problem` names what went wrong. */
  signIn(next: string, problem?: { error: string; username?: string }): string;
  /** The sign-up page, after a problem. */
  signUp(problem: { error: string; username?: string; name?: string }): string;
  /** The forgotten-password page, after a problem. */
  forgot(problem: { error: string; username?: string }): string;
  /** The person's groups. */
  readonly groups: string;
  /** One group's page. */
  group(name: string): string;
}
