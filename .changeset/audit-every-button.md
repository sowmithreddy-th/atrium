---
"@atrium-memory/server": patch
"@atrium-memory/core": patch
---

A pass over every button and page of the member and group pages:

- **Buttons that update the page in place now work.** The page's security policy did not let it reach its own server, so Make admin, Remove, Rename, Share and the other in-place buttons waited on "One moment…" for ever. If a request never reaches the server, the form is now sent the ordinary way.
- **Changing your password works again.** The form was sent twice, once before the password was protected in the browser, and the two raced; now a form's own script finishes first.
- **Check again** beside a memory the filter could not check (the model was down or slow) asks it again and moves the memory where the answer says.
- **Dismiss as admin**, and each person in a group has a ⋯ menu (Make admin or Dismiss as admin, Remove from the group) with their photo or initial.
- Actions on a group page come back to the part you acted in. The section bar marks the part you are reading, follows it, and fades its edge while more of it is hidden.
- Clearer words: a wrong password when deleting your account says nothing was deleted, in that section; signing in to a deleted account reads as a wrong sign-in; unblocking in groups says you see each other's shared memories again; the recovery key page on a hosted service points to "Forgot your password?".
- Usernames, not internal addresses, under your name and in the Blocked list. Times stay in your own time zone after an in-place update, and the page no longer logs a security error on each update.
- On phones: the name no longer runs under the buttons at the top, confirm buttons are their own size, and the ⋯ menu opens fully on screen.
