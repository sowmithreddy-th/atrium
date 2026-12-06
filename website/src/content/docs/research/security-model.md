---

title: Security model
description: What Atrium protects, against whom, and how each protection is tested.
---

Atrium stores personal information and decides who may read it. This page says what it protects, from
whom, what it does not cover, and how each claim is checked.

## What is protected

- A member's **private** facts reach no one but that member.
- A member's **shared** facts reach only people they approved, and every read is recorded.
- A **never-store** statement is not written anywhere, not even in the database file.

## Against whom

| Party                  | What they can do                                    | What protects you                                                         |
| ---------------------- | --------------------------------------------------- | ------------------------------------------------------------------------- |
| Another member         | Send any request, with any address or memory id     | Approvals and placements enforced in code; uniform refusals               |
| Someone you blocked    | The same                                            | A block removes all access both ways; refusals do not reveal it           |
| The administrator      | Add members, issue and revoke keys                  | No route from the admin token to any memory                               |
| A hosted assistant     | Act for a member who signed in                      | Tokens scoped to the connector; PKCE; only the server's listed assistants |
| Text an attacker wrote | Reach the filter inside or beside a saved statement | Statements are data; text addressed to the filter keeps a fact private    |
| Someone holding a key  | Act as that member                                  | Keys stored as hashes; revoking one ends every session and connection     |

## Not covered

- Someone with access to the server's machine or its database file. Atrium is self-hosted, and its
  operator is trusted with the data, as with any self-hosted service. Encrypt backups.
- The model provider you configure, which sees each statement the filter judges. Use a local model
  to avoid this.
- What an approved person's assistant does with shared facts after reading them.

## How it is tested

- **The server, on every change.** A test gives one member private facts containing unique words, then
  tries every route as an approved reader, a stranger, a blocked member, the administrator and callers
  with no key or a false key, with every spelling of the member's address and guessed memory ids. No
  response may contain those words, refusals must be identical whatever the reason, and a never-store
  statement must be absent from the database files. The test was checked by breaking the server on
  purpose and watching it fail.
- **The filter, by benchmark.** The [placement](../placement-benchmark/) and
  [leak](../leak-benchmark/) benchmarks measure how often a model places a private fact as shared,
  including under planted instructions. See the [technical report](../technical-report/).

## Reporting a vulnerability

Please do not open a public issue. Report it privately through
[GitHub's security advisories](https://github.com/sowmithreddy-th/atrium/security/advisories/new). You
will hear back within three working days. The full policy is in
[SECURITY.md](https://github.com/sowmithreddy-th/atrium/blob/main/SECURITY.md).
