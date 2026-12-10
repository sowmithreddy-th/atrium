# @atrium-ai/core

## 0.1.0

### Minor Changes

- a5dacf3: Add the members' web page at `/account`. Members sign in with their access key and manage their
  memories, approvals, blocks and connected assistants, and see who read what they share. Sign-in
  uses web sessions in core (`atrium.sessions`), stored in a new `web_sessions` table; signing a member
  out everywhere now also ends their web sessions.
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
- efe5d55: Choosing "Only people I approve" no longer cuts off everyone who could read you. As an account going
  private keeps its followers, the people reading you until then stay approved; the page lists them,
  ticked, under the choice, so you untick only anyone who should ask first. That makes "everyone except
  one person" one step, without blocking them. `setReaders(actor, 'approved', keep?)` keeps everyone
  by default, or only the member ids in `keep`; the API's `PUT /v1/access/readers` keeps everyone.
- 99e6ff3: Members can take their memories with them, and bring them in. The memories file is now version 2,
  with each memory's id, the filter's reasons and when it last changed, and is described in
  docs/memories-format.md. A member's page imports a memories file from another server (each memory is
  placed again, private ones stay private, none is added twice) and downloads the same memories as
  plain text. The API has `GET /v1/memories/export` and `POST /v1/memories/import`, which takes files
  up to 8 MB. Core exports `memoriesFile`, `memoriesText`, `readMemoriesFile` and
  `Atrium.importMemories`.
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
- 59649eb: Your own assistant now reads your private side, as the pages always said it would:
  - **`recall_my_memories`** (MCP) takes the member's request and returns up to 10 of their own
    memories, shared and private, most relevant first. The server's instructions ask the assistant to
    call it before it plans, recommends, chooses or decides something for the member. Before this, the
    only way to read one's own memories was `list_my_memories`, which an assistant was told to use only
    when asked what is remembered, so private facts never shaped an answer.
  - **`Atrium.recall(member, { question, limit })`** in `@atrium-ai/core` does the same for
    applications. It reads only the member's own memories, so it records nothing in the audit log.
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
- 24df6ab: A second set of questions on the member's page, **What you like**, above **How you decide**: food
  you love and won't eat, what you'd rather not be given, something you've been wanting, a place to
  recommend, a book or film, what people come to you for, your style, a gadget you swear by, sport,
  and pets. They are what family and friends most often ask an assistant about someone, gifts above
  all, and each answer is placed shared or private like any memory. Both sections show the three
  still to answer, with the rest behind "Show more", and an answer returns to its own section. In
  `@atrium-ai/core` the questions are now `QUESTIONS`, each with a `group` (`'likes'` or
  `'decides'`), and `findQuestion(id)` finds one; these replace `DECISION_QUESTIONS` and
  `decisionQuestion`.

### Patch Changes

- 85f9a59: Signing in with a username that has no password, on Atrium for Cloudflare, no longer fails with a
  server error. The comparison that keeps unknown usernames as slow as wrong passwords ran 600,000
  rounds of PBKDF2 on the server, which Cloudflare Workers refuse; it now needs none, and a password a
  server cannot check is a failed sign-in, never an error.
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
- Updated dependencies [9fb9479]
- Updated dependencies [1ba2cb5]
- Updated dependencies [94f10e6]
  - @atrium-ai/filter@0.1.0
