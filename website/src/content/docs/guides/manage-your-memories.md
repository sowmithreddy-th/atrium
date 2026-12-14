---

title: Manage your memories
description: See what Clonaar Memory keeps about you, change where it is placed, choose who reads you and connect assistants.
---

Every member has a web page at `/account` on their server, such as
`https://clonaar.example.com/account`. The invitation link your administrator sends you lets you
check your name and username, which they only suggested, and choose your password. Then you sign in
with your username and password. If you forget it, ask them for a new link.

Your name is what everyone on your server, and their assistants, know you by; change it any time
under **Your name** on your page. Your username stays once you join, because people and assistants
find you by it.

## What you can do there

The top of the page sums things up: how many memories you have and how many are shared, who can
read you (or who is asking, when someone is), your connected assistants, and how often people's
assistants looked you up. Each number links to its part of the page, and a row of links below them
jumps to the rest. A new member also sees **Get started**, three steps (four for the administrator,
who starts by inviting people) that tick themselves off as they are done. When all are done, it
says what to try next. **Hide these steps** removes them for good.

- **Add memories**: write facts about yourself, one per line. The page tells you how many were shared,
  kept private and refused. A fact you already have is not saved twice, even in other words.
- **Keep facts up to date**: when a new fact changes an old one ("Moved to Delhi" after "Lives in
  Pune"), the old one is set aside under **Replaced**, so nobody reads it any more, your assistants
  included. Restore it there if the change was wrong. Delete the newer fact and the old one comes
  back. When Clonaar Memory is not sure two facts clash, it keeps both.
- **Answer a few questions**: ten about what you like, such as food you love and won't eat or a
  gift you would rather not get, and ten about how you choose, such as what is worth paying more
  for. When someone asks their assistant about you, your own answer beats a guess. Each answer is
  placed shared or private like any memory, and a new answer replaces the old one. An answer that
  changes something you saved before sets that fact aside under **Replaced**, as a saved fact does.
- **See every memory** with its placement, where it was saved from (this page, the API, or the
  assistant that saved it) and, for a private one, the reason in plain words.
- **See what your assistants saved**: how many memories each assistant saved in each of the last 14
  days. An assistant saves only when it judges a fact worth keeping, so this is how you tell a quiet
  assistant from a broken connection.
- **Take your memories with you**: download them as a file, with where each one is placed, or as
  plain text to paste into any assistant's memory. Import a file from another server on the same
  page: each memory is checked again, private ones stay private, and none is added twice. See
  [the memories file](../../reference/memories-file/).
- **Find a memory.** Your page shows the five newest shared and private ones. **See all** opens every
  one of that kind, newest first, with a search box that matches every word you type, in any order.
- **Move a memory** between shared and private. Your choice is final: the filter will not change it.
- **Delete a memory.** It is gone for good.
- **Choose who can read what you share**: everyone on this server (the default), or only people you
  approve. In the second case you see who asked, and approve, decline or remove them.
- **Ask for access** to someone else's shared memories, or stop reading someone.
- **Block someone**: removes all access between you in both directions.
- **See how many questions** what you share answered in the last 30 days. Clonaar Memory never keeps who
  asked or what, and your private memories are never sent.
- **Connect an assistant**: choose yours, such as ChatGPT or Claude, and follow its own
  steps, with your server's address already filled in. See
  [connect an assistant](../connect-an-assistant/).
- **Disconnect an assistant** you connected, or revoke every key you made.
- **Change your password.** Every other browser is signed out.

Everything here can also be done through your assistant or the [HTTP API](../../reference/http-api/).

## How the page keeps you safe

- It loads nothing from other sites. Its only script turns your password into a key in your
  browser, so the server never receives the password itself.
- After five wrong passwords, signing in pauses for 30 seconds, then longer each time.
- The server keeps only a hash of that key. Turning a password into a key takes 600,000 rounds of
  PBKDF2, so a stolen copy of the database is slow to guess from.
- The cookie is unreadable to scripts, is sent only to your server, and is marked secure on HTTPS.
- Every form carries a token tied to your session, and forms sent from any other site are refused.
- Your session ends after a week without use, after 30 days in any case, when you sign out, or when the
  administrator signs you out everywhere.
