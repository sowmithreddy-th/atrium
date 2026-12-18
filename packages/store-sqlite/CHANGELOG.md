# @clonaar/store-sqlite

## 0.2.0

### Minor Changes

- d47daea: The last of the old name, Atrium, is gone. This breaks servers set up with 0.1, so set one up again from the start: export each person's memories from their page first, then import them into the new server.
  - Keys now begin `cm…_`: an access key is `cmk_…` (was `atr_…`), and sessions, sign-in links, assistant connections and group invitations follow (`cms_`, `cml_`, `cma_`, `cmf_`, `cmg_`). Keys made before no longer work.
  - The names that lock passwords, sessions and memories, and the name of the Cloudflare object that holds a server's data, are now `clonaar`. A server made with 0.1 opens empty, and its passwords no longer work.
  - Nothing old is read any more: `ATRIUM_` settings, `atrium.db` and `atrium.key` files, `atrium-memories` export files, the `atrium-session` cookie, and the Cloudflare `ATRIUM` binding, `ATRIUM_SETUP_CODE` and `AtriumServer` class. Releases no longer carry `atrium-cloudflare.zip`.
  - The filter's cache keys begin `clonaar:filter:`, so verdicts cached before are asked again once.

### Patch Changes

- Updated dependencies [d47daea]
- Updated dependencies [f53e463]
  - @clonaar/core@0.2.0

## 0.1.0

### Minor Changes

- a5dacf3: Add the members' web page at `/account`. Members sign in with their access key and manage their
  memories, approvals, blocks and connected assistants, and see who read what they share. Sign-in
  uses web sessions in core (`clonaar-memory.sessions`), stored in a new `web_sessions` table; signing a member
  out everywhere now also ends their web sessions.
- 9144556: All of Clonaar Memory is now licensed under the Apache License 2.0. The server, core, storage and Cloudflare packages were under the GNU AGPL v3.0; the filter and the clients already were Apache 2.0.
- 950d113: Clonaar Memory runs on Cloudflare Workers, on the free plan: the "Deploy to Cloudflare" button puts it on a
  person's own Cloudflare account, and the copy it makes updates itself each week from new releases.
  The whole server runs in one Durable Object, with the memories in its own SQLite database and their
  key in Workers KV.

  For it, `createServer` takes a chosen `setupCode`, the setup page fills in the web address it was
  opened at when that is https, the server package exports `createServer`, `createPlacer` and
  `checkModel`, and `@clonaar/store-sqlite/sql` exports `isLockedDatabase`.
- 55a6864: Add the server service (memories, approvals, blocking, asking, the audit log), a SQLite store and
  the HTTP API server.
- b03bf96: Looking someone up no longer leaves a trace. Clonaar Memory kept a record of who asked about a person and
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
  - **The key** is made on the first start and kept in `clonaar-memory.key` beside the database
    (`CLONAAR_KEY_FILE` to move it), readable only by the server's own user, or given in
    `CLONAAR_ENCRYPTION_KEY`. A server that is updated locks its existing database the first time it
    starts and wipes the readable copies from the file. A locked database with a missing or wrong key
    refuses to start; a new key is never made for it.
  - **The administration page** shows where the key is, offers it as a download, and reminds the
    administrator until a copy has been taken.
  - `SqliteStore.open(path, { key })` and `newKey()` in `@clonaar/store-sqlite` do the same for
    applications. Without a key, nothing changes.

  It protects copies of the file, not a running server, which holds the key so it can sort facts and
  answer while nobody is there.
- f789af4: Everyone on the same server can now read each other's shared memories, with nothing to request or
  approve: a Clonaar Memory server is one family's or group of friends' own server, and being invited is the trust
  step. Before, two people needed four steps (ask, approve, ask back, approve) before either could ask
  about the other. Private memories are unchanged: never shown to anyone. A block still ends everything
  both ways. The People section now shows who can read you and who you can ask about; the
  getting-started steps lose "Connect with someone". The assistant's `list_people` lists everyone the
  member may ask about.
- cf01c25: A new fact that changes an earlier one now replaces it, so the two do not contradict each other for
  good. When someone saves "Moved to Delhi" after "Lives in Pune", one request to the model compares the
  new facts with up to 40 earlier ones (all of them when there are few, else those sharing the most
  words) and answers for each: the same in other words (not kept again, `already`), an update (it
  replaces the earlier fact), or separate (both kept). Every failure, unclear reply or doubt keeps both,
  because a fact wrongly replaced is the costly mistake.

  A replaced fact is set aside, not deleted: no list, search, recall or reader sees it, the owner's
  assistants included. The account page shows it folded under **Replaced** with what replaced it and a
  **Restore** button, and the save message says when a fact changed an earlier one. Deleting the newer
  fact brings the earlier one back. A fact the owner chose to keep private stays private in its new
  form.

  An answer to one of the account page's questions is compared the same way: it is always kept, and
  it replaces another fact it changes. A fact an earlier answer replaced comes back when a new answer to
  that question no longer changes it.

  `remember` results gain `replaces` (the earlier memory); the REST API returns it, the save tool tells
  the assistant `replaced`, and both clients read it. A `Placer` may offer `relateMany`; without it every
  fact is kept as before. `ClonaarMemoryStore` gains `setReplaced` and a `replaced` filter on `listMemories`,
  and the SQLite store adds two columns.
