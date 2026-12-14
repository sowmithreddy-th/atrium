---
"@atrium-memory/core": minor
"@atrium-memory/server": minor
---

Your own assistant now reads your private side, as the pages always said it would:

- **`recall_my_memories`** (MCP) takes the member's request and returns up to 10 of their own
  memories, shared and private, most relevant first. The server's instructions ask the assistant to
  call it before it plans, recommends, chooses or decides something for the member. Before this, the
  only way to read one's own memories was `list_my_memories`, which an assistant was told to use only
  when asked what is remembered, so private facts never shaped an answer.
- **`Atrium.recall(member, { question, limit })`** in `@atrium-memory/core` does the same for
  applications. It reads only the member's own memories, so it records nothing in the audit log.
