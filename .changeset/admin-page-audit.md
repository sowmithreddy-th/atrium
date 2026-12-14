---
"@atrium-memory/server": patch
"@atrium-memory/core": patch
---

The administration page, checked end to end:

- An invitation or web address that is refused comes back with what you typed, and its message sits beside the form instead of at the top of the page.
- A username that will not do says why in the same words everywhere; a name with no letters a to z asks you to choose a username for them; a name over 100 characters says so.
- Someone whose invitation link ran out shows "Their invitation link has run out. Make a new one to send them."
- Someone who has not joined yet is not offered "Sign out everywhere", since there is nothing to sign out of.
- A person's "More" actions are one tidy column, and the last press of a two-step action, such as "Remove … and all their memories", is filled red so it never looks like the press that opened it.
- A message such as "Removed." is shown once: reloading the page does not say it again.
