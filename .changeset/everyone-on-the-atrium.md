---
"@atrium-memory/core": minor
"@atrium-memory/store-sqlite": minor
"@atrium-memory/server": minor
"@atrium-memory/client": minor
---

Everyone on the same Atrium can now read each other's shared memories, with nothing to request or
approve: an Atrium is one family's or group of friends' own server, and being invited is the trust
step. Before, two people needed four steps (ask, approve, ask back, approve) before either could ask
about the other. Private memories are unchanged: never shown to anyone. A person who wants more
control chooses "Only people I approve" under People on their page (`PUT /v1/access/readers`,
`access.setReaders()` / `access.set_readers()`), and approvals given earlier are kept for that
choice. A block still ends everything both ways. The People section now shows who can read you, who
you can ask about, and, only for people who approve their readers, who to ask first; the
getting-started steps lose "Connect with someone". The assistant's `list_people` lists everyone the
member may ask about.
