---

title: Introduction
description: What Clonaar Memory is, the problem it solves, and who it is for.
---

Clonaar Memory is shared memory for AI assistants across the people you trust. Your AI knows you;
Clonaar Memory lets it know your people.

## The problem

The internet solved access: every product, place and answer is one search away. What it hasn't
solved is **choosing**, and most choices aren't yours alone. A meal everyone at the table will love.
A gift that feels made for them. A trip that fits everyone. A big decision, weighed the way the
people you trust would weigh it. Your AI can list a hundred options, but it doesn't know the people
you're choosing with, so the hard part is still yours.

Their own assistants already know a lot about them, but each memory serves only its owner. And
sharing it is all or nothing: if your assistant could read someone's memory, it would read
everything, their health, their money and their worries included. Sorting hundreds of memories by
hand is not a realistic alternative.

## What Clonaar Memory does

The people in your life lend your AI what they know about themselves: what they like, what they
avoid, and how they decide. Each person connects the assistant they already use (ChatGPT, Claude,
Gemini, Muse or Perplexity), or answers a few questions on their Clonaar Memory page, and yours draws
on what each of them chose to share.

Every fact is placed the moment it is saved, the way a Roman house had an atrium for guests and
private rooms behind it:

| Placement     | Example                    | Who can use it                          |
| ------------- | -------------------------- | --------------------------------------- |
| `shared`      | "Loves gardening"          | Assistants of the people on your server |
| `private`     | "Is paying off a car loan" | Only your own assistant                 |
| `never_store` | A card number, a password  | Nobody: it is not kept                  |

A filter decides each placement with a language model, and when it is unsure it chooses the more
private side. You can see every placement and change any of them. The server, not the model, decides
who may read what: only the people on your server, and looking someone up leaves no trace. When your
assistant asks about someone, it gets only the shared facts that bear on the question, with rules
for answering from them: say what the person shared, mark a guess and its reason, and never guess
their money choices, their feelings or what is going on in their life.

## Who it is for

- **People who choose together**: the people you eat out with, travel with, buy gifts for and ask
  for advice. One person runs a server for the group, free on Cloudflare, and everyone else joins
  with a link and connects their own assistant.
- **Developers** building assistants or agents that need memory shared between people, with the
  privacy rules already solved. The privacy filter is also a package of its own, for any memory.

## What it is not

- Not a service you sign up to: you, or someone you trust, run it, and your data stays on that
  server.
- Not a replacement for your assistant's own memory: it is the part of memory that other people may
  ask about.
- Not an AI speaking for anyone: your assistant reads what people chose to share, and says so.
- Young: version 0.1 is out, and what comes next is on the [roadmap](../../project/roadmap/).

## Next

- [Quick start](../quick-start/): run a server and ask your first question.
- [How it works](../how-it-works/): placements, who can read, asking and blocks in detail.
- [Your privacy](../privacy/): what happens to what you tell Clonaar Memory, in plain words.
