# Notes for coding agents

Guidance for AI coding tools working in this repository. Humans should read
[CONTRIBUTING.md](CONTRIBUTING.md); everything there applies here too.

## Commands

```sh
pnpm install
pnpm build    # tsc --build across all packages
pnpm test     # vitest, all packages
pnpm lint     # biome check
pnpm format   # biome check --write
```

Run `build`, `test` and `lint` before finishing any change.

## Rules

- **Fail closed.** Where fact placement or a permission check is uncertain, errors or times out, return
  the more private outcome (`stricterPlacement`). Never default to `shared`.
- **Permissions are tested both ways.** Every rule needs a test for the allowed case and the refused case.
- **No telemetry or outbound calls** except to model providers and endpoints the operator configured.
- **No real personal data** in tests, fixtures, examples or benchmarks. Use invented people.
- **Package boundaries.** `core` has no network or storage code. `filter` depends on nothing in Atrium.
- Imports between files use the `.js` extension (`./person-id.js`); the packages are native ES modules.
- Keep comments short and only where the reason is not obvious from the code.
- A change to a published package needs a changeset (`pnpm changeset`).
