# @atrium-ai/store-sqlite

Keeps Atrium's members, memories, who may read them, approvals and blocks in a single SQLite file.

> Part of [Atrium](../../README.md). Under development.

```ts
import { createAtrium } from '@atrium-ai/core';
import { SqliteStore } from '@atrium-ai/store-sqlite';

const store = SqliteStore.open('atrium.db');
const atrium = createAtrium({ store, placer, serverName: 'family.example' });
```

The schema is created and upgraded when the file is opened. A file written by a newer version of
Atrium is refused rather than changed. Tokens are stored only as SHA-256 hashes.

Back up the file while the server is stopped, or with SQLite's `.backup` command while it runs.

## License

[GNU Affero General Public License v3.0](../../LICENSE).
