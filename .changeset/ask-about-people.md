---
"@clonaar/server": minor
"@clonaar/core": minor
"@clonaar/filter": minor
---

Asking about people now works the way a plan for a group needs, and sends only what the question needs.

- **Several people in one call.** The assistant tool is now `ask_about_people`: everyone a question is about, up to 6 (a dinner, a trip, a gift from all of them), each checked on their own. Someone who cannot be asked reads `available: false`, whatever the reason. Core has `askMany`. The instructions to paste into each assistant name the new tool; paste them again. An assistant keeps the list of tools it saw when it connected: in Claude, open Plugins, press ⋯ beside Clonaar Memory and choose Refresh tools list; in ChatGPT, start a new chat, and if it still reports a missing tool, in ChatGPT open Settings → Plugins → Clonaar Memory, choose Uninstall and add it again. Until then it reports "Tool not found".
- **Only what bears on the question.** The server's model reads each person's shared facts against the question and sends at most 5, most useful first, instead of the 10 that shared the most words with it. If the model cannot check just then, nothing is sent and the answer says Clonaar Memory could not check (`could_not_check` in the tool, `unchecked: true` from `POST /v1/ask`), so it is never mistaken for "shared nothing". The filter has `selectRelevant`; a `Placer` without it keeps the word ranking. `POST /v1/ask` now returns 5 by default.
