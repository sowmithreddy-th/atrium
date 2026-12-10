# @atrium-ai/store-sqlite

## 0.1.0

### Minor Changes

- a5dacf3: Add the members' web page at `/account`. Members sign in with their access key and manage their
  memories, approvals, blocks and connected assistants, and see who read what they share. Sign-in
  uses web sessions in core (`atrium.sessions`), stored in a new `web_sessions` table; signing a member
  out everywhere now also ends their web sessions.
- 950d113: Atrium runs on Cloudflare Workers, on the free plan: the "Deploy to Cloudflare" button puts it on a
  person's own Cloudflare account, and the copy it makes updates itself each week from new releases.
  The whole server runs in one Durable Object, with the memories in its own SQLite database and their
  key in Workers KV.

  For it, `createServer` takes a chosen `setupCode`, the setup page fills in the web address it was
  opened at when that is https, the server package exports `createServer`, `createPlacer` and
  `checkModel`, and `@atrium-ai/store-sqlite/sql` exports `isLockedDatabase`.
- 55a6864: Add the Atrium service (memories, approvals, blocking, asking, the audit log), a SQLite store and
  the HTTP API server.
- b03bf96: Looking someone up no longer leaves a trace. Atrium kept a record of who asked about a person and
  which of their memories answered, and showed it on that person's page as "What people's assistants
  saw". That spoiled surprises (a gift question shows in the facts read) and made people shy to ask.
  Now only the time of each answer is kept, and the page shows one line, "Assistants of people you
  approved receive only what you share. Your private memories are never sent.", with how many
  questions what you share answered in the last 30 days. The old records are deleted when the server
  upgrades. Removed: `GET /v1/audit`, `auditLog()` in the TypeScript client and `audit_log()` in the
  Python client, and the `AuditEntry` type.
- d52791b: The database is now locked with an encryption key, so a copy of the file or a backup cannot be read
  without it:
  - **What is locked:** each memory's text and the reasons beside it, and every saved setting, the
    model's API key among them, with AES-256-GCM. Each value is bound to its row, so a locked value
    copied to another memory does not open.
  - **The key** is made on the first start and kept in `atrium.key` beside the database
    (`ATRIUM_KEY_FILE` to move it), readable only by the server's own user, or given in
    `ATRIUM_ENCRYPTION_KEY`. A server that is updated locks its existing database the first time it
    starts and wipes the readable copies from the file. A locked database with a missing or wrong key
    refuses to start; a new key is never made for it.
  - **The administration page** shows where the key is, offers it as a download, and reminds the
    administrator until a copy has been taken.
  - `SqliteStore.open(path, { key })` and `newKey()` in `@atrium-ai/store-sqlite` do the same for
    applications. Without a key, nothing changes.

  It protects copies of the file, not a running server, which holds the key so it can sort facts and
  answer while nobody is there.
- f789af4: Everyone on the same Atrium can now read each other's shared memories, with nothing to request or
  approve: an Atrium is one family's or group of friends' own server, and being invited is the trust
  step. Before, two people needed four steps (ask, approve, ask back, approve) before either could ask
  about the other. Private memories are unchanged: never shown to anyone. A person who wants more
  control chooses "Only people I approve" under People on their page (`PUT /v1/access/readers`,
  `access.setReaders()` / `access.set_readers()`), and approvals given earlier are kept for that
  choice. A block still ends everything both ways. The People section now shows who can read you, who
  you can ask about, and, only for people who approve their readers, who to ask first; the
  getting-started steps lose "Connect with someone". The assistant's `list_people` lists everyone the
  member may ask about.
- 4797750: Let AI assistants such as ChatGPT and Claude connect by signing in: an OAuth 2.1 authorization
  server with PKCE, client metadata documents, client registration and refresh token rotation, and
  routes for members to list and disconnect their assistants.
- 4170394: The member page reads like a dashboard, and every page carries the Atrium brand:
  - **Numbers at the top.** Memories (shared and private), who can read you or who is asking, connected
    assistants and recent look-ups, each linking to its part of the page, with a row of links to every
    section that stays in view as you scroll. Still no scripts.
  - **Get started.** A new member sees three steps that tick themselves off: add facts, connect an
    assistant, connect with someone. An administrator sees a fourth, inviting people, first. **Hide
    these steps** removes them for good (`AtriumStore.hideGuide` / `guideHidden`; the store adds
    `members.guide_hidden_at`).
  - **Brand.** The Atrium mark tops every page the server draws, and the accent is the website's
    terracotta instead of blue.
