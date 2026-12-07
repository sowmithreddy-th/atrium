---

title: Introduction
description: What Atrium is, the problem it solves, and who it is for.
---

Atrium is a memory server for AI assistants that lets the people around you benefit from what your
assistant knows about you, without exposing what you would keep to yourself.

## The problem

AI assistants now remember a great deal about the people who use them: their tastes, plans, family
and work, and also their health, their money and their worries. That memory would be useful to others.
Your sister's assistant could suggest a birthday present you would actually like; a teammate's could
know you are the one who has used the new tool.

Today the choice is all or nothing. If another person's assistant could read your memory, it would read
everything. Sorting hundreds of memories by hand is not a realistic alternative.

## What Atrium does

Atrium keeps memories in two places, the way a Roman house had an atrium for guests and private rooms
behind it. Every fact is placed when it is learned:

| Placement     | Example                   | Who can use it                         |
| ------------- | ------------------------- | -------------------------------------- |
| `shared`      | "Loves gardening"         | Assistants of people you have approved |
| `private`     | "Is worried about a loan" | Only your own assistant                |
| `never_store` | A card number, a password | Nobody: it is not kept                 |

A filter decides each placement with a language model, and when it is unsure it chooses the more
private side. You can see every placement and change any of them. The server, not the model, decides
who may read what: only people you approved, and every read is recorded where you can see it.

## Who it is for

- **Families and friends** who want their assistants to help with each other: gifts, plans, meals,
  trips.
- **Small teams** that want their assistants to know who knows what, without sharing anyone's private
  notes.
- **Developers** building assistants or agents that need memory shared between people, with the
  privacy rules already solved.

Atrium is self-hosted. One person runs a server for their group, and members connect their own
assistants to it.

## What it is not

- Not a hosted service: you run it, and your data stays on your server.
- Not a replacement for your assistant's own memory: it is the part of memory that other people may
  ask about.
- Not finished: Atrium has not had a stable release yet. See the [roadmap](../../project/roadmap/).

## Next

- [Quick start](../quick-start/): run a server and ask your first question.
- [How it works](../how-it-works/): placements, approvals, asking and the audit log in detail.
- [Your privacy](../privacy/): what happens to what you tell Atrium, in plain words.
