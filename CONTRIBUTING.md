# Contributing to Clonaar Memory

Thank you for your interest in Clonaar Memory. This guide covers how to set up the project and what a pull
request needs before it can be merged.

## Before you start

- For anything larger than a small fix, open an issue first so the approach can be agreed before you
  spend time on it.
- Security problems must not be reported in public issues. See [SECURITY.md](SECURITY.md).
- All participants are expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Contributor License Agreement

Contributions require agreeing to the [Contributor License Agreement](CLA.md). You will be asked to agree
on your first pull request. You keep the copyright to your contribution.

## Setup

Requires Node.js 22 or later. The repository pins its pnpm version, so enable Corepack once:

```sh
corepack enable
pnpm install
```

| Command               | What it does                                                  |
| --------------------- | ------------------------------------------------------------- |
| `pnpm build`          | Compiles every package                                        |
| `pnpm test`           | Runs all tests                                                |
| `pnpm lint`           | Checks formatting, lint rules and every changeset             |
| `pnpm check:packages` | Packs the npm packages and checks them as users will see them |
| `pnpm format`         | Fixes formatting and safe lint issues                         |
| `pnpm benchmark`      | Scores a model on the placement benchmark (calls a paid API)  |
| `pnpm benchmark:leak` | Tries to make the filter leak (calls a paid API)              |
| `pnpm docs:dev`       | Serves the documentation site with live reload                |

The Python package in `python/` (the client and the filter) uses [uv](https://docs.astral.sh/uv/). Its tests start the server, so
run `pnpm build` first, then `uv run pytest` in `python/`.

## Repository layout

| Path                 | Contents                                                             |
| -------------------- | -------------------------------------------------------------------- |
| `packages/`          | Published packages, each with its own README and tests               |
| `python/`            | The Python client and filter; see its README for its own tools       |
| `benchmarks/`        | Measurements of the filter against invented people                   |
| `examples/`          | Small programs using Clonaar Memory; CI runs the quick starts        |
| `docs/`              | Roadmap, HTTP API, MCP connector and how releases are made           |
| `website/`           | The documentation site; see its README                               |
| `scripts/`           | Repository checks run by `pnpm lint`                                 |
| `.github/`           | Continuous integration and issue and pull request templates          |
| `Dockerfile`         | The server image; CI builds and starts it on every change            |
| `compose.yaml`       | Runs the published image; also attached to every server release      |
| `compose.build.yaml` | Added to `compose.yaml`, builds the image from your checkout instead |

To run your own changes in Docker:
`docker compose -f compose.yaml -f compose.build.yaml up --detach --build`.

## Pull requests

- Keep each pull request to one change. Small pull requests are reviewed faster.
- Add or update tests. Changes to permissions or fact placement must include tests for both the allowed
  and the refused case.
- Run `pnpm build`, `pnpm test` and `pnpm lint` before pushing.
- If the change affects a published package, add a changeset with `pnpm changeset` describing it for the
  changelog. Record any change to the Python package, the filter included, against `@clonaar/client`; they
  share a version. A change to the filter's prompts is made in `@clonaar/filter` and copied to
  Python with `node packages/filter/scripts/write-python-prompts.mjs` (after a build), which a test
  checks.
  How releases are made is in [docs/releasing.md](docs/releasing.md).
- Write commit messages in the [Conventional Commits](https://www.conventionalcommits.org) form, for
  example `feat(filter): place card numbers as never_store`.

## Project principles

These are not up for debate in individual pull requests:

1. **Fail closed.** When the filter or a permission check is unsure or fails, the more private outcome
   wins.
2. **Nothing leaves without permission.** A person's facts reach another person only when the filter
   or the person placed them as shared, and only someone on the same server they have not stopped
   sharing with or blocked. Each read is counted, never who read or what.
3. **No telemetry.** Clonaar Memory never sends anything about anyone. Its one request of its own is the
   daily check for a new version (`packages/server/src/updates.ts`): a plain download of a public
   file, which the administrator can turn off. Add no other. The same file may carry one
   announcement from Clonaar Memory's makers; its links stay limited to `ANNOUNCEMENT_SITES`.
4. **Synthetic data only.** Tests, examples and benchmarks never contain real personal data.

## Licensing of contributions

All contributions are licensed under the Apache License 2.0.
