---
"@atrium-memory/core": minor
"@atrium-memory/filter": minor
"@atrium-memory/store-sqlite": minor
"@atrium-memory/server": minor
"@atrium-memory/client": minor
---

A new fact that changes an earlier one now replaces it, so the two do not contradict each other for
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
fact is kept as before. `AtriumStore` gains `setReplaced` and a `replaced` filter on `listMemories`,
and the SQLite store adds two columns.
