# @clonaar/core

Clonaar Memory's memory model and permission rules. It has no network or storage code, so the rules can be
tested on their own and reused by every part of Clonaar Memory.

> Under development as part of [Clonaar Memory](../../README.md).

## Person addresses

Every person has an address of the form `handle@server`, for example `ravi@sharma-home.example`.

```ts
import { parsePersonId } from '@clonaar/core';

parsePersonId('Ravi@Sharma-Home.Example');
// { handle: 'ravi', server: 'sharma-home.example', id: 'ravi@sharma-home.example' }
```

## The service

`createClonaarMemory` holds every rule; a store keeps the data and a placer (such as
[`@clonaar/filter`](../filter)) decides where each statement belongs.

```ts
import { createClonaarMemory } from '@clonaar/core';

const clonaar = createClonaarMemory({ store, placer, serverName: 'sharma-home.example' });

await clonaar.remember(mom, ['Is getting back into gardening', 'Is paying off a car loan']);
const answer = await clonaar.ask(ravi, { about: 'mom', question: 'birthday ideas' });
// answer.memories holds Mom's shared memories only.
```

The rules it enforces:

- Members of the same server read each other's shared memories. `withhold(member, person)` stops
  sharing with one person, one way and silently, until `shareAgain(member, person)`.
- Private memories are never returned to anyone else, and `never_store` statements are not kept.
- Who asked about someone, and what, is never kept: only a count of answers, for that person.
- A block stops two members reading each other in both directions, until it is removed.
- Every reason someone cannot be asked (not a member, not shared with, blocked) gives the same
  `not_available` error, so the answer reveals nothing about which.

Stores implement `ClonaarMemoryStore`; [`@clonaar/store-sqlite`](../store-sqlite) is the first.

## License

[Apache License 2.0](../../LICENSE).
