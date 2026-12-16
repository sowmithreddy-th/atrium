# @clonaar/client

## 0.1.0

### Minor Changes

- 4dc6b1b: Add a typed TypeScript client for the Clonaar Memory server, for members and administrators.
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

### Patch Changes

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
