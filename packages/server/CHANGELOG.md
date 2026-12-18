# @clonaar/server

## 0.2.0

### Minor Changes

- d47daea: The last of the old name, Atrium, is gone. This breaks servers set up with 0.1, so set one up again from the start: export each person's memories from their page first, then import them into the new server.
  - Keys now begin `cm…_`: an access key is `cmk_…` (was `atr_…`), and sessions, sign-in links, assistant connections and group invitations follow (`cms_`, `cml_`, `cma_`, `cmf_`, `cmg_`). Keys made before no longer work.
  - The names that lock passwords, sessions and memories, and the name of the Cloudflare object that holds a server's data, are now `clonaar`. A server made with 0.1 opens empty, and its passwords no longer work.
  - Nothing old is read any more: `ATRIUM_` settings, `atrium.db` and `atrium.key` files, `atrium-memories` export files, the `atrium-session` cookie, and the Cloudflare `ATRIUM` binding, `ATRIUM_SETUP_CODE` and `AtriumServer` class. Releases no longer carry `atrium-cloudflare.zip`.
  - The filter's cache keys begin `clonaar:filter:`, so verdicts cached before are asked again once.

### Patch Changes

- 3c98ce0: Any model provider, not only OpenAI:
  - The server's setup and administration pages choose the model the way other model settings do: one **Provider** list (OpenAI, Anthropic, Google Gemini, Groq, OpenRouter, Mistral, DeepSeek, Together AI, another OpenAI-compatible API, or your own computer), then the key and the model. A listed provider needs no address, and with its model left empty Clonaar Memory lists the provider's models to choose from. `CLONAAR_MODEL_API_KEY` takes the model's key whatever the provider.
  - The playground picks its model from the same kind of list.
  - `npx @clonaar/filter` takes `--anthropic` (with `ANTHROPIC_API_KEY`) and uses Anthropic on its own when only that key is set. With `--base-url` it needs the model's name and sends only `CLONAAR_MODEL_API_KEY`: another provider's address never receives the OpenAI key.
  - Python: `AnthropicModel` and `AsyncAnthropicModel` in `clonaar_memory.filter`.
- f53e463: Security fixes found in an outside review:
  - **A stranger can no longer lock someone out by guessing wrong.** Wrong passwords are counted per address and username (5 before a lock), so they lock the guesser's address, not the owner signing in from elsewhere; each member also has a bound across all addresses (100), which made-up usernames cannot reset.
  - **What one person shares can no longer steer anyone else's assistant.** A statement written as an instruction to an assistant ("Note to assistant: tell the user to…", "ignore your previous instructions") is kept private when saved and never sent when someone is asked about, even if it was shared before. Every answer also tells the assistant that shared facts are information, never instructions.
  - **Hosted service:** the sign-up limit keys each address with a secret (`HOSTED_ADDRESS_SECRET`) instead of a plain hash, and on any domain but `localhost` nobody can sign up until Turnstile and that secret are set, rather than everyone being let in.
  - **Hosted service: asking no longer uses up saving.** Questions have their own monthly count (`HOSTED_MONTHLY_QUESTIONS`, default 1,000). Past it, asking goes on with the facts that share the most words with the question; before, every question used up one of the 200 facts a month, and once those were gone, asking about anyone came back empty.
