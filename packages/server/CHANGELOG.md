# @atrium-ai/server

## 0.1.0

### Minor Changes

- a5dacf3: Add the members' web page at `/account`. Members sign in with their access key and manage their
  memories, approvals, blocks and connected assistants, and see who read what they share. Sign-in
  uses web sessions in core (`atrium.sessions`), stored in a new `web_sessions` table; signing a member
  out everywhere now also ends their web sessions.
- 5871792: "Your AI assistants" on the member page now lists each assistant (ChatGPT, Claude, Gemini,
  Perplexity, Claude Code, Cursor, VS Code, or something else) with its own numbered steps and the
  server's address filled in. A key made for one program opens on that program's steps, with the key
  already in place; Cursor and VS Code each get their own settings shape. When the server has no
  public address, the assistants that need one say so and why.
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
- 1a4ff1e: Every page is easier to use, found by walking through each one on a phone:
  - **Copy buttons** beside every address, link, command and set of words to paste, and a **Share**
    button for an invitation link on a phone. Opening ChatGPT's and Claude's instructions is one tap.
  - **Connecting your assistant comes first**, on the getting-started steps and the page itself: it
    is how facts reach Atrium.
  - **People by name.** Your page lists the others on this Atrium, each with an Ask to read button,
    so nobody has to know a username; after you approve someone, you can ask to read theirs too.
  - **Messages appear where you acted**, not at the top of a long page.
  - **Dates read as dates** ("Dec 15, 2026"), and times in your own time zone.
  - **Setup asks only what applies**: the model server's address shows only for a server of your
    own, each provider gets its own hints, and on Cloudflare the setup code is the one you chose.
  - **A link that opens only on this computer says so**, and the administration page warns before
    inviting anyone while Atrium has no web address.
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
- a729719: **New versions.** Once a day, on a day it is used, Atrium downloads one small public file from
  GitHub, `latest.json` on the newest release, and the administration page says when a newer Atrium is
  out and how to update. It sends nothing about anyone: no names, no memories, no numbers. GitHub counts
  how often the file is downloaded, which is how the people who make Atrium know how many Atriums are in
  use. Turn it off under **Server** on the administration page, or with `ATRIUM_UPDATE_CHECK=off`.
- a68e70f: **Coding tools are no longer offered.** Claude Code, Cursor and VS Code are gone from "Your AI
  assistants": Atrium remembers people, and a coding tool needs memory of a project. The page lists
  ChatGPT, Claude, Gemini and Perplexity, with a folded "Using another app?" for any other app that
  supports MCP, which still connects with a key.
- 4797750: Let AI assistants such as ChatGPT and Claude connect by signing in: an OAuth 2.1 authorization
  server with PKCE, client metadata documents, client registration and refresh token rotation, and
  routes for members to list and disconnect their assistants.