- f6ae99d: Passwords are now turned into a "password key" in the person's own browser before they are sent:
  600,000 rounds of PBKDF2-SHA256, salted with their address. The server keeps a salted hash of the
  key, so it no longer spends processor time on every sign-in, which lets Atrium run on small free
  plans. Where a page has no Web Crypto (opened over plain http from another computer) the server runs
  the same step. A password saved by an earlier version still works when it is typed, and is stored
  the new way then.

  The memory lock uses Web Crypto too, with the same stored form, and `SqliteStore.open`,
  `SqlStore.fromDatabase` and `openDatabase` now return promises.

  The new-password boxes on the account page no longer share the id `password` with the section's
  heading, so their label points at the box.
- d6e8de5: **Private memories have each member's own lock.** They are locked with a key that only the member's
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
- b36f176: See that saving works:
  - **Where each memory came from.** Every new memory records whether it was saved on the member's
    page, through the HTTP API or by an assistant, and which one: the name it signed in with, or the
    program an access key was made for. Keys made on the member's page carry that program's name.
    `GET /v1/memories` and the download include `savedVia`; readers through `/v1/ask` never see it.
  - **What your assistants saved.** The member's page shows, under Your AI assistants, how many
    memories each assistant saved in each of the last 14 days, so a quiet connection is easy to spot.
  - **One-line confirmation.** The connector asks the assistant to tell the member in one short line
    what it saved.
  - **Standing instructions.** Each assistant's steps end with optional words to paste into its own
    instructions (Custom instructions, CLAUDE.md, Cursor User Rules, and so on), so it remembers to use
    Atrium in every chat.
  - The store adds a migration: `tokens.label`, `memories.saved_via` and `memories.saved_by`.
- d3c6cba: Set up and run a server from the browser. A server started with no settings shows a setup page,
  opened with a one-time code from its log, that asks for its name, its model (checked before it is
  saved) and the first administrator's account. Administrators invite people at `/admin` with a link
  that works once for seven days; each person chooses their own password, and the same page sends
  password reset links, makes administrators, signs people out and removes them. Members sign in with
  a username and password (scrypt hashes, a pause after five wrong tries), on their page and when
  connecting an assistant, and can make an access key there with the command to paste into Claude
  Code or Cursor. Every environment variable is now optional and still wins over what the pages save.

  Core adds `atrium.accounts` (passwords and sign-in links), administrators (`admin` on `Member`,
  `setAdmin`, `removeMember`) and settings in the store; `connections.approve` now takes a password or
  a key. The SQLite store migrates to version 4. Administrators' own access keys also open the admin
  API; `ATRIUM_ADMIN_TOKEN` remains for scripts.
- d463b25: **Sign-in history.** Each person's page lists every link made for them to choose a password, who
  made it, and when one was used, and warns at the top for two weeks after a password is changed with a
  reset link. Nothing lets an administrator remove these lines, so an administrator who uses a reset
  link to sign in as someone cannot hide it. `accounts.createLink` takes the administrator who made the
  link, and `accounts.events` lists the history; stores gain `addAccountEvent` and `listAccountEvents`.

### Patch Changes

- 994d2bb: Changing a password is safer. Wrong current passwords on the page (changing it, unlocking private
  memories, starting again) now count towards the same lock as signing in, so a browser left signed in
  cannot be used to guess it; the page says "Too many wrong passwords". The new password and the copy
  of the key that opens private memories are saved in one transaction, so they can no longer be saved
  apart. The page now says plainly that changing it signs out every other browser while connected
  assistants stay connected. A store's `setPasswordHash` takes an optional lock to save with it.
- Updated dependencies [a5dacf3]
- Updated dependencies [85f9a59]
- Updated dependencies [55a6864]
- Updated dependencies [b03bf96]
- Updated dependencies [f789af4]
- Updated dependencies [93ef523]
- Updated dependencies [aa4179f]
- Updated dependencies [efe5d55]
- Updated dependencies [99e6ff3]
- Updated dependencies [3d6b7a5]
- Updated dependencies [4797750]
- Updated dependencies [4170394]
- Updated dependencies [994d2bb]
- Updated dependencies [9360fab]
- Updated dependencies [f6ae99d]
- Updated dependencies [d6e8de5]
- Updated dependencies [59649eb]
- Updated dependencies [b36f176]
- Updated dependencies [d3c6cba]
- Updated dependencies [d463b25]
- Updated dependencies [24df6ab]
  - @atrium-ai/core@0.1.0
