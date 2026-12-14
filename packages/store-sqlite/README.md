# @clonaar/store-sqlite

Keeps Clonaar Memory's members, memories, who may read them, approvals and blocks in a single SQLite file.

> Part of [Clonaar Memory](../../README.md). Under development.

```ts
import { createClonaarMemory } from '@clonaar/core';
import { SqliteStore } from '@clonaar/store-sqlite';

const store = SqliteStore.open('clonaar-memory.db');
const clonaar = createClonaarMemory({ store, placer, serverName: 'family.example' });
```

The schema is created and upgraded when the file is opened. A file written by a newer version of
Clonaar Memory is refused rather than changed. Tokens are stored only as SHA-256 hashes.

Back up the file while the server is stopped, or with SQLite's `.backup` command while it runs.

## License

[Apache License 2.0](../../LICENSE).
