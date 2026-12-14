# HTTP API

All routes are under `/v1` and take and return JSON. Dates are ISO 8601 strings.

## Authentication

Members send their access key as `Authorization: Bearer atr_…`. A member makes one on their page,
under **Your AI assistants**, or an administrator issues one with the routes below. A key is shown
once, when it is created; the server keeps only its hash.

The administrator routes take an administrator's own access key, or the admin token set in
`CLONAAR_ADMIN_TOKEN`, for scripts. Until the server is set up, every route answers `not_set_up`.

A person is named by their handle (`mom`) or their full address (`mom@family.example`).

## Errors

Errors use [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem details, with a `code`:

```json
{
  "type": "urn:clonaar-memory:error:invalid",
  "title": "invalid",
  "status": 400,
  "code": "invalid",
  "detail": "statements: Too small: expected array to have >=1 items"
}
```

| Code            | Status | Meaning                                                            |
| --------------- | ------ | ------------------------------------------------------------------ |
| `invalid`       | 400    | The request is not acceptable                                      |
| `unauthorized`  | 401    | The key is missing or not valid                                    |
| `forbidden`     | 403    | Not allowed, such as removing the last administrator               |
| `not_found`     | 404    | No such route, member or memory                                    |
| `not_available` | 404    | That person cannot be asked or reached. The reason is never given. |
| `too_large`     | 413    | The body is over 256 KB                                            |
| `rate_limited`  | 429    | Too many wrong passwords; try again later                          |
| `internal`      | 500    | A server fault; details are in the server log only                 |
| `not_set_up`    | 503    | The server has not been set up yet; open `/setup` in a browser     |

Members who prefer a browser can use the page at `/account` instead. It covers everything a member
does here except asking about another person, and administrators manage people at `/admin`.

## Administrator

| Method and path                           | Body                      | Result             |
| ----------------------------------------- | ------------------------- | ------------------ |
| `GET /v1/admin/members`                   |                           | `{ members }`      |
| `POST /v1/admin/members`                  | `{ handle, displayName }` | The member, `201`  |
| `POST /v1/admin/members/:person/tokens`   |                           | `{ token }`, `201` |
| `DELETE /v1/admin/members/:person/tokens` |                           | `{ revoked }`      |

Deleting a member's tokens signs them out everywhere: their tokens, connected assistants and web
sessions all stop working. `revoked` counts all three.

## Memories

| Method and path            | Body                         | Result                                              |
| -------------------------- | ---------------------------- | --------------------------------------------------- |
| `POST /v1/memories`        | `{ statements: string[] }`   | `{ results }`, one per statement                    |
| `GET /v1/memories`         | `?placement=shared\|private` | `{ memories }`, newest first                        |
| `PATCH /v1/memories/:id`   | `{ placement }`              | The memory, now `placedBy: "owner"`                 |
| `DELETE /v1/memories/:id`  |                              | `204`; the memory is gone for good                  |
| `GET /v1/memories/export`  |                              | A [memories file](memories-format.md), every memory |
| `POST /v1/memories/import` | A memories file              | `{ shared, private, refused, alreadyThere }` counts |

Up to 50 statements of up to 1,000 characters each per request. Each result is
`{ status: "stored", memory }`, `{ status: "already", memory }` for a fact the member already keeps
(the same words, whatever the capitals, spacing or final full stop; `memory` is the one kept, and
nothing is added), or `{ status: "refused", reasons }` for a statement that must never be stored. A
stored memory carries the filter's `reasons` when it was kept private. `already` also covers a fact
that says what a kept one says in other words. When a new fact changes a kept one ("Moved to Delhi"
after "Lives in Pune"), the result carries `replaces`, the earlier memory, which is set aside: no
list, search or reader sees it, and the owner can restore it from the account page. Deleting the
newer memory brings it back.

Each memory also carries `savedVia`, where it was saved from: `{ "kind": "api" }` for this route,
`{ "kind": "page" }` for the member's page, `{ "kind": "assistant", "name": "Claude" }` for an
assistant, or `null` for memories saved before this was recorded. Only the owner sees it; what
another member reads through `/v1/ask` never says which program saved a memory.

An import places every memory again, keeps private ones private and skips any already kept; see
[the memories file](memories-format.md). It may be up to 8 MB, where any other request may be up to
256 KB.

## Access

Everyone on the same server may read each other's shared memories. A member who sets `readers` to
`"approved"` is read only by the members they approve; approvals given earlier are kept whichever they
choose. Moving from `"everyone"` to `"approved"` approves everyone who could read them until then, as
an account going private keeps its followers, so nobody is cut off by surprise; remove anyone after.

| Method and path                     | Body          | Result                                             |
| ----------------------------------- | ------------- | -------------------------------------------------- |
| `GET /v1/access`                    |               | `{ readers, viewers, requests, reading, pending }` |
| `PUT /v1/access/readers`            | `{ readers }` | `"everyone"` or `"approved"`; `{ readers }`        |
| `POST /v1/access/requests`          | `{ person }`  | Ask a member for access, `201`                     |
| `PUT /v1/access/viewers/:person`    |               | Approve a member, whether or not they asked        |
| `DELETE /v1/access/viewers/:person` |               | Decline a request or remove a reader, `204`        |
| `DELETE /v1/access/reading/:person` |               | Withdraw a request or stop reading someone, `204`  |

## Blocks

Blocking a member removes all access between the two of you, in both directions, and stops either
from requesting access or asking about the other. Unblocking does not restore approvals.

| Method and path             | Result       |
| --------------------------- | ------------ |
| `GET /v1/blocks`            | `{ blocks }` |
| `PUT /v1/blocks/:person`    | The block    |
| `DELETE /v1/blocks/:person` | `204`        |

## Asking

`POST /v1/ask` with `{ about, question?, limit? }` returns up to `limit` (default 5, at most 25) of
that member's shared memories. With a question, the server's model chooses those that bear on it,
most useful first; if it cannot check just then, `memories` is empty and `unchecked` is `true`.
Without a question, the newest come first:

```json
{
  "about": { "id": "mom@family.example", "displayName": "Mom", "createdAt": "…" },
  "memories": [{ "id": "…", "text": "Is getting back into gardening", "createdAt": "…" }],
  "guidance": "Answer from what Mom shared, keeping three things apart…"
}
```

Private memories are never returned. Nothing records who asked, what, or which memories answered: the
person asked about sees only how many questions their shared memories answered in the last 30 days, on
their page.

`guidance` is for the model that writes the answer. It keeps three things apart: what the person
shared, a guess about their tastes with the shared fact it follows from, and what they never shared.
It never allows a guess about what is happening in their life, a money choice, how they would feel,
another person, or a sensitive category. Pass it to your model along with the memories.

A memory that starts with one of the [page's questions](#questions-on-the-page) is the person's
answer to it.

## Questions on the page

Members can answer twenty questions on their page at `/account`, under **Questions for you**,
asked one at a time with Save and Skip; saving or skipping brings the next one not answered yet,
and earlier answers fold away below, each with a way to change it. The questions come in two groups. **What you like**
asks what people most often want to know about someone, such as "What would you rather not be
given — or already have too much of?". **How you decide** asks how they choose, such as "Buying
something big — do you research for weeks, or decide fast?". Each answer is kept as one memory
holding the question and the answer, placed like any memory, and a new answer replaces the old one. A pick can carry a reason on a second line, `Follow-up: What tips it for you? <reason>`.

## Connected assistants

Assistants that signed in through the [MCP connector](mcp.md).

| Method and path              | Result                                                               |
| ---------------------------- | -------------------------------------------------------------------- |
| `GET /v1/connections`        | `{ connections: [{ id, client, clientId, createdAt, lastUsedAt }] }` |
| `DELETE /v1/connections/:id` | `204`; the assistant's tokens stop working at once                   |
