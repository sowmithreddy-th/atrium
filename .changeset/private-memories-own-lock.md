---
"@atrium-memory/core": minor
"@atrium-memory/store-sqlite": minor
"@atrium-memory/server": minor
---

**Private memories have each member's own lock.** They are locked with a key that only the member's
password or recovery key opens; the server keeps it only locked, by the password, the recovery key,
and each signed-in browser, access key and connected assistant, which hold their own copies. The
administrator cannot read them, from the pages or the database, and a password reset link opens
none of them: the page it opens asks for the recovery key, and without it they stay locked until the
member enters it from their page. A member makes their recovery key on their page after choosing a
password; one who loses both can start again, which deletes the locked private memories. Shared
memories are unchanged. Private memories kept from before are locked at the member's next password.

`accounts.unlock`, `openWith` and `startAgain` are new; `useLink` takes the recovery key and returns
the member and their key; memory methods take the key as a last argument. Stores gain `getVault`,
`putVault`, `forgetVaultCopies` and `setWebSessionVault`, and keep a `vault` copy on access keys and
web sessions.
