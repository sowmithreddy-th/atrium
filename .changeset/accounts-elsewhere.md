---
"@atrium-ai/core": minor
"@atrium-ai/server": minor
---

A service that runs many Atriums can keep one account per person for all of them (`hosted.accounts`). The Atrium then sends signing in, invitations and the password and recovery key to the account's pages, and gives the service doors to set it up, hand a signed-in browser over (`/account/continue`), and let someone with an invitation join with their own username. The password the account keeps for each Atrium is a long random password key, so each member's lock on their private memories works as before. Assistants connecting to such an Atrium are approved by the person already signed in (`connections.approveAs`). Invitations there ask only for a name.
