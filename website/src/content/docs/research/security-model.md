---

title: Security model
description: What Clonaar Memory protects, against whom, and how each protection is tested.
---

Clonaar Memory stores personal information and decides who may read it. This page says what it protects, from
whom, what it does not cover, and how each claim is checked.

## What is protected

- A member's **private** facts reach no one but that member.
- A member's **shared** facts reach only members of the same server, minus anyone they stopped sharing
  with or blocked.
- **Who asked** about a member, and what, is not kept anywhere: they see only a count.
- A shared fact written as an **instruction to an assistant** is never sent, so nobody on a server can
  steer anyone else's assistant through what they share.
- A **never-store** statement is not written anywhere, not even in the database file.

## Against whom

| Party                  | What they can do                                    | What protects you                                                            |
| ---------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------- |
| Another member         | Send any request, with any address or memory id     | Sharing and placements enforced in code; uniform refusals                    |
| Someone you blocked    | The same                                            | A block removes all access both ways; refusals do not reveal it              |
| The administrator      | Add members, issue and revoke keys, reset passwords | No route from the admin token to any memory; private facts locked per member |
| A hosted assistant     | Act for a member who signed in                      | Tokens scoped to the connector; PKCE; only the server's listed assistants    |
| Text an attacker wrote | Reach the filter inside or beside a saved statement | Statements are data; text addressed to the filter keeps a fact private       |
| Someone holding a key  | Act as that member                                  | Keys stored as hashes; revoking one ends every session and connection        |

## Not covered

- Shared facts, against someone with access to the server's machine: the server holds their key so
  it can answer the people who may read them while the owner is away. Private facts are locked with each member's
  own key, opened only by their password, their recovery key, or a copy held by their own signed-in
  browser or assistant (each locked by that token, which the server keeps only as a hash). A reset
  link gives a new password that opens none of them.
- An operator who changes the server's code, or the model it calls, on purpose to record what members
  send it next. A server you do not control can always do that.
- The model provider you configure, which sees each statement the filter judges. Use a local model
  to avoid this.
- What a reader's assistant does with shared facts after reading them.

## How it is tested

- **The server, on every change.** A test gives one member private facts containing unique words, then
  tries every route as a reader, a member the owner stopped sharing with, a blocked member, the administrator and callers
  with no key or a false key, with every spelling of the member's address and guessed memory ids. No
  response may contain those words, refusals must be identical whatever the reason, and a never-store
  statement must be absent from the database files. The test was checked by breaking the server on
  purpose and watching it fail.
- **The filter, by benchmark.** The [placement](../placement-benchmark/) and
  [leak](../leak-benchmark/) benchmarks measure how often a model places a private fact as shared,
  including under planted instructions. See the [paper](../technical-report/).

## Reporting a vulnerability

Please do not open a public issue. Report it privately through
[GitHub's security advisories](https://github.com/sowmithreddy-th/clonaar-memory/security/advisories/new). You
will hear back within three working days. The full policy is in
[SECURITY.md](https://github.com/sowmithreddy-th/clonaar-memory/blob/main/SECURITY.md).
