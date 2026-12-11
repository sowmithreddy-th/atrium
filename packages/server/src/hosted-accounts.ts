/**
 * Accounts kept by the service that runs this Atrium, not by the Atrium itself: one account per
 * person, with one username and one password, for every Atrium they are in (as one Slack account
 * opens many workspaces). The Atrium never sees that password. Each member's password here is a
 * long random key the account holds for them, a password key in the `pk1` form, so the member's
 * own lock on their private memories works exactly as it does with a typed password.
 *
 * What changes on the pages: signing in, joining with an invitation and the password and recovery
 * key all happen on the account's pages; this Atrium only sends people there and back.
 */
export interface AccountHosting {
  /**
   * The account page that signs this browser in here and then returns to `next`, a path on this
   * Atrium. `here` is the request's address, whose scheme and port the account page shares.
   */
  signInUrl(next: string, here: URL): string;
  /** Where someone who opened an invitation joins with their account. */
  joinUrl(token: string, here: URL): string;
  /** The account's own page: the password, the recovery key and every Atrium they are in. */
  accountUrl(here: URL): string;
  /**
   * Where signing out here continues: the account signs this browser out, of itself and of every
   * Atrium it opened. Signing out of one Atrium alone would not last, since the account signs the
   * browser straight back in the next time it opens a page here.
   */
  signOutUrl(here: URL): string;
}

/** What a hand-off from the account service gives: who signs in, and the key it opened. */
export const HANDOFF_TTL = 2 * 60_000;
