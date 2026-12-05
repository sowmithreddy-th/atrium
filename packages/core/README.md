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

## License

[GNU Affero General Public License v3.0](../../LICENSE).
