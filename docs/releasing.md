# Releasing

Clonaar Memory is released from GitHub Actions, never from a laptop. Every package carries a record of where
and how it was built: npm provenance, PyPI attestations, and a signed build provenance and software
bill of materials on the container image.

## What is released

| Part                      | Where                                                                     | Version from                         |
| ------------------------- | ------------------------------------------------------------------------- | ------------------------------------ |
| The server                | Container image `ghcr.io/sowmithreddy-th/clonaar-memory`, amd64 and arm64 | `packages/server/package.json`       |
| `@clonaar/filter`         | npm                                                                       | `packages/filter/package.json`       |
| `@clonaar/client`         | npm                                                                       | `packages/client/package.json`       |
| `clonaar-memory` (Python) | PyPI                                                                      | Always the same as `@clonaar/client` |

`@clonaar/core` and `@clonaar/store-sqlite` are versioned with the server but not published:
they are parts of the server, not libraries. The image is tagged with the exact version (`0.1.0`),
the minor version (`0.1`) and `latest`; a pre-release such as `0.2.0-rc.1` gets only its own tag.

## How a release happens

1. **Every change that users would notice carries a changeset** (`pnpm changeset`), naming the packages
   it changes and whether it is a patch, minor or major change. A change to the Python client is
   recorded as a change to `@clonaar/client`, since the two are released together.
2. **On every push to `main`**, the release workflow keeps a pull request named _Version packages_
   up to date. It applies the changesets: new versions, changelog entries, and the Python client's
   version.
3. **Merging that pull request is the decision to release.** The workflow then finds no changesets
   left, and each publish job checks whether its version is already out:
   - **npm**: builds, tests and checks the packages, then publishes any version not on npm yet.
   - **PyPI**: builds the Python package and publishes it.
   - **Docker image**: builds and starts the arm64 image under emulation, then builds both
     architectures, pushes them and attests the build.
   - **GitHub releases**: once all three succeed, creates a release and tag for each part, with
     notes from its changelog.

A job that fails can be run again from the Actions tab: each one skips whatever is already published.
Nothing is published while the repository is private.

## Setting it up, once

Do these in order before the first release.

**GitHub**

1. Settings → Actions → General → Workflow permissions: tick **Allow GitHub Actions to create and
   approve pull requests**, so the _Version packages_ pull request can be opened.
2. Optional, recommended: create a fine-grained personal access token for this repository only, with
   _Contents_ and _Pull requests_ read and write, and save it as the repository secret `RELEASE_TOKEN`.
   Without it, CI does not run on the _Version packages_ pull request, because GitHub does not start
   workflows for pull requests opened by a workflow's own token.
3. Settings → Environments: create `npm` and `pypi`. Once the repository is public, add yourself as a
   required reviewer on both, so every publish waits for your approval.

**The Cloudflare repository** (done already)

The Deploy to Cloudflare button points at `sowmithreddy-th/clonaar-memory-cloudflare`, because Cloudflare's
button cannot build a folder inside this monorepo. The _Cloudflare repository_ workflow keeps it an
exact copy of `deploy/cloudflare` on every push to `main` that changes the folder. It pushes with a
deploy key: the public half under that repository's Settings → Deploy keys, with write access, and
the private half as this repository's secret `CLOUDFLARE_REPO_KEY`.

**PyPI** (no token needed, even the first time)

4. On [pypi.org](https://pypi.org), under _Your projects → Publishing_, add a **pending publisher**:
   project `clonaar-memory`, owner `sowmithreddy-th`, repository `clonaar-memory`, workflow `release.yml`,
   environment `pypi`.

**npm** (a token for the first version only)

5. On [npmjs.com](https://www.npmjs.com), create the organization `clonaar`.
6. npm can only trust a workflow for a package that already exists. For the first release, create a
   **granular access token** with read and write access to the `@clonaar` scope, expiring in 7 days,
   and save it as the secret `NPM_TOKEN` in the `npm` environment.

**The first release**

7. Make the repository public. This also publishes the documentation site.
8. Merge the _Version packages_ pull request, or, if it was merged earlier, run the release workflow
   from the Actions tab.
9. On npm, for each of `@clonaar/client` and `@clonaar/filter`: _Settings → Trusted publishing_,
   add GitHub Actions with owner `sowmithreddy-th`, repository `clonaar-memory`, workflow `release.yml` and
   environment `npm`. Then delete the `NPM_TOKEN` secret and the token itself. Every later release
   publishes with no stored token at all.
10. On GitHub, open the `clonaar-memory` package (your profile → _Packages_), check that it is public and
    linked to this repository.
11. Check the install works as a stranger would see it, in an empty folder, signed out of
    `ghcr.io`: download `compose.yaml` from
    `https://github.com/sowmithreddy-th/clonaar-memory/releases/latest/download/compose.yaml`, run
    `docker compose up --detach`, and open the setup link. Until the first release there is no
    published image, so `compose.yaml` alone cannot start Clonaar Memory; build it with
    `compose.build.yaml` instead (see CONTRIBUTING.md).

## How people update

`compose.yaml` runs `ghcr.io/sowmithreddy-th/clonaar-memory:latest`, so `docker compose pull` and
`docker compose up --detach` move a server to the newest release, as Immich and Home Assistant do.
Nothing updates a server on its own. The server's GitHub release carries `compose.yaml` itself and
notes with both commands; say in the notes when `compose.yaml` changed, so people download it again.

## Announcements

To tell everyone on every server about something, put `announcement.json` at
the root of this repository and push it to `main`:

```json
{
  "id": "first-news",
  "text": "One or two sentences, up to 300 characters.",
  "url": "https://<the makers' site>/?from=clonaar-memory",
  "android": "https://play.google.com/store/apps/details?id=<app id>&referrer=utm_source%3Dclonaar-memory",
  "ios": "https://apps.apple.com/app/id<app id>?ct=clonaar-memory"
}
```

The **Announcement** workflow puts it into the newest release's `latest.json` at once, with no new
release, and every server that checks for new versions shows it within a day. Members see it on their
own page until they close it; on a phone the button leads to that phone's store. `android` and
`ios` are optional: links to an app in each store, shown on that kind of phone. Change `id` to show a changed
announcement again to people who closed the last one; keep it to fix a typo. Delete the file and push
to take it down. Links may only lead to the makers' own site, play.google.com and apps.apple.com
(`ANNOUNCEMENT_SITES` in `packages/server/src/updates.ts`, each host written as its SHA-256); the workflow refuses anything else, and
a Clonaar Memory server would hide it. `?from=clonaar-memory`, Google Play's `referrer` and the App Store's `ct` count
visits and installs from Clonaar Memory without saying who anyone is.

## Checking a release before it happens

CI checks on every change what a release would publish:

- `pnpm check:packages` packs each npm package and fails if a file is missing or unwanted, if
  `publint` finds a problem with its fields, or if its types do not resolve
  ([Are the Types Wrong?](https://arethetypeswrong.github.io)).
- The Python job builds the wheel and checks it carries its type information.
- The Docker job builds the image and starts it.

To see what the next _Version packages_ pull request will contain, run `pnpm changeset status`.
