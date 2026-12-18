# @clonaar/cloudflare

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
- Updated dependencies [d47daea]
- Updated dependencies [f53e463]
- Updated dependencies [97f2c04]
  - @clonaar/server@0.2.0
  - @clonaar/core@0.2.0
  - @clonaar/store-sqlite@0.2.0

## 0.1.0

### Minor Changes

- 9144556: All of Clonaar Memory is now licensed under the Apache License 2.0. The server, core, storage and Cloudflare packages were under the GNU AGPL v3.0; the filter and the clients already were Apache 2.0.
- adbc635: Hosted Clonaar Memory: one account per person for every group they are in. The service's site now has
  sign-up, sign-in, a recovery key, "Your Clonaar Memory servers" and "Start a Clonaar Memory server"; a username is unique across
  the service, and an invited person joins with the account they already have. Each group's password
  for the person is a random key kept locked in their account, so their private memories stay theirs.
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
- cf79a0f: Atrium is now Clonaar Memory. The npm packages are `@clonaar/*`, the Python client is `clonaar-memory` (imported as `clonaar_memory`), the image is `ghcr.io/sowmithreddy-th/clonaar-memory`, settings begin with `CLONAAR_`, and the code says `createClonaarMemory`, `ClonaarMemoryClient` and `ClonaarMemory`.

  Servers set up before keep working with nothing changed: `ATRIUM_` settings are still read wherever the new name is not set, an existing `atrium.db` and `atrium.key` are kept, browsers stay signed in, memories files saved as `atrium-memories` still import, and Cloudflare copies keep updating from `atrium-cloudflare.zip`, which each release still carries.

### Patch Changes

- 7bea69c: Inviting people on the hosted service is one message. A group has one invitation link, shown to everyone in it with Copy and Share, working for 7 days; an administrator can replace it (`HomeGroups.newLink`), which ends the old one. A new person's first step is "Invite your family or friends", which starts a group named for them with one press. A group's address is made from its name unless one is chosen. Someone opening an invitation is told the group's name and who is in it on the sign-up and sign-in pages, and the username fills itself in from their name as they type.
- 6ce9540: `packages/cloudflare/src/hosted` is a free service on Cloudflare where everyone has their own Clonaar Memory: one person's home per Durable Object, with their own database and key and a monthly fair-use limit on the model (200 facts a person). Groups (`/g/<name>`) are only lists of who shares with whom: asking about someone works only while the two of you are in a group where they share, checked with the group each time, and nothing is copied into a group. Everyone connects their assistants at the same one address, `/mcp`.
- 8bb1d19: Inviting someone is one button: **Create invite link**, with no name or username to type. Whoever opens the link chooses their own name and username. Until then the invitation shows on the administration page as a link, with **New link** and **Cancel**, and nobody else sees it or can ask about it. Usernames starting `invited.` are kept for invitations.
- c2f4ed3: Muse, Meta AI's assistant, can connect: its "Add custom connector" sheet asks for a client ID, and typing `muse` signs in with Meta's own address only. Your page has Muse's steps, with the one message to send so it uses Clonaar Memory in every chat.
- e8d8971: Someone an administrator takes out of a group can no longer walk back in with the group's link: the link page tells them so, and the group's administrators see them under "Taken out" with **Let back in** (`HomeGroups.letBack`). Leaving on your own keeps the link working for you.
- Updated dependencies [a5dacf3]
- Updated dependencies [28dfaf0]
- Updated dependencies [dd4fd87]
- Updated dependencies [9144556]
- Updated dependencies [1708680]
- Updated dependencies [1ac92c1]
- Updated dependencies [f58ead3]
- Updated dependencies [f2f61a8]
- Updated dependencies [5871792]
- Updated dependencies [79edb1a]
- Updated dependencies [9f9a860]
- Updated dependencies [85f9a59]
- Updated dependencies [950d113]
- Updated dependencies [02e308c]
- Updated dependencies [be1996b]
- Updated dependencies [55a6864]
- Updated dependencies [b03bf96]
- Updated dependencies [1a4ff1e]
- Updated dependencies [7bea69c]
- Updated dependencies [d52791b]
- Updated dependencies [f789af4]
- Updated dependencies [cf01c25]
- Updated dependencies [4ec1050]
- Updated dependencies [93ef523]
- Updated dependencies [dbbae76]
- Updated dependencies [927cbdd]
- Updated dependencies [37a887e]
- Updated dependencies [ff9f818]
- Updated dependencies [6ce9540]
- Updated dependencies [adbc635]
- Updated dependencies [609f76a]
- Updated dependencies [aa4179f]
- Updated dependencies [6311afe]
- Updated dependencies [1e394ca]
- Updated dependencies [8bb1d19]
- Updated dependencies [e2b8bc7]
- Updated dependencies [00e368d]
- Updated dependencies [52cbd64]
- Updated dependencies [99e6ff3]
- Updated dependencies [b23a559]
- Updated dependencies [c2f4ed3]
- Updated dependencies [f854aef]
- Updated dependencies [e3e08ea]
- Updated dependencies [58fe30a]
- Updated dependencies [45f0b41]
- Updated dependencies [a729719]
- Updated dependencies [74d9d5c]
- Updated dependencies [75ae53b]
- Updated dependencies [a68e70f]
- Updated dependencies [f25aab0]
- Updated dependencies [3d6b7a5]
- Updated dependencies [29d9014]
- Updated dependencies [65bd89a]
- Updated dependencies [4797750]
- Updated dependencies [451c425]
- Updated dependencies [20dc9a2]
- Updated dependencies [cc94feb]
- Updated dependencies [9758d53]
- Updated dependencies [635eac8]
- Updated dependencies [af9dff6]
- Updated dependencies [4170394]
- Updated dependencies [994d2bb]
- Updated dependencies [9360fab]
- Updated dependencies [f83fc3a]
- Updated dependencies [f6ae99d]
- Updated dependencies [e1a0f13]
- Updated dependencies [01ceb22]
- Updated dependencies [af6a22d]
- Updated dependencies [d6e8de5]
- Updated dependencies [0ece018]
- Updated dependencies [471f43c]
- Updated dependencies [59649eb]
- Updated dependencies [e8d8971]
- Updated dependencies [cbb4a7a]
- Updated dependencies [cf79a0f]
- Updated dependencies [4cbc4bd]
- Updated dependencies [0abc6e7]
- Updated dependencies [9293132]
- Updated dependencies [97b02c5]
- Updated dependencies [ff3a3a2]
- Updated dependencies [b36f176]
- Updated dependencies [68a2b18]
- Updated dependencies [9eab2fe]
- Updated dependencies [a9607ef]
- Updated dependencies [d3c6cba]
- Updated dependencies [34da430]
- Updated dependencies [b47412e]
- Updated dependencies [d463b25]
- Updated dependencies [ac2aff5]
- Updated dependencies [94f10e6]
- Updated dependencies [d1b5586]
- Updated dependencies [5432d94]
- Updated dependencies [167af2b]
- Updated dependencies [4521942]
- Updated dependencies [3fd45a0]
- Updated dependencies [24df6ab]
  - @clonaar/core@0.1.0
  - @clonaar/store-sqlite@0.1.0
  - @clonaar/server@0.1.0