- 20dc9a2: The People section shows one list, "People on this Atrium", in place of four ("Asking to read what
  you share", "Can read what you share", "You can ask about", "Ask first") that named the same people
  again and again. Each person appears once, name and address on one line, a line saying where things
  stand ("Reads you · you can ask about them", "Asks to read you", "they approve who reads them"), and
  only the buttons that apply: Approve and Decline, Remove, Let them read, Ask to read, Withdraw
  request. Anyone asking to read you comes first.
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
- 0abc6e7: Add `atrium reset-password <username>`, which prints a link that lets a member choose a new
  password. It is for the one case the pages cannot cover: the only administrator forgot theirs. Run it
  on the server's machine, for example `docker compose exec atrium node dist/main.js reset-password priya`.
  `atrium help` lists the commands.
- ff3a3a2: A person's page no longer grows with every memory. It shows the five newest shared and private
  memories, and **See all** opens each kind on its own page, newest first, 100 at a time, with a
  search that matches every word in any order; its buttons return to that same search. The lists of
  people on a person's page show their first five, and the administrator's list of people its first
  twenty, with the rest behind **Show more**.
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
- 9eab2fe: Serve an MCP connector at `/mcp` with save_memories, ask_about_person, list_people and
  list_my_memories.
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
- 94f10e6: Slow local models and recognisable secrets:
  - **`ATRIUM_MODEL_TIMEOUT`** (seconds, default 60, 5 to 3600) sets how long the filter waits for the
    model, and the setup page's model check waits as long. A small model on a laptop processor takes
    10 to 20 seconds a fact, so at the old fixed minute everything saved at once came out private.
    When the check times out, it now says to raise this setting.
  - **Secrets with a fixed shape are refused before the model.** A payment card number that passes
    the card checksum, a PIN, password or code given with its value, an API key in a provider's
    format, or a US social security number makes the statement `never_store` at once, and it is
    never sent to the model. Before, if the model failed, such a statement was kept as private.
    The check is exported as `findSecret`. On the 97-statement placement benchmark it caught 4 of the
    14 that must never be stored and matched nothing else; the rest are still judged by the model.
- 3fd45a0: The member page's read log is now "What people's assistants saw": for each time someone's assistant
  asked about you, their name, the shared memories it received (or that one has since been deleted),
  and that your private memories were never among them. Only you see it; what they asked is not kept.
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

- dd4fd87: An answered question now says where the answer went and why: "Shared: the people who can read you
  can see this answer", or "Private" with the filter's reason, as a memory does, with the same Share or
  Make private button, which returns to the question's section. A "Show more" list reads "Show less"
  while it is open.
- 02e308c: A new member now knows where to come back. The invitation link works only once, and nothing said
  where to sign in afterwards. The join page names the address they will sign in at; their first page
  shows a "Keep this address" card with the address to copy or bookmark and their username; and
  opening the used invitation link again shows "Already joined?" with a Sign in button.
- be1996b: Assistants now save what you tell them. The connector's tool text describes what each tool is for,
  in the shape that was measured to save facts said in passing, and no longer tells the assistant to
  act unasked (ChatGPT flags that as a suspicious instruction). The last step on your page gives
  ChatGPT and Claude each their own line to paste, says why it matters, and is no longer marked
  optional: without it, ChatGPT uses Atrium only when picked and Claude keeps facts in its own memory.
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
- dbbae76: "Sign-in history" under Password is folded behind a toggle, like a security log, instead of always
  open. It opens by itself while a recent password reset may not have been the person's own, which is
  when the warning at the top of the page links to it.
- 6311afe: The memories page imports a long file in parts of 50, one request each, saying how far it has got.
  On Cloudflare's free plan a request may call the model only 50 times, so a whole file of a few
  hundred memories ran out partway and left the rest private and unchecked. A short file, or a browser
  without the page's script, sends the file whole as before.
- 3d6b7a5: Ordinary mistakes no longer end in "Something went wrong on the server". An empty password, or one a
  page's script did not prepare, is refused with a sentence instead of running PBKDF2 on the server,
  which Cloudflare Workers refuse (opening private memories, starting again, changing a password, and
  signing in). A form whose upload broke off is a bad request, and an assistant sending `null` as its
  token request is refused, not an error. A new test sends every route, signed out and in, odd values
  the way people and programs really send them, as Cloudflare runs, and fails on any server error.
- 635eac8: "Optional" beside a form label now sits on the label's own line, so the name and username boxes
  when inviting someone line up.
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
- f83fc3a: The new-password hint now says spaces between words are fine and none may start or end it.
- 0ece018: `compose.yaml` now runs the published image, `ghcr.io/sowmithreddy-th/atrium`, instead of building
  Atrium on your computer. To update, run `docker compose pull` and `docker compose up --detach`. To
  stay on one version, set `ATRIUM_VERSION` in `.env`. Each server release carries `compose.yaml`, so a
  new server needs only that one file. To build from a checkout, add `compose.build.yaml`.
- 4bc91b8: Under "Who can read what you share", Save lights up in the accent colour once the picked choice
  differs from the saved one, and goes plain again if you pick back.
- 9e0205e: Picking the other choice under "Who can read what you share" now says what will change before you
  press Save, in both directions: moving to everyone says everyone here will read you without asking
  (and that your approvals are kept for later); moving to approval shows the people to keep, or says
  others will ask first when nobody reads you yet.
- a9607ef: The setup page states the web address when it was opened over https, as on Cloudflare, instead of
  offering an "Optional" box that invites people to empty it. It asks for one only on this computer.
- 34da430: With Docker Compose, `ATRIUM_HOST_PORT` in `.env` moves Atrium to another port on your computer, and the setup link Atrium prints uses that port.
- Updated dependencies [a5dacf3]
- Updated dependencies [85f9a59]
- Updated dependencies [950d113]
- Updated dependencies [55a6864]
- Updated dependencies [b03bf96]
- Updated dependencies [d52791b]
- Updated dependencies [f789af4]
- Updated dependencies [9fb9479]
- Updated dependencies [1ba2cb5]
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
- Updated dependencies [94f10e6]
- Updated dependencies [24df6ab]
  - @atrium-ai/core@0.1.0
  - @atrium-ai/store-sqlite@0.1.0
  - @atrium-ai/filter@0.1.0