- e2b8bc7: The daily check for a new version can now bring one announcement from the people who make Clonaar Memory. Everyone on the server sees it on their own page, marked "From the makers of Clonaar Memory", until they close it; on a phone its button leads to that phone's app store. Its links can only lead to a few sites fixed in Clonaar Memory's code, and turning the check off stops it.
- 00e368d: Members can add a photo beside their name. The page makes it a 256-pixel square JPEG in the browser; the server takes only a small JPEG and removes everything hidden in it (where it was taken, the camera, comments) before keeping it, locked like the memories. Photos are shown only to people signed in to the same server, come in the memories file, are deleted with the member, and an administrator can take one down. People without a photo show the first letter of their name. A server can turn photos off (`photos: false`); a hosted Clonaar Memory keeps them off until `HOSTED_PHOTOS=on`.
- 75ae53b: Self-hosted Clonaar Memory now works like hosted: everyone on the server sees what you share, and
  anyone you would rather not can be left out with **Stop sharing with them**, one way and silently,
  until you choose **Share with them again**. "Only people I approve" and every approval step (ask to
  read, approve, decline, remove, leave) are gone. Upgrading keeps who could read whom: a member who
  had chosen "Only people I approve" now stops sharing with everyone they had not approved.

  For programs: `/v1/access*` is replaced by `GET /v1/sharing` (`{ sharedWith, stopped, canAsk }`),
  `PUT /v1/sharing/stopped/:person` and `DELETE /v1/sharing/stopped/:person`. The TypeScript client's
  `access` becomes `sharing.overview()`, `sharing.stop()` and `sharing.resume()`; the Python client's
  becomes `sharing_overview()`, `stop_sharing()` and `share_again()`. In the core, `setReaders`,
  `requestAccess`, `approve`, `remove`, `leave` and `accessOverview` are removed; use `withhold`,
  `shareAgain` and `listWithheld`. The SQLite store migrates to drop the approvals table.
- 4797750: Let AI assistants such as ChatGPT and Claude connect by signing in: an OAuth 2.1 authorization
  server with PKCE, client metadata documents, client registration and refresh token rotation, and
  routes for members to list and disconnect their assistants.
- 451c425: The family-hosting doors are gone, now that a hosted service gives each person their own home (`createServer({ home })`): `createServer` no longer takes `hosted`, and the server no longer exports `Hosting` or `AccountHosting`; `/account/continue`, the administrator's "Delete this server" and `sessions.endVia` / `WebSession.via` / the store's `deleteWebSessionsVia` are removed. `createServer` returns `clonaar-memory()`, the running Clonaar Memory once it is set up.
- af9dff6: People choose their own name and username when they join. The name and username an administrator
  gives an invitation are now only suggestions: the page the link opens shows both, ready to change,
  before the password. The name can be changed any time after, under **Your name** on the person's
  page; the username stays once they join, because people and assistants find them by it. A password
  reset link changes neither.

  Core adds `clonaar-memory.chooseOwnName(token, { name, handle })` and `clonaar-memory.setDisplayName(actor, name)`.
  Stores add `setDisplayName` and `changeIdBeforeJoining`, which moves a member who has no password
  yet, and every row that names them, to a new id in one transaction.
- 4170394: The member page reads like a dashboard, and every page carries the server brand:
  - **Numbers at the top.** Memories (shared and private), who can read you or who is asking, connected
    assistants and recent look-ups, each linking to its part of the page, with a row of links to every
    section that stays in view as you scroll. Still no scripts.
  - **Get started.** A new member sees three steps that tick themselves off: add facts, connect an
    assistant, connect with someone. An administrator sees a fourth, inviting people, first. **Hide
    these steps** removes them for good (`ClonaarMemoryStore.hideGuide` / `guideHidden`; the store adds
    `members.guide_hidden_at`).
  - **Brand.** The server mark tops every page the server draws, and the accent is the website's
    terracotta instead of blue.
- f6ae99d: Passwords are now turned into a "password key" in the person's own browser before they are sent:
  600,000 rounds of PBKDF2-SHA256, salted with their address. The server keeps a salted hash of the
  key, so it no longer spends processor time on every sign-in, which lets Clonaar Memory run on small free
  plans. Where a page has no Web Crypto (opened over plain http from another computer) the server runs
  the same step. A password saved by an earlier version still works when it is typed, and is stored
  the new way then.

  The memory lock uses Web Crypto too, with the same stored form, and `SqliteStore.open`,
  `SqlStore.fromDatabase` and `openDatabase` now return promises.

  The new-password boxes on the account page no longer share the id `password` with the section's
  heading, so their label points at the box.
