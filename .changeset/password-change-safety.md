---
"@atrium-memory/core": patch
"@atrium-memory/store-sqlite": patch
"@atrium-memory/server": patch
---

Changing a password is safer. Wrong current passwords on the page (changing it, unlocking private
memories, starting again) now count towards the same lock as signing in, so a browser left signed in
cannot be used to guess it; the page says "Too many wrong passwords". The new password and the copy
of the key that opens private memories are saved in one transaction, so they can no longer be saved
apart. The page now says plainly that changing it signs out every other browser while connected
assistants stay connected. A store's `setPasswordHash` takes an optional lock to save with it.
