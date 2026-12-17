# @clonaar/client

A typed client for the [Clonaar Memory](https://github.com/sowmithreddy-th/clonaar-memory) server, for apps and agents written in TypeScript or
JavaScript. It has no dependencies and runs wherever `fetch` does: Node.js 22 or later, browsers,
Deno and Bun.

```sh
npm install @clonaar/client
```

> Version 0.1: the API may still change before 1.0. Changes are listed in the
> [changelog](https://github.com/sowmithreddy-th/clonaar-memory/blob/main/packages/client/CHANGELOG.md).

## Acting for a member

```ts
import { ClonaarMemoryClient } from '@clonaar/client';

const clonaar = new ClonaarMemoryClient({
  baseUrl: 'https://clonaar.example',
  token: process.env.CLONAAR_TOKEN!, // the member's access key (it starts with cmk_)
});

// Save what the member said about themselves. The server places each fact.
const results = await clonaar.memories.save(['Is training for the Chicago marathon in October']);

// Read what someone on this server has shared.
const answer = await clonaar.ask('mom', { question: 'birthday gift ideas' });
for (const memory of answer.memories) {
  console.log(memory.text);
}
```

| Area       | Methods                                                                      |
| ---------- | ---------------------------------------------------------------------------- |
| The member | `me()`                                                                       |
| Memories   | `memories.save`, `memories.list`, `memories.setPlacement`, `memories.delete` |
| Sharing    | `sharing.overview`, `sharing.stop`, `sharing.resume`                         |
| Blocks     | `blocks.list`, `blocks.add`, `blocks.remove`                                 |
| Asking     | `ask(person, { question, limit })`                                           |
| Assistants | `connections.list`, `connections.remove`                                     |

Dates are `Date` objects. People are named by handle (`mom`) or address (`mom@clonaar.example`).

## Errors

Every failure is a `ClonaarMemoryApiError` with a `code` and the HTTP `status`:

```ts
import { ClonaarMemoryApiError } from '@clonaar/client';

try {
  await clonaar.ask('uncle');
} catch (error) {
  if (error instanceof ClonaarMemoryApiError && error.code === 'not_available') {
    // Not allowed, blocked or not a member: the server never says which.
  }
}
```

`network` means the server could not be reached, did not answer in time, or did not answer as Clonaar
Memory does. Requests are abandoned after `timeoutMs` (30 seconds by default). Saving waits for the
server's model to place each fact, so with a small model on a laptop, raise it (`timeoutMs: 600_000`).

## Administration

```ts
import { ClonaarMemoryAdmin } from '@clonaar/client';

const admin = new ClonaarMemoryAdmin({
  baseUrl: 'https://clonaar.example',
  token: process.env.CLONAAR_ADMIN_TOKEN!,
});
await admin.addMember({ handle: 'mom', displayName: 'Mom' });
const key = await admin.issueToken('mom'); // shown once: give it to Mom
```

## License

[Apache License 2.0](LICENSE).
