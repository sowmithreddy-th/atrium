---
"@atrium-memory/core": minor
"@atrium-memory/store-sqlite": minor
"@atrium-memory/server": minor
---

People choose their own name and username when they join. The name and username an administrator
gives an invitation are now only suggestions: the page the link opens shows both, ready to change,
before the password. The name can be changed any time after, under **Your name** on the person's
page; the username stays once they join, because people and assistants find them by it. A password
reset link changes neither.

Core adds `atrium.chooseOwnName(token, { name, handle })` and `atrium.setDisplayName(actor, name)`.
Stores add `setDisplayName` and `changeIdBeforeJoining`, which moves a member who has no password
yet, and every row that names them, to a new id in one transaction.
