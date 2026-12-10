---
"@atrium-ai/core": minor
"@atrium-ai/server": minor
"@atrium-ai/client": minor
"atrium-ai": minor
---

A fact a member already keeps is not saved again, whether typed on the page, saved by an assistant or
sent to the API, and neither is one said twice in one go. The same words count as the same fact
whatever the capitals, spacing or final full stop. It costs no call to the model, and the result is
`{ status: "already", memory }` with the memory kept before (the page says "Nothing new: that is
already saved"; an assistant hears `alreadySaved: true`).

Blocking says plainly why it did not work: "There is no one with that username on this Atrium" or
"You cannot block yourself", in place of general messages, and the box suggests the people here as
you type.
