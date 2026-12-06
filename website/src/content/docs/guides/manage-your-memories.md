---

title: Manage your memories
description: See what Atrium keeps about you, change where it is placed, approve people and read your audit log.
---

Every member has a web page at `/account` on their server, such as
`https://atrium.example.com/account`. Sign in with your access key; the browser then keeps only a
sign-in cookie, never the key.

## What you can do there

- **Add memories**: write facts about yourself, one per line. The page tells you how many were shared,
  kept private and refused.
- **See every memory** with its placement and, for a private one, the reason in plain words.
- **Move a memory** between shared and private. Your choice is final: the filter will not change it.
- **Delete a memory.** It is gone for good.
- **Approve people**: see who asked to read your shared memories, approve or decline them, or remove
  someone you approved.
- **Ask for access** to someone else's shared memories, or stop reading someone.
- **Block someone**: removes all access between you in both directions.
- **Read your audit log**: who read your shared memories, which ones and when.
- **Disconnect an assistant** you connected.

Everything here can also be done through your assistant or the [HTTP API](../../reference/http-api/).

## How the page keeps you safe

- It runs no scripts and loads nothing from other sites.
- The cookie is unreadable to scripts, is sent only to your server, and is marked secure on HTTPS.
- Every form carries a token tied to your session, and forms sent from any other site are refused.
- Your session ends after a week without use, after 30 days in any case, when you sign out, or when the
  administrator signs you out everywhere.
