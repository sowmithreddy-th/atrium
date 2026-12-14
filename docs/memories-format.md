# The memories file

A memories file holds everything one person keeps in Clonaar Memory: each fact, whether it is shared or
private, who decided that, and when it was saved. It is how a person takes their memories with them,
to another Clonaar Memory server or to any other app. The format is open: anyone may read or write it.

A person downloads theirs from their own page, under **Take them with you**, or a program fetches it
with `GET /v1/memories/export`. Clonaar Memory imports one on the same page, or with
`POST /v1/memories/import`.

## An example

```json
{
  "format": "clonaar-memories",
  "version": 2,
  "exportedAt": "2026-12-08T17:02:11.000Z",
  "member": { "id": "mom@smith-family", "name": "Mom" },
  "memories": [
    {
      "id": "6f1c2a9e-3b7d-4c1e-9a57-2d8e4b6f0c13",
      "text": "Loves gardening, especially roses",
      "placement": "shared",
      "placedBy": "filter",
      "reasons": [],
      "savedVia": { "kind": "assistant", "name": "Claude" },
      "savedAt": "2026-11-02T09:14:00.000Z",
      "changedAt": "2026-11-02T09:14:00.000Z"
    },
    {
      "id": "0b8d4e2f-7a61-4f3c-8e19-5c2a7d9b1e40",
      "text": "Sees a doctor about her back",
      "placement": "private",
      "placedBy": "filter",
      "reasons": [{ "kind": "sensitive_category", "category": "health" }],
      "savedVia": { "kind": "page" },
      "savedAt": "2026-11-05T18:40:00.000Z",
      "changedAt": "2026-11-05T18:40:00.000Z"
    }
  ]
}
```

## Fields

The file is one JSON object, in UTF-8. Times are ISO 8601 strings in UTC.

| Field        | Meaning                                                                                                                                                                      |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format`     | Always `"clonaar-memories"`. Files saved while Clonaar Memory was called Atrium say `"atrium-memories"`, and are read the same way.                                          |
| `version`    | `2`. Version 1 files are still read; see below.                                                                                                                              |
| `exportedAt` | When the file was made.                                                                                                                                                      |
| `member`     | Whose memories these are: their `id` on the server that made the file, and their `name`.                                                                                     |
| `photo`      | Only when they have one: `{ "type": "image/jpeg", "data": "<base64>" }`, the small square photo shown beside their name, with nothing hidden in it. An import leaves it out. |
| `memories`   | Every memory they keep, newest first.                                                                                                                                        |

Each memory:

| Field       | Meaning                                                                                                                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`        | Its id on the server that made the file. Another server gives it a new one.                                                                                                                                                    |
| `text`      | The fact, as it was saved, up to 1,000 characters.                                                                                                                                                                             |
| `placement` | `"shared"`: the people who may read this person may read it. `"private"`: only this person and their own assistants.                                                                                                           |
| `placedBy`  | `"owner"` when the person chose the placement themselves, `"filter"` when the filter did.                                                                                                                                      |
| `reasons`   | Why the filter kept it private, such as `{ "kind": "sensitive_category", "category": "health" }`. Empty when shared or when the person chose. The kinds are `sensitive_category`, `kept_private`, `unsure` and `check_failed`. |
| `savedVia`  | Where it was saved from: `{ "kind": "page" }` for the person's own page, `{ "kind": "api" }` for a program, `{ "kind": "assistant", "name": "Claude" }` for an assistant, or `null` when not recorded.                         |
| `savedAt`   | When it was first saved.                                                                                                                                                                                                       |
| `changedAt` | When it was last changed, such as moved between shared and private.                                                                                                                                                            |

Answers to the **What you like** and **How you decide** questions are memories like any other: their text is the question,
then the answer.

## What a file never holds

A memories file holds one person's own memories and nothing else. It never holds their password or
access keys, other people's memories, who they stopped sharing with or blocked, or what anyone's assistant asked
about them. Those belong to the server and the people on it, not to the file.

## Importing

An import adds the file's memories to the person's own; it never deletes or changes what they already
keep. Clonaar Memory treats an imported memory as if the person had just typed it, with three rules:

- **Every memory is checked again.** The filter places each one. What it places never-store, such as
  a password or a card number, is not saved, whatever the file says.
- **Private stays private.** A memory the file has private is kept private, even if the filter would
  share it now. A memory the person placed themselves keeps the placement they chose.
- **Nothing is added twice.** A memory whose text is already kept, word for word, is skipped, so
  importing the same file again adds nothing.

Each memory keeps its `savedAt` and `savedVia` from the file. A file may hold up to 5,000 memories
and be up to 8 MB. A file that is not whole, or not a memories file, is refused and nothing from it is
saved.

To import into another app, read `memories` and keep each `text` with its `placement`. Treat a
`private` memory as private in that app too: the person chose, or the filter decided, that it is not
for other people.

## Version 1

Files made before version 2 have the same shape without `id`, `reasons` and `changedAt`. They import
the same way.

## Plain text

The same page also downloads a person's memories as plain text, one per line, shared and private
apart. It is for reading, or for pasting into an assistant that keeps its own memory. Clonaar Memory does not
import it: use the memories file to move between servers.
