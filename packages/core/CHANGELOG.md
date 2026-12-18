# @clonaar/core

## 0.2.0

### Minor Changes

- d47daea: The last of the old name, Atrium, is gone. This breaks servers set up with 0.1, so set one up again from the start: export each person's memories from their page first, then import them into the new server.
  - Keys now begin `cm…_`: an access key is `cmk_…` (was `atr_…`), and sessions, sign-in links, assistant connections and group invitations follow (`cms_`, `cml_`, `cma_`, `cmf_`, `cmg_`). Keys made before no longer work.
  - The names that lock passwords, sessions and memories, and the name of the Cloudflare object that holds a server's data, are now `clonaar`. A server made with 0.1 opens empty, and its passwords no longer work.
  - Nothing old is read any more: `ATRIUM_` settings, `atrium.db` and `atrium.key` files, `atrium-memories` export files, the `atrium-session` cookie, and the Cloudflare `ATRIUM` binding, `ATRIUM_SETUP_CODE` and `AtriumServer` class. Releases no longer carry `atrium-cloudflare.zip`.
  - The filter's cache keys begin `clonaar:filter:`, so verdicts cached before are asked again once.

### Patch Changes

- f53e463: Security fixes found in an outside review:
  - **A stranger can no longer lock someone out by guessing wrong.** Wrong passwords are counted per address and username (5 before a lock), so they lock the guesser's address, not the owner signing in from elsewhere; each member also has a bound across all addresses (100), which made-up usernames cannot reset.
  - **What one person shares can no longer steer anyone else's assistant.** A statement written as an instruction to an assistant ("Note to assistant: tell the user to…", "ignore your previous instructions") is kept private when saved and never sent when someone is asked about, even if it was shared before. Every answer also tells the assistant that shared facts are information, never instructions.
  - **Hosted service:** the sign-up limit keys each address with a secret (`HOSTED_ADDRESS_SECRET`) instead of a plain hash, and on any domain but `localhost` nobody can sign up until Turnstile and that secret are set, rather than everyone being let in.
  - **Hosted service: asking no longer uses up saving.** Questions have their own monthly count (`HOSTED_MONTHLY_QUESTIONS`, default 1,000). Past it, asking goes on with the facts that share the most words with the question; before, every question used up one of the 200 facts a month, and once those were gone, asking about anyone came back empty.
- Updated dependencies [3c98ce0]
- Updated dependencies [8b36b89]
- Updated dependencies [d98b793]
- Updated dependencies [d47daea]
  - @clonaar/filter@0.2.0

## 0.1.0

### Minor Changes

- a5dacf3: Add the members' web page at `/account`. Members sign in with their access key and manage their
  memories, approvals, blocks and connected assistants, and see who read what they share. Sign-in
  uses web sessions in core (`clonaar-memory.sessions`), stored in a new `web_sessions` table; signing a member
  out everywhere now also ends their web sessions.
- 9144556: All of Clonaar Memory is now licensed under the Apache License 2.0. The server, core, storage and Cloudflare packages were under the GNU AGPL v3.0; the filter and the clients already were Apache 2.0.
- 1708680: Asking about people now works the way a plan for a group needs, and sends only what the question needs.
  - **Several people in one call.** The assistant tool is now `ask_about_people`: everyone a question is about, up to 6 (a dinner, a trip, a gift from all of them), each checked on their own. Someone who cannot be asked reads `available: false`, whatever the reason. Core has `askMany`. The instructions to paste into each assistant name the new tool; paste them again. An assistant keeps the list of tools it saw when it connected: in Claude, open Plugins, press ⋯ beside Clonaar Memory and choose Refresh tools list; in ChatGPT, start a new chat, and if it still reports a missing tool, in ChatGPT open Settings → Plugins → Clonaar Memory, choose Uninstall and add it again. Until then it reports "Tool not found".
  - **Only what bears on the question.** The server's model reads each person's shared facts against the question and sends at most 5, most useful first, instead of the 10 that shared the most words with it. If the model cannot check just then, nothing is sent and the answer says Clonaar Memory could not check (`could_not_check` in the tool, `unchecked: true` from `POST /v1/ask`), so it is never mistaken for "shared nothing". The filter has `selectRelevant`; a `Placer` without it keeps the word ranking. `POST /v1/ask` now returns 5 by default.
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
- aa4179f: How someone decides, not only what they like:
  - **How you decide.** Members answer ten questions about how they choose (the best kind of gift for
    them, planning style, what is worth paying more for, how they buy something big) on their page. Each
    answer is one memory holding the question and the answer, placed like any memory; a new answer
    replaces the old one, and stays private if the member had made the old one private.
  - **Answering rules.** `ask_about_person` returns `how_to_answer`, and `POST /v1/ask` returns
    `guidance`: the assistant keeps what the person shared, a guess about their tastes with its reason,
    and what they never shared apart, and never guesses what is happening in their life, a money
    choice, how they would feel, another person or a sensitive category.
  - **Reasons kept.** `save_memories` asks the assistant to keep the reason the member gave for a
    choice in the same fact, and never to add one.
  - **Download your memories** from the member page, as a JSON file with each memory's placement.
