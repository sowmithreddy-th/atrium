---

title: Introduction
description: What Clonaar Memory is, the problem it solves, and who it is for.
---

Clonaar Memory is a memory server for AI assistants that lets the people around you benefit from what your
assistant knows about you, without exposing what you would keep to yourself.

## The problem

AI assistants now remember a great deal about the people who use them: their tastes, plans, family
and work, and also their health, their money and their worries. That memory would be useful to others.
Your sister's assistant could suggest a birthday present you would actually like; a teammate's could
know you are the one who has used the new tool.

Today the choice is all or nothing. If another person's assistant could read your memory, it would read
everything. Sorting hundreds of memories by hand is not a realistic alternative.

## What Clonaar Memory does

Clonaar Memory keeps memories in two places, the way a Roman house had an clonaar-memory for guests and private rooms
behind it. Every fact is placed when it is learned:

| Placement     | Example                    | Who can use it                          |
| ------------- | -------------------------- | --------------------------------------- |
| `shared`      | "Loves gardening"          | Assistants of the people on your server |
| `private`     | "Is paying off a car loan" | Only your own assistant                 |
| `never_store` | A card number, a password  | Nobody: it is not kept                  |

A filter decides each placement with a language model, and when it is unsure it chooses the more
private side. You can see every placement and change any of them. The server, not the model, decides
who may read what: only the people on your server, and looking someone up leaves no trace.

## Who it is for

- **Families and friends** who want their assistants to help with each other: gifts, plans, meals,
  trips.
- **Developers** building assistants or agents that need memory shared between people, with the
  privacy rules already solved.

Clonaar Memory is self-hosted. One person runs a server for their group, and members connect their own
assistants to it.

## What it is not

- Not a hosted service: you run it, and your data stays on your server.
- Not a replacement for your assistant's own memory: it is the part of memory that other people may
  ask about.
- Not finished: Clonaar Memory has not had a stable release yet. See the [roadmap](../../project/roadmap/).

## Next

- [Quick start](../quick-start/): run a server and ask your first question.
- [How it works](../how-it-works/): placements, who can read, asking and blocks in detail.
- [Your privacy](../privacy/): what happens to what you tell Clonaar Memory, in plain words.
