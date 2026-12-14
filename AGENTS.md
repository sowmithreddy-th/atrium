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
pnpm benchmark --provider <anthropic|openai> --model <id> [--split held_out] [--dry-run]
```

`pnpm benchmark` calls a paid model API. Do not run it without the maintainer's approval; use
`--dry-run` to see how many requests a run would make.

Run `build`, `test` and `lint` before finishing any change.

## Rules

- **Fail closed.** Where fact placement or a permission check is uncertain, errors or times out, return
  the more private outcome (`stricterPlacement`). Never default to `shared`.
- **Permissions are tested both ways.** Every rule needs a test for the allowed case and the refused case.
- **No telemetry or outbound calls** except to model providers and endpoints the operator configured,
  and the daily check for a new version in `updates.ts`, which sends nothing and can be turned off.
  Add no other.
- **No real personal data** in tests, fixtures, examples or benchmarks. Use invented people.
- **Package boundaries.** `filter` and `client` depend on nothing in Clonaar Memory at run time, and `client` runs
  anywhere `fetch` does, so it must not use Node.js APIs. The Python client (`python/`) mirrors `client`
  method for method; change both together, and edit `python/scripts/generate.py`, not the generated
  `_client.py` and `_async_client.py`. `core` holds every rule and has no network
  or storage code. Stores (`store-sqlite`) only keep data; the `server` only translates HTTP to `core`.
  A rule enforced in a store or the server, and not in `core`, is a bug.
- Imports between files use the `.js` extension (`./person-id.js`); the packages are native ES modules.
- Keep comments short and only where the reason is not obvious from the code.
- **Documentation site.** `website/` copies `docs/*.md` and the package READMEs at build time. Edit those
  sources, never the copies; a page that is only on the site is written in `website/src/content/docs/`.
- A change to a published package needs a changeset (`pnpm changeset`). A change to the Python client is
  recorded against `@clonaar/client`: the two share a version. Releases are made only by
  `.github/workflows/release.yml`; see `docs/releasing.md`.
- **Filter prompts.** Any change to `packages/filter/src/prompts.ts` bumps `PROMPT_VERSION` and is judged
  on the benchmark's `development` split. The `held_out` split is never used to tune a prompt.
