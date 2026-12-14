<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.png">
  <img alt="Atrium: your AI knows you, Atrium lets it know your people." src="docs/images/banner-light.png" width="100%">
</picture>

# Atrium

**Your AI knows you. Atrium lets it know your people.**

The internet solved access: every product, place and answer is one search away. What it hasn't
solved is **choosing**, and most choices aren't yours alone. A dinner everyone at the table will eat.
A gift your loved ones will actually use. A trip everyone will enjoy. A job offer, a move, a big
purchase, weighed the way the people you trust would weigh it. Your AI can list a hundred options,
but it doesn't know the people you're choosing with, so the hard part is still yours.

Atrium lets the people in your life lend your AI what they know about themselves: what they like,
what they avoid, and how they decide. Each person connects the assistant they already use (ChatGPT,
Claude, Gemini, Muse or Perplexity). It saves to Atrium as they talk, and yours reads what they
chose to share. That turns a hundred options into the one that suits everyone, with the reasons why.

Each fact is sorted as it is saved. Tastes and plans are shared, health, money and worries stay
private, and passwords are never kept. Nobody sorts anything by hand.

[![CI](https://github.com/sowmithreddy-th/atrium/actions/workflows/ci.yml/badge.svg)](https://github.com/sowmithreddy-th/atrium/actions/workflows/ci.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/demo-dark.gif">
  <img alt="A family weekend in 30 seconds. Mom, Dad and Priya tell their own assistants about themselves, and Atrium shares the walks, the hiking and the vegetarian diet but keeps Mom's knee surgery and Priya's money worries private and never keeps Mom's bank PIN. Ravi asks his assistant to plan a weekend away; it reads only the shared facts and plans around them." src="docs/images/demo-light.gif" width="720">
</picture>

<sub>Real output: the filter, the look-ups and the reply all ran, on a small local model. How it is made: [scripts/readme-images](scripts/readme-images).</sub>

## Our vision

Every AI assistant is being built to know one person. But people don't live alone: most of what
matters — a weekend away, a dinner, a hard choice, a gift — involves the people around you. Today
each person's AI keeps them in a sealed room, and the only way to open it is to open everything:
their tastes and plans, but also their health, their money and their worries.

**We believe the people in your life should be able to lend your AI what they know about themselves,
on their terms.** Only what they choose to share, read only by the people they let in, with the private
parts never leaving. Not a copy of anyone, and never an AI speaking for them: just the people you
love, a little closer in every answer.

Atrium is an open, self-hosted start that any assistant can join through an open standard. If you
want AI that brings people together without exposing them, build it with us.

## Memory with two sides

Atrium gives memory two sides, the way a Roman house had an atrium for guests and private rooms behind it:

| Placement     | Example                   | Who can use it                          |
| ------------- | ------------------------- | --------------------------------------- |
| `shared`      | "Loves gardening"         | Assistants of the people on your Atrium |
| `private`     | "Is worried about a loan" | Only your own assistant                 |
| `never_store` | A card number, a password | Nobody — it is not kept                 |

Each fact is placed automatically when it is learned. Nobody has to sort hundreds of memories by hand,
and when the filter is unsure, it chooses the more private placement.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/member-page-dark.png">
  <img alt="Mom's Atrium page: her numbers at the top, then her memories, with the walks and the books shared and the knee surgery kept private because it is about health." src="docs/images/member-page-light.png" width="640">
</picture>

## What it helps with

- **Plan together.** "Plan a weekend away the whole family will enjoy." It plans around everyone's
  tastes and limits.
- **Think it through the way they would.** "I'm choosing between a bigger flat and one closer to work.
  What would Dad weigh?" Dad shared that he always trades space for time, so it says he would probably
  pick the closer one, and tells you that is why.
- **Cook for everyone.** "Everyone's coming for Sunday lunch. What should I make?" A menu that suits
  each person at the table.
- **Find what you share.** "Find something Priya and I would both enjoy this Saturday." Something you
  both like, from what each of you shared.
- **Find the right gift.** "Find Mom a birthday gift under $200 that she would really enjoy." Ideas from
  what she shared, like her short walks and her Agatha Christie novels, each with the reason it suits her.

Most useful of all is how someone decides. Each person can answer ten short questions about it, such
as a recent choice and what tipped it, or a rule of thumb they go by. When your assistant draws on
one, it says what the person shared and what it is guessing from that. It never guesses their money
choices, their feelings or what is going on in their life; for those, it suggests you ask them.

In every case your assistant reads only what each person chose to share, and only if you are on
their Atrium (or, if they chose to approve each reader, once they have approved you). Atrium speaks
for no one: your assistant uses what they shared, and they can see how often it is used, never who
asked.

## How it is different

- **Memory for one assistant** (Mem0, Zep, Letta) helps an app remember its own user. Atrium sits
  between people: each person's own assistant saves to it, and the assistants of the people on the same Atrium
  ask it.
- **An AI version of yourself** (Second Me) is built to act and speak as you. Atrium speaks for
  nobody: it hands over only what a person chose to share.
- **Sharing by hand**, in a note or a group chat, means deciding fact by fact what others may know.
  Atrium sorts each fact as it is saved, and when it is unsure, it keeps the fact private.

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
    A->>A: may Ravi read Mom? yes, they are on the same Atrium
    A-->>Ravi: shared facts only: "getting back into gardening"
    A->>A: count one more answer for Mom (never who asked)
```

- **Permission first.** A person's shared facts are read only by the family or friends on their
  Atrium, or only by those they approve, if they choose that. Private facts are never sent. Looking
  someone up leaves no trace: they see how many questions their facts answered, never who asked or
  what, so a surprise stays a surprise.
- **Works with existing assistants.** Atrium speaks the Model Context Protocol, so ChatGPT, Claude,
  Gemini, Muse and Perplexity connect to it as a tool. Applications can use its HTTP API instead.
- **Runs where you run it.** Atrium is self-hosted and sends nothing anywhere you did not set up,
  except a once-a-day check for a new version that carries nothing about anyone. That check can also
  bring a short note from the people who make Atrium, which each person can close; turning the check
  off stops both.

## Run it

You don't need to download or fork this repository to run Atrium: it is the source code. Pick one
of these instead.

**Free, on Cloudflare.** Press the button, connect a GitHub account when Cloudflare asks, make up a
setup code and press **Deploy**. Your Atrium is up in a couple of minutes, updates itself every week
and needs no payment card.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/sowmithreddy-th/atrium-cloudflare)

The [step-by-step guide](https://sowmithreddy-th.github.io/atrium/guides/run-a-server/#on-cloudflare-free) shows every screen, including what to do if
Cloudflare shows you a list of repositories.

**On any computer, with Docker.** In an empty folder:

```sh
curl -fsSLO https://github.com/sowmithreddy-th/atrium/releases/latest/download/compose.yaml
docker compose up --detach
docker compose logs atrium
```

The last command shows the link to your setup page. (In Windows PowerShell, type `curl.exe`
instead of `curl`.)

**On a hosting service,** such as Render, for a few dollars a month:

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/sowmithreddy-th/atrium)

However you run it, setup asks for a name, the model that sorts facts and your own account. Then you
invite people with a link, and each connects ChatGPT, Claude, Gemini, Muse or Perplexity with their own
username and password. The [quick start](https://sowmithreddy-th.github.io/atrium/start/quick-start/)
walks through it, and [Run a server](https://sowmithreddy-th.github.io/atrium/guides/run-a-server/) covers HTTPS, backups and updates.

**One site for many families.** Atrium can also run as one service that anyone signs up to, so
nobody needs a server, a model key or a setup of their own. Each person gets their own home for their
memories, and a group is only a list of who shares with whom: one invite link brings a family in, and
leaving a group stops the sharing without deleting anything. [Running Atrium for families and
friends](docs/hosting.md) explains how it works and how to run it.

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

## Stay up to date

If Atrium is useful to you, **star it** — it helps other people find it. To hear about each new
version, choose **Watch → Custom → Releases** at the top of this page, and GitHub will tell you when
one is published.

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
