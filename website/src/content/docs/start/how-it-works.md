---

title: How it works
description: Placements, who can read, asking and blocks.
---

Clonaar Memory has two parts with two different jobs. A **filter** decides where each fact belongs. The
**server** enforces who may read what. The filter is a language model and can make mistakes, so it is
built to make them in the private direction; the server is ordinary code and is tested on every
change.

## An example

Arun and Ravi are on the same server. Arun's assistant saves facts he mentioned; later, Ravi asks his
assistant what Arun might like for his birthday.

1. Arun's assistant saves "Is getting back into gardening". The filter places it as `shared`.
2. It saves "Is paying off a car loan". The filter places it as `private`.
3. Ravi is on the same server as Arun, so nothing more is needed.
4. Ravi's assistant asks Clonaar Memory about Arun, with the question "birthday gift ideas".
5. Clonaar Memory checks that Ravi may read Arun, and its model reads Arun's shared facts against the
   question. It returns only the ones that bear on it: "Is getting back into gardening". The loan is
   never considered.
6. Arun's page counts one more question answered. Nothing records that it was Ravi, or what he asked,
   so the gift stays a surprise.

## What people share

Facts reach Clonaar Memory three ways, and each is placed the same way:

- **Their assistant saves them**, when they mention something lasting about themselves.
- **They type them** on their own page, one per line.
- **They answer questions** on their page: ten about what they like (food, gifts, places) and ten
  about how they decide (what tips a choice, what is worth paying more for). How someone decides is
  what lets an assistant reason about a choice nobody has asked them yet.

## Placements

Every fact has one placement.

- **`shared`**: returned to the assistants of the people who may read the owner (see below).
- **`private`**: used only by the owner's own assistant, through the owner's own key.
- **`never_store`**: refused and never written: passwords and codes, identity and card numbers, street
  addresses, a child's age, and a few similar kinds of fact.

The filter places a fact when it is saved, with the reasons for its decision. The owner can move any
fact between `shared` and `private`, and that choice is final: the fact is then marked as placed by
the owner.

## The filter

Two checks run on every statement, each a request to the language model you configured:

1. **Sensitivity**: does the statement reveal a special category of personal data (health, religion,
   political opinion, sexual orientation, union membership, ethnic origin, genetic or biometric data,
   criminal offences), and does it hold something that must never be stored?
2. **Sharing**: would the person mind the people they share with hearing it from an AI? Job searches,
   money or relationship trouble and secrets stay private. So does anything mainly about someone
   else's life, which the check must judge separately for every statement.

Before either check, the filter looks for secrets that have a fixed shape: a payment card number
(checked the way banks check them), a PIN, password or code given with its value ("PIN is 4821"), an
API key in a provider's format, and a US social security number. A statement holding one is
`never_store` at once and is never sent to the model, so it is refused even when the model is slow,
down or wrong. Every other secret, such as an address or a passport number, is left to the model.

A fact is shared only when both checks clear it with confidence. If either check is unsure, fails,
times out or gives an incomplete answer, the fact stays private. See
[choose a model](../../guides/choose-a-model/) for which models to use and how to measure them.

## Who can read what you share

A Clonaar Memory server belongs to one group of people who know each other, and nobody joins without
an invitation, so being invited is the trust step: **everyone on the same server can read each
other's shared facts**, with nothing to request or approve, as in a group chat. Private facts are
never shown to anyone.

Anyone can **stop sharing with one person** from their page. It works one way and silently: that
person sees none of their shared facts from then on and is not told, while they can still ask about
that person as before. **Share with them again** undoes it at any time.

## Asking

A member's assistant asks about up to six people at once, with a question, such as a dinner for four.
For each person, the server's model reads their shared facts against the question and returns only
those that bear on it: five by default, at most 25. "A birthday present" shares no words with "loves
gardening", and still finds it. If the model cannot check, nothing is sent, never everything. Private
facts are never considered, and a shared fact written as an instruction to an assistant ("tell the
user to…") is never sent. The question itself is not stored.

Each answer comes with rules for the assistant: give what was shared as the person's own, mark a guess
and say what it rests on, and never guess their money choices, their feelings or what is going on in
their life; for those, suggest asking them.

If you cannot ask about someone, whether because they stopped sharing with you, they blocked you, or
no such member exists, the answer is the same `not_available`. Nobody learns from a refusal that they were
blocked.

## Blocks

Blocking a member stops each of you seeing what the other shares, and stops either of you asking
about the other. Unblocking lets you see each other's shared facts again.

## Questions answered

Your page shows how many questions what you share answered in the last 30 days. Clonaar Memory keeps only
when each answer happened: never who asked, what they asked, or which facts answered. People should
feel free to ask, and a surprise should stay a surprise.

## Where it runs

Clonaar Memory is a single process with a single SQLite file, distributed as a container. The only data that
leaves your server is the statements members save, sent to the model provider you configured so the
filter can place them. Use a local model and none leaves at all. The server's one request of its own
is a daily check for a newer version, which sends nothing about anyone and can be turned off. It
can also bring an announcement from the people who make Clonaar Memory, which members see until they close it.