- e1a0f13: Ready for a service that keeps each person's account and memories in their own place and lets them share through groups: `createClonaarMemory({ network, route })`. With a `network`, asking about someone kept elsewhere goes to their own place, which answers only while the two share a group now; `setAudience` chooses which groups see a shared memory (a newer form of a memory keeps it); cards (`putCard`, `Member.elsewhere`) let blocks name people kept elsewhere; approvals are refused, since the groups decide. With a `route`, every key, session, link and code names it (`routedSecret`, `routeOf`). Without either, nothing changes.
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
- cf79a0f: Atrium is now Clonaar Memory. The npm packages are `@clonaar/*`, the Python client is `clonaar-memory` (imported as `clonaar_memory`), the image is `ghcr.io/sowmithreddy-th/clonaar-memory`, settings begin with `CLONAAR_`, and the code says `createClonaarMemory`, `ClonaarMemoryClient` and `ClonaarMemory`.

  Servers set up before keep working with nothing changed: `ATRIUM_` settings are still read wherever the new name is not set, an existing `atrium.db` and `atrium.key` are kept, browsers stay signed in, memories files saved as `atrium-memories` still import, and Cloudflare copies keep updating from `atrium-cloudflare.zip`, which each release still carries.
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
    Clonaar Memory in every chat.
  - The store adds a migration: `tokens.label`, `memories.saved_via` and `memories.saved_by`.
- d3c6cba: Set up and run a server from the browser. A server started with no settings shows a setup page,
  opened with a one-time code from its log, that asks for its name, its model (checked before it is
  saved) and the first administrator's account. Administrators invite people at `/admin` with a link
  that works once for seven days; each person chooses their own password, and the same page sends
  password reset links, makes administrators, signs people out and removes them. Members sign in with
  a username and password (scrypt hashes, a pause after five wrong tries), on their page and when
  connecting an assistant, and can make an access key there with the command to paste into Claude
  Code or Cursor. Every environment variable is now optional and still wins over what the pages save.

  Core adds `clonaar-memory.accounts` (passwords and sign-in links), administrators (`admin` on `Member`,
  `setAdmin`, `removeMember`) and settings in the store; `connections.approve` now takes a password or
  a key. The SQLite store migrates to version 4. Administrators' own access keys also open the admin
  API; `CLONAAR_ADMIN_TOKEN` remains for scripts.
- b47412e: A memory is **private** or **shared**, nothing between. The choice of which groups see one shared memory ("Seen by: Only Family") is gone: a shared memory is seen by everyone in the groups you share with, except people you blocked or stopped sharing with. A memory someone had limited to some groups becomes private when the database is upgraded (the safe side), and can be shared again from your page. `Clonaar Memory.setAudience`, `ClonaarMemoryStore.setAudience`, `Memory.audience` and `POST /account/memories/:id/audience` are removed.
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
- ac2aff5: The database gains a `web_sessions.via` column, which nothing writes any more; it stays so that databases already holding it keep opening.
- d1b5586: **Stop sharing with one person**, from the ⋯ beside their name in any group or from People on your page (Instagram's "Hide story from"). They see nothing you share, in every group you are both in, groups you join later included, until you choose **Share with them again**. It is one way: you still see what they share. It is silent: their pages say only "they do not share with you now", as when you stop sharing with a whole group, never why. The choice is kept with your account, not with a group, so leaving a group and coming back, or starting a new one together, does not undo it. Their row shows "You don't share with them" to you alone, and they stay listed under People so it can be undone even once you share no group. Block stays the stronger choice, both ways.
- Updated dependencies [a5dacf3]
- Updated dependencies [28dfaf0]
- Updated dependencies [9144556]
- Updated dependencies [1708680]
- Updated dependencies [79edb1a]
- Updated dependencies [85f9a59]
- Updated dependencies [55a6864]
- Updated dependencies [b03bf96]
- Updated dependencies [f789af4]
- Updated dependencies [cf01c25]
- Updated dependencies [4ec1050]
- Updated dependencies [93ef523]
- Updated dependencies [adbc635]
- Updated dependencies [609f76a]
- Updated dependencies [aa4179f]
- Updated dependencies [8bb1d19]
- Updated dependencies [e2b8bc7]
- Updated dependencies [00e368d]
- Updated dependencies [99e6ff3]
- Updated dependencies [f854aef]
- Updated dependencies [58fe30a]
- Updated dependencies [75ae53b]
- Updated dependencies [f25aab0]
- Updated dependencies [3d6b7a5]
- Updated dependencies [4797750]
- Updated dependencies [451c425]
- Updated dependencies [cc94feb]
- Updated dependencies [af9dff6]
- Updated dependencies [4170394]
- Updated dependencies [994d2bb]
- Updated dependencies [9360fab]
- Updated dependencies [f6ae99d]
- Updated dependencies [e1a0f13]
- Updated dependencies [d6e8de5]
- Updated dependencies [59649eb]
- Updated dependencies [cf79a0f]
- Updated dependencies [b36f176]
- Updated dependencies [d3c6cba]
- Updated dependencies [b47412e]
- Updated dependencies [d463b25]
- Updated dependencies [d1b5586]
- Updated dependencies [4521942]
- Updated dependencies [24df6ab]
  - @clonaar/core@0.1.0
