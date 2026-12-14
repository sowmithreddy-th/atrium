# @atrium-memory/core

Atrium's memory model and permission rules. It has no network or storage code, so the rules can be
tested on their own and reused by every part of Atrium.

> Under development as part of [Atrium](../../README.md).

## Person addresses

Every person has an address of the form `handle@server`, for example `ravi@sharma-home.example`.

```ts
import { parsePersonId } from '@atrium-memory/core';

parsePersonId('Ravi@Sharma-Home.Example');
// { handle: 'ravi', server: 'sharma-home.example', id: 'ravi@sharma-home.example' }
```

## The service

`createAtrium` holds every rule; a store keeps the data and a placer (such as
[`@atrium-memory/filter`](../filter)) decides where each statement belongs.

```ts
import { createAtrium } from '@atrium-memory/core';

const atrium = createAtrium({ store, placer, serverName: 'sharma-home.example' });

await atrium.remember(mom, ['Is getting back into gardening', 'Is paying off a car loan']);
const answer = await atrium.ask(ravi, { about: 'mom', question: 'birthday ideas' });
// answer.memories holds Mom's shared memories only.
```

The rules it enforces:

- Members of the same Atrium read each other's shared memories, unless a member chooses
  `setReaders(member, 'approved')`: then only members they approve read them.
- Private memories are never returned to anyone else, and `never_store` statements are not kept.
- Who asked about someone, and what, is never kept: only a count of answers, for that person.
- A block removes all access between two members in both directions; unblocking restores none of
  it.
- Every reason someone cannot be asked (not a member, not approved, blocked) gives the same
  `not_available` error, so the answer reveals nothing about which.

Stores implement `AtriumStore`; [`@atrium-memory/store-sqlite`](../store-sqlite) is the first.

## License

[Apache License 2.0](../../LICENSE).
