---
"@atrium-memory/core": minor
"@atrium-memory/store-sqlite": minor
"@atrium-memory/server": minor
---

The member page reads like a dashboard, and every page carries the Atrium brand:

- **Numbers at the top.** Memories (shared and private), who can read you or who is asking, connected
  assistants and recent look-ups, each linking to its part of the page, with a row of links to every
  section that stays in view as you scroll. Still no scripts.
- **Get started.** A new member sees three steps that tick themselves off: add facts, connect an
  assistant, connect with someone. An administrator sees a fourth, inviting people, first. **Hide
  these steps** removes them for good (`AtriumStore.hideGuide` / `guideHidden`; the store adds
  `members.guide_hidden_at`).
- **Brand.** The Atrium mark tops every page the server draws, and the accent is the website's
  terracotta instead of blue.
