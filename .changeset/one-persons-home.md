---
"@atrium-memory/core": minor
"@atrium-memory/server": minor
---

`createServer({ home })` runs a server as one person's home, on a service that keeps each person apart and lets them share through groups: no setup, administration or invitations; the service's pages sign people up (`/account/create`) and in; a forgotten password opens with the recovery key (`/account/forgot`, core `accounts.recover`); the person can delete their account (`/account/delete`); each shared memory can be meant for chosen groups; an assistant's sign-in begins only once its person is signed in; clients that register themselves are kept in one place for every home (core `ClientBook`).