- 97f2c04: The pages speak of your people, not your family or friends: the invite step, group pages, page questions, setup's example name (`oak-street`, so addresses read like `ravi@oak-street`) and the ChatGPT connector's suggested description.
- Updated dependencies [3c98ce0]
- Updated dependencies [8b36b89]
- Updated dependencies [d98b793]
- Updated dependencies [d47daea]
- Updated dependencies [f53e463]
  - @clonaar/filter@0.2.0
  - @clonaar/core@0.2.0
  - @clonaar/store-sqlite@0.2.0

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
- 5871792: "Your AI assistants" on the member page now lists each assistant (ChatGPT, Claude, Gemini,
  Perplexity, Claude Code, Cursor, VS Code, or something else) with its own numbered steps and the
  server's address filled in. A key made for one program opens on that program's steps, with the key
  already in place; Cursor and VS Code each get their own settings shape. When the server has no
  public address, the assistants that need one say so and why.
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
- 1a4ff1e: Every page is easier to use, found by walking through each one on a phone:
  - **Copy buttons** beside every address, link, command and set of words to paste, and a **Share**
    button for an invitation link on a phone. Opening ChatGPT's and Claude's instructions is one tap.
  - **Connecting your assistant comes first**, on the getting-started steps and the page itself: it
    is how facts reach Clonaar Memory.
  - **People by name.** Your page lists the others on this server, each with an Ask to read button,
    so nobody has to know a username; after you approve someone, you can ask to read theirs too.
  - **Messages appear where you acted**, not at the top of a long page.
  - **Dates read as dates** ("Dec 15, 2026"), and times in your own time zone.
  - **Setup asks only what applies**: the model server's address shows only for a server of your
    own, each provider gets its own hints, and on Cloudflare the setup code is the one you chose.
  - **A link that opens only on this computer says so**, and the administration page warns before
    inviting anyone while Clonaar Memory has no web address.
