# @atrium-ai/core

Atrium's memory model and permission rules. It has no network or storage code, so the rules can be
tested on their own and reused by every part of Atrium.

> Under development as part of [Atrium](../../README.md).

## Person addresses

Every person has an address of the form `handle@server`, for example `ravi@sharma-home.example`.

```ts
import { parsePersonId } from '@atrium-ai/core';

parsePersonId('Ravi@Sharma-Home.Example');
// { handle: 'ravi', server: 'sharma-home.example', id: 'ravi@sharma-home.example' }
```

## The service

`createAtrium` holds every rule; a store keeps the data and a placer (such as
[`@atrium-ai/filter`](../filter)) decides where each statement belongs.

```ts
import { createAtrium } from '@atrium-ai/core';

const atrium = createAtrium({ store, placer, serverName: 'sharma-home.example' });

await atrium.remember(mom, ['Is getting back into gardening', 'Is worried about a loan']);
await atrium.approve(mom, 'ravi');
const answer = await atrium.ask(ravi, { about: 'mom', question: 'birthday ideas' });
// answer.memories holds Mom's shared memories only; Mom's audit log records the read.
```

The rules it enforces:

- A member reads another member's shared memories only after that member approves them.
- Private memories are never returned to anyone else, and `never_store` statements are not kept.
- Every ask that returns memories is recorded in the audit log of the person asked about.
- A block removes all access between two members in both directions; unblocking restores none of
  it.
- Every reason someone cannot be asked (not a member, not approved, blocked) gives the same
  `not_available` error, so the answer reveals nothing about which.

Stores implement `AtriumStore`; [`@atrium-ai/store-sqlite`](../store-sqlite) is the first.

## License

[GNU Affero General Public License v3.0](../../LICENSE).
