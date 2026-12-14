---
"@clonaar/server": patch
---

Assistants now save what you tell them. The connector's tool text describes what each tool is for,
in the shape that was measured to save facts said in passing, and no longer tells the assistant to
act unasked (ChatGPT flags that as a suspicious instruction). The last step on your page gives
ChatGPT and Claude each their own line to paste, says why it matters, and is no longer marked
optional: without it, ChatGPT uses Clonaar Memory only when picked and Claude keeps facts in its own memory.