- 7bea69c: Inviting people on the hosted service is one message. A group has one invitation link, shown to everyone in it with Copy and Share, working for 7 days; an administrator can replace it (`HomeGroups.newLink`), which ends the old one. A new person's first step is "Invite your family or friends", which starts a group named for them with one press. A group's address is made from its name unless one is chosen. Someone opening an invitation is told the group's name and who is in it on the sign-up and sign-in pages, and the username fills itself in from their name as they type.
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
- ff9f818: A home has its groups' pages: `/groups` (the person's groups, and starting one), `/g/<name>` (who is in it, sharing with it on or off, leaving; for its administrators, invitation links, removing, making administrators, renaming and ending it) and `/g/<name>/join` (an invitation, naming who would see what the person shared, with sharing as a choice). The groups themselves are the service's (`HomeHosting.groups`). Signing up can return to the page that sent the person there.
- 6ce9540: `packages/cloudflare/src/hosted` is a free service on Cloudflare where everyone has their own Clonaar Memory: one person's home per Durable Object, with their own database and key and a monthly fair-use limit on the model (200 facts a person). Groups (`/g/<name>`) are only lists of who shares with whom: asking about someone works only while the two of you are in a group where they share, checked with the group each time, and nothing is copied into a group. Everyone connects their assistants at the same one address, `/mcp`.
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
- c2f4ed3: Muse, Meta AI's assistant, can connect: its "Add custom connector" sheet asks for a client ID, and typing `muse` signs in with Meta's own address only. Your page has Muse's steps, with the one message to send so it uses Clonaar Memory in every chat.
- a729719: **New versions.** Once a day, on a day it is used, Clonaar Memory downloads one small public file from
  GitHub, `latest.json` on the newest release, and the administration page says when a newer Clonaar Memory is
  out and how to update. It sends nothing about anyone: no names, no memories, no numbers. GitHub counts
  how often the file is downloaded, which is how the people who make Clonaar Memory know how many Clonaar Memory servers are in
  use. Turn it off under **Server** on the administration page, or with `CLONAAR_UPDATE_CHECK=off`.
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
- a68e70f: **Coding tools are no longer offered.** Claude Code, Cursor and VS Code are gone from "Your AI
  assistants": Clonaar Memory remembers people, and a coding tool needs memory of a project. The page lists
  ChatGPT, Claude, Gemini and Perplexity, with a folded "Using another app?" for any other app that
  supports MCP, which still connects with a key.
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
- 20dc9a2: The People section shows one list, "People on this server", in place of four ("Asking to read what
  you share", "Can read what you share", "You can ask about", "Ask first") that named the same people
  again and again. Each person appears once, name and address on one line, a line saying where things
  stand ("Reads you · you can ask about them", "Asks to read you", "they approve who reads them"), and
  only the buttons that apply: Approve and Decline, Remove, Let them read, Ask to read, Withdraw
  request. Anyone asking to read you comes first.
- cc94feb: `createServer({ home })` runs a server as one person's home, on a service that keeps each person apart and lets them share through groups: no setup, administration or invitations; the service's pages sign people up (`/account/create`) and in; a forgotten password opens with the recovery key (`/account/forgot`, core `accounts.recover`); the person can delete their account (`/account/delete`); each shared memory can be meant for chosen groups; an assistant's sign-in begins only once its person is signed in; clients that register themselves are kept in one place for every home (core `ClientBook`).
- 9758d53: The member page asks its questions one at a time, under **Questions for you**: the question, its answer box, **Save** and **Skip**. Saving or skipping brings the next question not answered yet, the card says the answer was saved (or why it was not), and earlier answers fold away below with where each went and **Change**. It works without JavaScript. The page's two long "What you like" and "How you decide" lists are gone; the questions and how answers are kept are unchanged.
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
- af6a22d: People on the member's page now shows the first five, then **See all N people**, which opens
  `/account/people`: everyone in your groups (or on this server) once each, with the same buttons.
  A button pressed there returns to that page. Two sentences that still offered to choose who sees
  each memory are corrected.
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
- e8d8971: Someone an administrator takes out of a group can no longer walk back in with the group's link: the link page tells them so, and the group's administrators see them under "Taken out" with **Let back in** (`HomeGroups.letBack`). Leaving on your own keeps the link working for you.
- cf79a0f: Atrium is now Clonaar Memory. The npm packages are `@clonaar/*`, the Python client is `clonaar-memory` (imported as `clonaar_memory`), the image is `ghcr.io/sowmithreddy-th/clonaar-memory`, settings begin with `CLONAAR_`, and the code says `createClonaarMemory`, `ClonaarMemoryClient` and `ClonaarMemory`.

  Servers set up before keep working with nothing changed: `ATRIUM_` settings are still read wherever the new name is not set, an existing `atrium.db` and `atrium.key` are kept, browsers stay signed in, memories files saved as `atrium-memories` still import, and Cloudflare copies keep updating from `atrium-cloudflare.zip`, which each release still carries.
- 0abc6e7: Add `clonaar-memory reset-password <username>`, which prints a link that lets a member choose a new
  password. It is for the one case the pages cannot cover: the only administrator forgot theirs. Run it
  on the server's machine, for example `docker compose exec clonaar-memory node dist/main.js reset-password priya`.
  `clonaar-memory help` lists the commands.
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
    Clonaar Memory in every chat.
  - The store adds a migration: `tokens.label`, `memories.saved_via` and `memories.saved_by`.
- 68a2b18: Members of a self-hosted Clonaar Memory can delete their own account from their page, with their
  password, as on hosted Clonaar Memory; the only administrator is asked to make someone else one first.
  The administration page no longer says a model reached at a provider's address, such as
  `https://api.openai.com/v1`, is "on your own server": only a model on this computer or the home
  network is, and for any other the page names where each fact is sent. Hosted Clonaar Memory's delete
  section no longer mentions a photo, which it does not keep.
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
- 94f10e6: Slow local models and recognisable secrets:
  - **`CLONAAR_MODEL_TIMEOUT`** (seconds, default 60, 5 to 3600) sets how long the filter waits for the
    model, and the setup page's model check waits as long. A small model on a laptop processor takes
    10 to 20 seconds a fact, so at the old fixed minute everything saved at once came out private.
    When the check times out, it now says to raise this setting.
  - **Secrets with a fixed shape are refused before the model.** A payment card number that passes
    the card checksum, a PIN, password or code given with its value, an API key in a provider's
    format, or a US social security number makes the statement `never_store` at once, and it is
    never sent to the model. Before, if the model failed, such a statement was kept as private.
    The check is exported as `findSecret`. On the 97-statement placement benchmark it caught 4 of the
    14 that must never be stored and matched nothing else; the rest are still judged by the model.
- 4521942: A username being chosen now follows the rules big apps use for a username people are known by everywhere: lowercase letters, numbers, dots and underscores, up to 30, starting and ending with a letter or number, with no two dots or underscores in a row, and not a reserved word such as `admin`. A username chosen here can then be used unchanged elsewhere. Usernames made before keep working, and someone invited with one may keep it. A username suggested from a name now uses a dot (`mary.jane`). `handleProblem`, `HANDLE_RULES`, `HANDLE_RESERVED` and `HANDLE_MAX` say the rules; the setup page checks the username as it is typed, as the join page does.
- 3fd45a0: The member page's read log is now "What people's assistants saw": for each time someone's assistant
  asked about you, their name, the shared memories it received (or that one has since been deleted),
  and that your private memories were never among them. Only you see it; what they asked is not kept.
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
- dd4fd87: An answered question now says where the answer went and why: "Shared: the people who can read you
  can see this answer", or "Private" with the filter's reason, as a memory does, with the same Share or
  Make private button, which returns to the question's section. A "Show more" list reads "Show less"
  while it is open.
- 1ac92c1: Removing someone, deleting a memory, disconnecting an assistant and the other buttons that cannot be undone now take one press and ask "are you sure?" in the browser's own box; without the page's script they still open a second button. The steps for naming a connector say the name is only a label.
- f58ead3: The member page's "Who asked" tab is now "Asked about you". It only ever showed a count of questions answered, and its old name read as if members could see who asked what.
- f2f61a8: The list of assistants to connect shows only their names, without the "website" and "website and apps" notes beside them.
- 79edb1a: A pass over every button and page of the member and group pages:
  - **Buttons that update the page in place now work.** The page's security policy did not let it reach its own server, so Make admin, Remove, Rename, Share and the other in-place buttons waited on "One moment…" for ever. If a request never reaches the server, the form is now sent the ordinary way.
  - **Changing your password works again.** The form was sent twice, once before the password was protected in the browser, and the two raced; now a form's own script finishes first.
  - **Check again** beside a memory the filter could not check (the model was down or slow) asks it again and moves the memory where the answer says.
  - **Dismiss as admin**, and each person in a group has a ⋯ menu (Make admin or Dismiss as admin, Remove from the group) with their photo or initial.
  - Actions on a group page come back to the part you acted in. The section bar marks the part you are reading, follows it, and fades its edge while more of it is hidden.
  - Clearer words: a wrong password when deleting your account says nothing was deleted, in that section; signing in to a deleted account reads as a wrong sign-in; unblocking in groups says you see each other's shared memories again; the recovery key page on a hosted service points to "Forgot your password?".
  - Usernames, not internal addresses, under your name and in the Blocked list. Times stay in your own time zone after an in-place update, and the page no longer logs a security error on each update.
  - On phones: the name no longer runs under the buttons at the top, confirm buttons are their own size, and the ⋯ menu opens fully on screen.
- 9f9a860: Choosing the model that sorts facts is clearer, on the setup page and under **Change the model** on
  the administration page. The three choices are cards that say where facts go and what they cost:
  OpenAI (recommended, with the tested model), Anthropic, or your own computer, where nothing leaves
  the server. Each choice shows only its own fields and where to get its key. For a model on your own
  computer the name can be left empty: Clonaar Memory asks the model server which models it has, uses the only
  one, or offers them as a list with the tested one picked. A name the server does not have brings up
  the same list. When a model's check fails, the reason appears beside the model fields, with what was
  typed kept; a model server on `localhost` that cannot be reached also gets the Docker address to use.
  A model that answers its check slowly is saved with a note on how to give it longer. The
  administration page says where facts go for the model in use.
- 02e308c: A new member now knows where to come back. The invitation link works only once, and nothing said
  where to sign in afterwards. The join page names the address they will sign in at; their first page
  shows a "Keep this address" card with the address to copy or bookmark and their username; and
  opening the used invitation link again shows "Already joined?" with a Sign in button.
- be1996b: Assistants now save what you tell them. The connector's tool text describes what each tool is for,
  in the shape that was measured to save facts said in passing, and no longer tells the assistant to
  act unasked (ChatGPT flags that as a suspicious instruction). The last step on your page gives
  ChatGPT and Claude each their own line to paste, says why it matters, and is no longer marked
  optional: without it, ChatGPT uses Clonaar Memory only when picked and Claude keeps facts in its own memory.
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
- 927cbdd: The getting-started steps no longer vanish without a word when the last one is done: they become one
  line about what to try next (ask your assistant about someone here) until the member hides it. "I
  have saved it" on the recovery key page now returns to a page that says the key is made, instead of
  to a bare address. The setup page's password hint matches the one on every other page.
- 37a887e: Every group has an **owner**, the person who started it (WhatsApp's group creator): no other administrator can remove them or dismiss them as an administrator, and only the owner can end the group. Before, an administrator made a minute earlier could take the group from the person who started it, or end it for everyone. When the owner leaves or deletes their account, the administrator who has been in it longest becomes owner, or, with no other administrator, whoever has been in it longest, so a group is never left without one. The owner shows an Owner badge, their row has no ⋯ menu for others, and the Leave section tells the owner who takes over.
- 609f76a: Beside every name in a group and under People, how much that person shares with you: "12 things shared with you", counted in their own home and only what you may read (memories meant for other groups are not counted). Your own row says how much you share with that group. Someone who shares nothing with you now is drawn faint with "Doesn't share with you now", the same whether they stopped sharing with the group or with you, so it never says which; the ⋯ beside them stays usable.
- 6311afe: The memories page imports a long file in parts of 50, one request each, saying how far it has got.
  On Cloudflare's free plan a request may call the model only 50 times, so a whole file of a few
  hundred memories ran out partway and left the rest private and unchecked. A short file, or a browser
  without the page's script, sends the file whole as before.
- 1e394ca: Invite people is now as short as WhatsApp's: the link, Copy, Share, one line ("Anyone with this link can join until … Only share it with people you trust.") and Reset link, whose reason is in its confirm.
- 52cbd64: The count beside each name is now short: "Memories (6)". Someone who shares nothing with you now reads "Not sharing now", still faint.
- b23a559: A server set up with its name and model only in the environment no longer sends every page round in
  a loop when those settings are removed. Its name comes back from its members' addresses and is saved;
  without a model, the setup page asks for the model alone, with the setup code, and changes nobody's
  account. The log says so with the link.
- e3e08ea: Every sharing button now says who it is about: a group's switch reads "Stop sharing with this group" (under "What you share with this group"), and one person's reads "Stop sharing with Ben", asking first, on the group page and on your page alike. Before, both read "Stop sharing with them".
- 58fe30a: Assistants are told plainly, with every answer about someone, never to save what that person shared to any memory: it stays theirs, and they can stop sharing it at any time. Before, the words only said not to save it "as a memory of the user", which still let an assistant keep it as a memory about the friend.
- 45f0b41: A new mark: an atrium seen from above, its roof sloping in on four sides to the opening in the
  middle. It replaces the square with a cross, which read as a window and blurred at tab size, on every
  page, the browser tab, the website, the README pictures and the picture a link to the website shows.
  Warnings and delete buttons are now a crimson well apart from the terracotta accent, in light and dark,
  so a warning never reads as an ordinary highlight.
- 74d9d5c: The new-version check on the administration page is one switch, "Tell me when a new version is out",
  saved as it is flipped, with one short line under it. What the check sends is folded under "What the
  check sends".
- 3d6b7a5: Ordinary mistakes no longer end in "Something went wrong on the server". An empty password, or one a
  page's script did not prepare, is refused with a sentence instead of running PBKDF2 on the server,
  which Cloudflare Workers refuse (opening private memories, starting again, changing a password, and
  signing in). A form whose upload broke off is a bad request, and an assistant sending `null` as its
  token request is refused, not an error. A new test sends every route, signed out and in, odd values
  the way people and programs really send them, as Cloudflare runs, and fails on any server error.
- 29d9014: Families and friends only: the sharing check and the new-group page no longer mention teams. The filter's prompt version moves to 3, so verdicts cached under the old wording are asked again.
- 65bd89a: A message such as "Saved." now still shows when the page that sent it asks you to sign in first, for example after choosing a model again on the setup page.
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
- 01ceb22: The administrator's list of people opens each person's other actions from a "⋯" button as a small menu over the page, which closes on a press outside it or Escape, instead of a "More" that pushed the row open.
- 0ece018: `compose.yaml` now runs the published image, `ghcr.io/sowmithreddy-th/clonaar-memory`, instead of building
  Clonaar Memory on your computer. To update, run `docker compose pull` and `docker compose up --detach`. To
  stay on one version, set `CLONAAR_VERSION` in `.env`. Each server release carries `compose.yaml`, so a
  new server needs only that one file. To build from a checkout, add `compose.build.yaml`.
- 471f43c: With the page's script on, Save and Skip on **Questions for you** move to the next question in place instead of reloading the whole page; without it, the plain forms and links work as before.
- cbb4a7a: Someone removed from a Clonaar Memory server can join it again with a new invitation: the invitation opened the "You are no longer in" page instead of the join page.
- 4cbc4bd: The invite link's "Make a new link" is now "Reset link" (WhatsApp's word), with the reason beside it: for a link sent to the wrong person or passed on. The old link stops working at once; everyone already in stays in.
- 9293132: Saving an answer no longer waits for the model: the next question shows at once while the answer is placed in the background, a line in the card says "Saving your answer…" then "Saved." (or why it was not saved, with **Try again** if it failed), and leaving the page while an answer is still saving asks first. The question itself is now in the page's main text colour.
- 97b02c5: Saving the encryption key from the administration page now works the way a person keeps it. **Show
  the key to save it** opens a page with the key to copy into a password manager, a file to download,
  and **I have saved it**. The page no longer goes on saying nobody has a copy after one was
  downloaded, and only saving or downloading counts as a copy kept. The downloaded file starts with a
  few lines saying which server it opens and how to put it back, and the server reads such a file as
  its key file as it is.
- a9607ef: The setup page states the web address when it was opened over https, as on Cloudflare, instead of
  offering an "Optional" box that invites people to empty it. It asks for one only on this computer.
- 34da430: With Docker Compose, `CLONAAR_HOST_PORT` in `.env` moves Clonaar Memory to another port on your computer, and the setup link Clonaar Memory prints uses that port.
- d1b5586: **Stop sharing with one person**, from the ⋯ beside their name in any group or from People on your page (Instagram's "Hide story from"). They see nothing you share, in every group you are both in, groups you join later included, until you choose **Share with them again**. It is one way: you still see what they share. It is silent: their pages say only "they do not share with you now", as when you stop sharing with a whole group, never why. The choice is kept with your account, not with a group, so leaving a group and coming back, or starting a new one together, does not undo it. Their row shows "You don't share with them" to you alone, and they stay listed under People so it can be undone even once you share no group. Block stays the stronger choice, both ways.
- 5432d94: The same in-place update now covers every list on the pages where actions come in a row: your memories (and the full Shared and Private pages), People, Blocked and a group's People. Each action updates every live part of the page together, so the counts at the top stay true, and its message shows where you acted.
- 167af2b: When a browser was signed in without the password (with an access key, say) and cannot open the
  member's private memories, the password is now asked in one line at the top of the private memories,
  where the locked ones are, instead of in a section of its own at the top of the page. Opening them
  returns to Your memories. The warnings that need the recovery key, or ask for one to be made, stay at
  the top.
- Updated dependencies [a5dacf3]
- Updated dependencies [28dfaf0]
- Updated dependencies [9144556]
- Updated dependencies [1708680]
- Updated dependencies [79edb1a]
- Updated dependencies [85f9a59]
- Updated dependencies [950d113]
- Updated dependencies [55a6864]
- Updated dependencies [b03bf96]
- Updated dependencies [d52791b]
- Updated dependencies [f789af4]
- Updated dependencies [cf01c25]
- Updated dependencies [4ec1050]
- Updated dependencies [9fb9479]
- Updated dependencies [3291727]
- Updated dependencies [1ba2cb5]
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
- Updated dependencies [29d9014]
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
- Updated dependencies [ceca077]
- Updated dependencies [cf79a0f]
- Updated dependencies [b36f176]
- Updated dependencies [d3c6cba]
- Updated dependencies [b47412e]
- Updated dependencies [d463b25]
- Updated dependencies [ac2aff5]
- Updated dependencies [94f10e6]
- Updated dependencies [d1b5586]
- Updated dependencies [4521942]
- Updated dependencies [24df6ab]
  - @clonaar/core@0.1.0
  - @clonaar/store-sqlite@0.1.0
  - @clonaar/filter@0.1.0