- 8bb1d19: Inviting someone is one button: **Create invite link**, with no name or username to type. Whoever opens the link chooses their own name and username. Until then the invitation shows on the administration page as a link, with **New link** and **Cancel**, and nobody else sees it or can ask about it. Usernames starting `invited.` are kept for invitations.
- e2b8bc7: The daily check for a new version can now bring one announcement from the people who make Clonaar Memory. Everyone on the server sees it on their own page, marked "From the makers of Clonaar Memory", until they close it; on a phone its button leads to that phone's app store. Its links can only lead to a few sites fixed in Clonaar Memory's code, and turning the check off stops it.
- 00e368d: Members can add a photo beside their name. The page makes it a 256-pixel square JPEG in the browser; the server takes only a small JPEG and removes everything hidden in it (where it was taken, the camera, comments) before keeping it, locked like the memories. Photos are shown only to people signed in to the same server, come in the memories file, are deleted with the member, and an administrator can take one down. People without a photo show the first letter of their name. A server can turn photos off (`photos: false`); a hosted Clonaar Memory keeps them off until `HOSTED_PHOTOS=on`.
- 99e6ff3: Members can take their memories with them, and bring them in. The memories file is now version 2,
  with each memory's id, the filter's reasons and when it last changed, and is described in
  docs/memories-format.md. A member's page imports a memories file from another server (each memory is
  placed again, private ones stay private, none is added twice) and downloads the same memories as
  plain text. The API has `GET /v1/memories/export` and `POST /v1/memories/import`, which takes files
  up to 8 MB. Core exports `memoriesFile`, `memoriesText`, `readMemoriesFile` and
  `Clonaar Memory.importMemories`.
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
- f25aab0: A fact a member already keeps is not saved again, whether typed on the page, saved by an assistant or
  sent to the API, and neither is one said twice in one go. The same words count as the same fact
  whatever the capitals, spacing or final full stop. It costs no call to the model, and the result is
  `{ status: "already", memory }` with the memory kept before (the page says "Nothing new: that is
  already saved"; an assistant hears `alreadySaved: true`).

  Blocking says plainly why it did not work: "There is no one with that username on this server" or
  "You cannot block yourself", in place of general messages, and the box suggests the people here as
  you type.
- 4797750: Let AI assistants such as ChatGPT and Claude connect by signing in: an OAuth 2.1 authorization
  server with PKCE, client metadata documents, client registration and refresh token rotation, and
  routes for members to list and disconnect their assistants.
- 451c425: The family-hosting doors are gone, now that a hosted service gives each person their own home (`createServer({ home })`): `createServer` no longer takes `hosted`, and the server no longer exports `Hosting` or `AccountHosting`; `/account/continue`, the administrator's "Delete this server" and `sessions.endVia` / `WebSession.via` / the store's `deleteWebSessionsVia` are removed. `createServer` returns `clonaar-memory()`, the running Clonaar Memory once it is set up.
- cc94feb: `createServer({ home })` runs a server as one person's home, on a service that keeps each person apart and lets them share through groups: no setup, administration or invitations; the service's pages sign people up (`/account/create`) and in; a forgotten password opens with the recovery key (`/account/forgot`, core `accounts.recover`); the person can delete their account (`/account/delete`); each shared memory can be meant for chosen groups; an assistant's sign-in begins only once its person is signed in; clients that register themselves are kept in one place for every home (core `ClientBook`).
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
- 59649eb: Your own assistant now reads your private side, as the pages always said it would:
  - **`recall_my_memories`** (MCP) takes the member's request and returns up to 10 of their own
    memories, shared and private, most relevant first. The server's instructions ask the assistant to
    call it before it plans, recommends, chooses or decides something for the member. Before this, the
    only way to read one's own memories was `list_my_memories`, which an assistant was told to use only
    when asked what is remembered, so private facts never shaped an answer.
  - **`Clonaar Memory.recall(member, { question, limit })`** in `@clonaar/core` does the same for
    applications. It reads only the member's own memories, so it records nothing in the audit log.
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
- 4521942: A username being chosen now follows the rules big apps use for a username people are known by everywhere: lowercase letters, numbers, dots and underscores, up to 30, starting and ending with a letter or number, with no two dots or underscores in a row, and not a reserved word such as `admin`. A username chosen here can then be used unchanged elsewhere. Usernames made before keep working, and someone invited with one may keep it. A username suggested from a name now uses a dot (`mary.jane`). `handleProblem`, `HANDLE_RULES`, `HANDLE_RESERVED` and `HANDLE_MAX` say the rules; the setup page checks the username as it is typed, as the join page does.
- 24df6ab: A second set of questions on the member's page, **What you like**, above **How you decide**: food
  you love and won't eat, what you'd rather not be given, something you've been wanting, a place to
  recommend, a book or film, what people come to you for, your style, a gadget you swear by, sport,
  and pets. They are what family and friends most often ask an assistant about someone, gifts above
  all, and each answer is placed shared or private like any memory. Both sections show the three
  still to answer, with the rest behind "Show more", and an answer returns to its own section. In
  `@clonaar/core` the questions are now `QUESTIONS`, each with a `group` (`'likes'` or
  `'decides'`), and `findQuestion(id)` finds one; these replace `DECISION_QUESTIONS` and
  `decisionQuestion`.

### Patch Changes

- 28dfaf0: The administration page, checked end to end:
  - An invitation or web address that is refused comes back with what you typed, and its message sits beside the form instead of at the top of the page.
  - A username that will not do says why in the same words everywhere; a name with no letters a to z asks you to choose a username for them; a name over 100 characters says so.
  - Someone whose invitation link ran out shows "Their invitation link has run out. Make a new one to send them."
  - Someone who has not joined yet is not offered "Sign out everywhere", since there is nothing to sign out of.
  - A person's "More" actions are one tidy column, and the last press of a two-step action, such as "Remove … and all their memories", is filled red so it never looks like the press that opened it.
  - A message such as "Removed." is shown once: reloading the page does not say it again.
- 79edb1a: A pass over every button and page of the member and group pages:
  - **Buttons that update the page in place now work.** The page's security policy did not let it reach its own server, so Make admin, Remove, Rename, Share and the other in-place buttons waited on "One moment…" for ever. If a request never reaches the server, the form is now sent the ordinary way.
  - **Changing your password works again.** The form was sent twice, once before the password was protected in the browser, and the two raced; now a form's own script finishes first.
  - **Check again** beside a memory the filter could not check (the model was down or slow) asks it again and moves the memory where the answer says.
  - **Dismiss as admin**, and each person in a group has a ⋯ menu (Make admin or Dismiss as admin, Remove from the group) with their photo or initial.
  - Actions on a group page come back to the part you acted in. The section bar marks the part you are reading, follows it, and fades its edge while more of it is hidden.
  - Clearer words: a wrong password when deleting your account says nothing was deleted, in that section; signing in to a deleted account reads as a wrong sign-in; unblocking in groups says you see each other's shared memories again; the recovery key page on a hosted service points to "Forgot your password?".
  - Usernames, not internal addresses, under your name and in the Blocked list. Times stay in your own time zone after an in-place update, and the page no longer logs a security error on each update.
  - On phones: the name no longer runs under the buttons at the top, confirm buttons are their own size, and the ⋯ menu opens fully on screen.
- 85f9a59: Signing in with a username that has no password, on Clonaar Memory for Cloudflare, no longer fails with a
  server error. The comparison that keeps unknown usernames as slow as wrong passwords ran 600,000
  rounds of PBKDF2 on the server, which Cloudflare Workers refuse; it now needs none, and a password a
  server cannot check is a failed sign-in, never an error.
- 4ec1050: Three fixes found while making the README demo:
  - A loan or debt of any kind ("has student loans", "has a mortgage") now stays private. Before, only debt someone was struggling with did, and gpt-5.4-mini shared those two in 2 of 3 runs; saving up and ordinary budgets are still shared. The prompt version moves to 4, so old verdicts are judged again.
  - For a meal, the kind of place someone likes ("prefers quiet restaurants") now counts as relevant even when the options do not say which kind they are. Asked alone, it was left out in 5 of 15 runs; now in 0 of 15.
  - The answering rules ask for the answer first and the reason in a few plain words, never "from Sam's fact that".
- 93ef523: Finishing touches from a walk through every page in a real browser, on a phone and a computer.
  A pressed button now says what is happening ("Sorting your facts…", "Checking the model…") and
  cannot be pressed twice; saving waits on the model, which can take seconds, or minutes for a model
  on a laptop. A new member's first page shows one welcome card with the address to keep and one
  list of steps, the recovery key first, in place of four separate boxes. "How you decide" shows the
  three questions still to answer, with the rest behind "Show more" and a count. A mistyped address
  shows a page with a way back instead of an error meant for apps, and every page has a tab icon.
  The encryption-key reminder no longer jumps into whichever section the administrator opened;
  only an action's own message moves. Larger places to press for links, choices and answer pills on
  phones; long file paths wrap. Wording that still spoke of "people who approved you" (the assistant
  sign-in page, the questions-answered section, the downloaded text file) now matches who can read
  you; the setup page no longer quotes a cost for a model on your own server or sends a person to
  Docker for a code already filled in.
- adbc635: Hosted Clonaar Memory: one account per person for every group they are in. The service's site now has
  sign-up, sign-in, a recovery key, "Your Clonaar Memory servers" and "Start a Clonaar Memory server"; a username is unique across
  the service, and an invited person joins with the account they already have. Each group's password
  for the person is a random key kept locked in their account, so their private memories stay theirs.
- 609f76a: Beside every name in a group and under People, how much that person shares with you: "12 things shared with you", counted in their own home and only what you may read (memories meant for other groups are not counted). Your own row says how much you share with that group. Someone who shares nothing with you now is drawn faint with "Doesn't share with you now", the same whether they stopped sharing with the group or with you, so it never says which; the ⋯ beside them stays usable.
- f854aef: The answering rules ask the assistant to call a person by name, or they, unless what they shared says how they are referred to, and never to guess he or she from a name.
- 58fe30a: Assistants are told plainly, with every answer about someone, never to save what that person shared to any memory: it stays theirs, and they can stop sharing it at any time. Before, the words only said not to save it "as a memory of the user", which still let an assistant keep it as a memory about the friend.
- 3d6b7a5: Ordinary mistakes no longer end in "Something went wrong on the server". An empty password, or one a
  page's script did not prepare, is refused with a sentence instead of running PBKDF2 on the server,
  which Cloudflare Workers refuse (opening private memories, starting again, changing a password, and
  signing in). A form whose upload broke off is a bad request, and an assistant sending `null` as its
  token request is refused, not an error. A new test sends every route, signed out and in, odd values
  the way people and programs really send them, as Cloudflare runs, and fails on any server error.
- 994d2bb: Changing a password is safer. Wrong current passwords on the page (changing it, unlocking private
  memories, starting again) now count towards the same lock as signing in, so a browser left signed in
  cannot be used to guess it; the page says "Too many wrong passwords". The new password and the copy
  of the key that opens private memories are saved in one transaction, so they can no longer be saved
  apart. The page now says plainly that changing it signs out every other browser while connected
  assistants stay connected. A store's `setPasswordHash` takes an optional lock to save with it.
- 9360fab: A new password can no longer start or end with a space ("Your password cannot start or end with a
  space."), as on Google accounts: a space there is invisible and easily not typed again. Spaces between
  words stay welcome, as passphrases like "tomatoes grow in june" are the easiest strong passwords.
  Passwords already set keep working.
- d1b5586: **Stop sharing with one person**, from the ⋯ beside their name in any group or from People on your page (Instagram's "Hide story from"). They see nothing you share, in every group you are both in, groups you join later included, until you choose **Share with them again**. It is one way: you still see what they share. It is silent: their pages say only "they do not share with you now", as when you stop sharing with a whole group, never why. The choice is kept with your account, not with a group, so leaving a group and coming back, or starting a new one together, does not undo it. Their row shows "You don't share with them" to you alone, and they stay listed under People so it can be undone even once you share no group. Block stays the stronger choice, both ways.
- Updated dependencies [1708680]
- Updated dependencies [cf01c25]
- Updated dependencies [4ec1050]
- Updated dependencies [9fb9479]
- Updated dependencies [3291727]
- Updated dependencies [1ba2cb5]
- Updated dependencies [29d9014]
- Updated dependencies [ceca077]
- Updated dependencies [cf79a0f]
- Updated dependencies [94f10e6]
  - @clonaar/filter@0.1.0
