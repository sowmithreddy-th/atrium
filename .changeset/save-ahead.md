---
"@atrium-memory/server": patch
---

Saving an answer no longer waits for the model: the next question shows at once while the answer is placed in the background, a line in the card says "Saving your answer…" then "Saved." (or why it was not saved, with **Try again** if it failed), and leaving the page while an answer is still saving asks first. The question itself is now in the page's main text colour.
