<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.png">
  <img alt="Atrium: your AI knows you, Atrium lets it know your people." src="docs/images/banner-light.png" width="100%">
</picture>

# Atrium

**Your AI knows you. Atrium lets it know your people.**
Connect the assistants your family, friends or team already use, like ChatGPT and Claude. Your AI can
then draw on what each of them chose to share (what they know, what they have been through, how they
choose) to plan with them, decide together, and solve problems one of them has already solved. Each fact
is sorted as it is saved, so health, money and passwords never reach anyone else.

[![CI](https://github.com/sowmithreddy-th/atrium/actions/workflows/ci.yml/badge.svg)](https://github.com/sowmithreddy-th/atrium/actions/workflows/ci.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/demo-dark.gif">
  <img alt="A family weekend in 30 seconds. Mom, Dad and Priya tell their own assistants about themselves, and Atrium shares the walks, the hiking and the vegetarian diet but keeps Mom's knee surgery and Priya's money worries private and never keeps Mom's bank PIN. Ravi asks his assistant to plan a weekend away; it reads only the shared facts and plans around them. Mom's page then shows exactly what Ravi's assistant read." src="docs/images/demo-light.gif" width="720">
</picture>

<sub>Real output: the filter, the look-ups and the reply all ran, on a small local model. How it is made: [scripts/readme-images](scripts/readme-images).</sub>

> **Status:** early development. The design is settled and the packages below are being built in the open.
> Nothing is ready for production use yet.

## Why Atrium

Your assistant knows you, but most of what you do involves other people: a trip the whole family has
to enjoy, a move a friend made last year, a choice the team has to make, a problem someone you know has
already solved. Their own assistants know all of that. Sharing that memory would let yours draw on it,
but today it is all or nothing: if another person's assistant could read your memory, it would read everything:
your plans and tastes, and also your health, your money and your job search.

Atrium gives memory two sides, the way a Roman house had an atrium for guests and private rooms behind it:

| Placement     | Example                   | Who can use it                         |
| ------------- | ------------------------- | -------------------------------------- |
| `shared`      | "Loves gardening"         | Assistants of people you have approved |
| `private`     | "Is worried about a loan" | Only your own assistant                |
| `never_store` | A card number, a password | Nobody — it is not kept                |

Each fact is placed automatically when it is learned. Nobody has to sort hundreds of memories by hand,
and when the filter is unsure, it chooses the more private placement.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/member-page-dark.png">
  <img alt="Mom's Atrium page: her numbers at the top, then her memories, with the walks and the books shared and the knee surgery kept private because it is about health." src="docs/images/member-page-light.png" width="640">
</picture>

## What it helps with

- **Plan together.** "Plan a weekend away the whole family will enjoy." It plans around everyone's
  tastes and limits.
- **Decide together.** "Where should the five of us eat on Friday?" One answer that works for
  everyone, with the reason for it.
- **Learn from someone who has been there.** "Priya moved to Berlin last year. What would she tell me
  before I go?" Her experience, without waiting for her to reply.
- **Find who knows.** "Has anyone on the team moved a database to Postgres?" Who has done it, and what
  they learned.
- **Look after someone.** "Dad is staying with us next week. Plan his days." Around what he enjoys and
  what he can do.
- **Get the small things right.** "What should I get Mom for her birthday?" From what she actually
  likes, with the reason for each idea.

In every case your assistant reads only what each person chose to share, and only if they approved
you. Atrium does not speak for anyone: your assistant uses what they shared, and they can see every
read.

## How it is different

- **Memory for one assistant** (Mem0, Zep, Letta) helps an app remember its own user. Atrium sits
  between people: each person's own assistant saves to it, and the assistants of people they approved
  ask it.
- **An AI version of yourself** (Second Me) is built to act and speak as you. Atrium speaks for
  nobody: it hands over only what a person chose to share, and that person can see every read.
- **Sharing by hand**, in a note or a group chat, means deciding fact by fact what others may know.
  Atrium sorts each fact as it is saved, and when it is unsure, it keeps the fact private.

The same works for a small team ("has anyone here moved a database to Postgres?"), but families and
friends are where it started.

## How it works

```mermaid
sequenceDiagram
    participant Mom as Mom's assistant
    participant A as Atrium server
    participant Ravi as Ravi's assistant
    Mom->>A: save "getting back into gardening"
    A->>A: filter places it: shared
    Mom->>A: save "worried about a loan"
    A->>A: filter places it: private
    Ravi->>A: what would Mom like for her birthday?
    A->>A: has Mom approved Ravi? yes
    A-->>Ravi: shared facts only: "getting back into gardening"
    A->>A: record that Ravi asked
```

- **Permission first.** A person's shared facts are read only by people they approved, and every read is
  recorded where they can see it: which facts each person's assistant received, and that the private
  ones were never among them.

  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/assistants-saw-dark.png">
    <img alt="Mom's page: which of her shared facts Ravi's assistant read, and that her private ones were never among them." src="docs/images/assistants-saw-light.png" width="560">
  </picture>

- **Works with existing assistants.** Atrium speaks the Model Context Protocol, so assistants such as
  ChatGPT and Claude connect to it as a tool. Applications can use its HTTP API instead.
- **Runs where you run it.** Atrium is self-hosted. It sends nothing anywhere you did not configure.

## Stay up to date

If Atrium is useful to you, **star it** — it helps other people find it. To hear about each new
version, choose **Watch → Custom → Releases** at the top of this page, and GitHub will tell you when
one is published.

## Run it

```sh
git clone https://github.com/sowmithreddy-th/atrium.git
cd atrium
docker compose up --detach
docker compose logs atrium
```

The log shows a link to a setup page. It asks for a name, the model that sorts facts and your own
account; then you invite people from the administration page with a link, and each chooses their
own password. Members connect ChatGPT or Claude with their username and password, or Claude Code
and Cursor with a key their page makes. The [quick start](https://sowmithreddy-th.github.io/atrium/start/quick-start/)
walks through it.

To run it on a hosting service instead:

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/sowmithreddy-th/atrium)

## Packages

| Package                                            | Description                                                         | License    |
| -------------------------------------------------- | ------------------------------------------------------------------- | ---------- |
| [`@atrium-ai/filter`](packages/filter)             | Places each fact as shared, private or never stored                 | Apache-2.0 |
| [`@atrium-ai/core`](packages/core)                 | Memory model, permission rules and the service                      | AGPL-3.0   |
| [`@atrium-ai/store-sqlite`](packages/store-sqlite) | Keeps everything in one SQLite file                                 | AGPL-3.0   |
| [`@atrium-ai/client`](packages/client)             | Typed client for apps and agents                                    | Apache-2.0 |
| [`atrium-ai`](python) (Python)                     | The same client for Python, sync and async                          | Apache-2.0 |
| [`@atrium-ai/server`](packages/server)             | HTTP API and MCP connector ([API](docs/api.md), [MCP](docs/mcp.md)) | AGPL-3.0   |

The [placement benchmark](benchmarks/placement) measures the filter on invented people, the
[leak benchmark](benchmarks/leak) measures whether tricky wording or planted instructions make it
share what should stay private, and the
[examples](examples) show Atrium in use from TypeScript, Python and a Claude assistant. The [technical report](docs/report)
describes the design and how it was tested.

What comes next is in the [roadmap](docs/roadmap.md).

## Development

Requires Node.js 22 or later and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm build
pnpm test
pnpm lint
```

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

Atrium is licensed under the [GNU Affero General Public License v3.0](LICENSE), except the parts
other software builds on: the filter (`packages/filter`), the clients (`packages/client` and
`python`), the benchmarks (`benchmarks`) and the examples (`examples`). These are
licensed under the [Apache License 2.0](packages/filter/LICENSE) so they can be used in any
application. The name "Atrium" and its logo are not covered by either license; see
[TRADEMARK.md](TRADEMARK.md).
