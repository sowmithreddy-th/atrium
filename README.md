<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.png">
  <img alt="Clonaar Memory: your AI knows you. Clonaar Memory lets it know your people." src="docs/images/banner-light.png" width="100%">
</picture>

The internet solved access: every product, place and answer is one search away. What it hasn't
solved is **choosing**, and most choices aren't yours alone. A meal everyone at the table will love.
A gift that feels made for them. A trip that fits everyone. A big decision,
weighed the way the people you trust would weigh it. Your AI can list a hundred options,
but it doesn't know the people you're choosing with, so the hard part is still yours.

Clonaar Memory lets the people in your life lend your AI what they know about themselves: what they like,
what they avoid, and how they decide. Each person connects the assistant they already use (ChatGPT,
Claude, Gemini, Muse or Perplexity). It saves to Clonaar Memory as they talk. They can also answer a few
short questions about how they decide, or bring the memories they already have. Yours reads what
they chose to share. That turns a hundred options into the one that suits everyone, with the reasons why.

Clonaar Memory sorts each fact the moment it is saved: sensitive things like health and money stay private,
the rest is shared with your people, and a password is never kept at all. You never have to sort a
thing yourself.

[![CI](https://github.com/sowmithreddy-th/clonaar-memory/actions/workflows/ci.yml/badge.svg)](https://github.com/sowmithreddy-th/clonaar-memory/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

**Paper:** [Clonaar Memory: Sharing Assistant Memory Between People, and What Per-Fact Privacy Placement Can and Cannot Do](docs/clonaar-memory-paper.pdf) (PDF, 11 pages). The study behind it is in [benchmarks/paper](benchmarks/paper).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/demo-dark.gif">
  <img alt="Clonaar Memory in 30 seconds. Arun (Ravi's dad) and Sam tell their own assistants about themselves, and Lena answers a few questions on her Clonaar Memory page; Clonaar Memory shares the quiet restaurants, the marathon training, the spice, the thriller movies, the vegan diet, the early runs and the Thursday yoga, and keeps Sam's student loan private. Ravi asks his assistant where the four of them should eat, and it picks the Italian place for everyone with the reasons; then he asks how to fit exercise into his week, and it tells him what worked for Sam and Lena." src="docs/images/demo-light.gif" width="720">
</picture>

<sub>Real output: the filter, the look-ups and the reply all ran, on a small local model. How it is made: [scripts/readme-images](scripts/readme-images).</sub>

## Memory with two sides

Clonaar Memory gives memory two sides, the way a Roman house had an atrium for guests and private rooms behind it:

| Placement     | Example                    | Who can use it                          |
| ------------- | -------------------------- | --------------------------------------- |
| `shared`      | "Loves gardening"          | Assistants of the people on your server |
| `private`     | "Is paying off a car loan" | Only your own assistant                 |
| `never_store` | A card number, a password  | Nobody — it is not kept                 |

Each fact is placed automatically when it is learned. Nobody has to sort hundreds of memories by hand,
and when the filter is unsure, it chooses the more private placement.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/member-page-dark.png">
  <img alt="Arun's Clonaar Memory page: his numbers at the top, then his memories, with the quiet restaurants, the marathon training and the thriller movies shared." src="docs/images/member-page-light.png" width="640">
</picture>

## What it helps with

- **Choose for the group.** "Saturday night with Arun, Sam and Lena: Thai, steakhouse or Italian?" One
  pick that suits everyone at the table, with the reasons.
- **Learn from people who have been there.** "I keep failing to fit exercise into my week. What worked
  for Sam and Lena?" What actually worked for them, in their own words.
- **Find a gift that feels made for them.** "A birthday gift for Arun under $100?" Ideas from what Arun
  shared, like the Boston Marathon training and the thriller movies, each with the reason it suits him.
- **Plan a trip that fits everyone.** "A weekend away with Sam and Lena in March?" A plan built around
  what each of them likes and avoids.
- **Weigh a big decision the way they would.** "Bigger flat, or one closer to work? What would Arun
  weigh?" Arun shared that he always trades space for time, so it says he would probably pick the
  closer one, and tells you that is why.

Most useful of all is how someone decides. Besides what their assistant saves, each person can answer
short questions on their Clonaar Memory page: a recent choice and what tipped it, or a rule of thumb they go
by. When your assistant draws on one, it says what the person shared and what it is guessing from
that. It never guesses their money choices, their feelings or what is going on in their life; for
those, it suggests you ask them.

In every case your assistant reads only what each person chose to share, and only with their
permission. Clonaar Memory speaks for no one: your assistant uses what they shared, and they can see how often
it is used, never who asked.

## How it is different

- **Your assistant's own memory** (ChatGPT, Claude, Gemini) knows only you. Even in ChatGPT's group
  chats, your memory is never shared with anyone. Clonaar Memory is the memory of the people around you,
  across whichever assistants they use.
- **Memory that follows you between apps** (Mem0's OpenMemory, Supermemory, Zep, Letta) carries one
  person's memory from one tool to another. Clonaar Memory connects people, not tools: everyone keeps their
  own assistant and their own memories, and shares only what they choose.
- **Digital minds of experts and creators** (Delphi) let one well-known person answer a large
  audience, in their own voice. Clonaar Memory is for everyone else: the friends and family whose tastes,
  experience and judgement shape your choices, shared only with the people they know.
- **Sharing by hand**, in a note or a group chat, means deciding fact by fact what others may know,
  and remembering to keep it up to date. Clonaar Memory sorts each fact as it is saved, and when it is
  unsure, it keeps the fact private.

## How it works

Think of it as three steps: **save, sort, ask.** Your people's facts go in through their own
assistants, a filter decides where each one belongs, and your assistant reads only what helps with
your question.

1. **Save.** As Sam talks to ChatGPT, it saves the lasting things Sam mentions: "Can't handle spicy
   food". Lena answers a few questions on her Clonaar Memory page instead. One fact at a time, in their own
   words.
2. **Sort.** Each fact is placed the moment it arrives: **shared** with Sam's people, **private** to
   Sam's own assistant, or **not kept** at all if it is a password or a card number. When the filter
   is unsure, it keeps the fact private. Sam can move any fact later.
3. **Ask.** When Ravi asks "Saturday night with Arun, Sam and Lena: Thai, steakhouse or Italian?",
   his assistant asks Clonaar Memory about all three at once. Clonaar Memory checks that Ravi may read each of them,
   picks only the shared facts that bear on dinner, and sends them with rules for answering: say
   what they shared, and mark anything else as a guess.

```mermaid
sequenceDiagram
    participant Sam as Sam's ChatGPT
    participant A as Clonaar Memory
    participant Ravi as Ravi's assistant
    Sam->>A: save "Can't handle spicy food"
    A->>A: sort: shared
    Sam->>A: save "Is paying off a student loan"
    A->>A: sort: private
    Ravi->>A: Thai, steakhouse or Italian? (about Arun, Sam, Lena)
    A->>A: may Ravi read them? which shared facts bear on dinner?
    A-->>Ravi: "Can't handle spicy food" (+ Arun's and Lena's)
    A->>A: one more question answered for Sam (never who asked, or what)
```

- **Nothing private leaves.** Private facts are never sent to anyone else's assistant, and looking
  someone up leaves no trace: Sam sees only how many questions their facts answered, so a surprise
  stays a surprise.
- **Works with the assistant you already use.** Clonaar Memory speaks the Model Context Protocol, so ChatGPT,
  Claude, Gemini, Muse and Perplexity connect to it as a tool. Applications can use its HTTP API
  instead.
- **Runs where you run it.** On your own server, or as one hosted service for many families. A
  self-hosted Clonaar Memory sends nothing anywhere you did not set up, except a once-a-day check for a new
  version that carries nothing about anyone ([what it sends](website/src/content/docs/start/privacy.md)).

## Run it

You don't need to download or fork this repository to run Clonaar Memory: it is the source code. Pick one
of these instead.

**Free, on Cloudflare.** Press the button, connect a GitHub account when Cloudflare asks, make up a
setup code and press **Deploy**. Your server is up in a couple of minutes, updates itself every week
and needs no payment card.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/sowmithreddy-th/clonaar-memory-cloudflare)

The [step-by-step guide](https://sowmithreddy-th.github.io/clonaar-memory/guides/run-a-server/#on-cloudflare-free) shows every screen, including what to do if
Cloudflare shows you a list of repositories.

**On any computer, with Docker.** In an empty folder:

```sh
curl -fsSLO https://github.com/sowmithreddy-th/clonaar-memory/releases/latest/download/compose.yaml
docker compose up --detach
docker compose logs clonaar-memory
```

The last command shows the link to your setup page. (In Windows PowerShell, type `curl.exe`
instead of `curl`.)

**On a hosting service,** such as Render, for a few dollars a month:

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/sowmithreddy-th/clonaar-memory)

However you run it, setup asks for a name, the model that sorts facts and your own account. Then you
invite people with a link, and each connects ChatGPT, Claude, Gemini, Muse or Perplexity with their own
username and password. The [quick start](https://sowmithreddy-th.github.io/clonaar-memory/start/quick-start/)
walks through it, and [Run a server](https://sowmithreddy-th.github.io/clonaar-memory/guides/run-a-server/) covers HTTPS, backups and updates.

**One site for many families.** Clonaar Memory can also run as one service that anyone signs up to, so
nobody needs a server, a model key or a setup of their own. Each person gets their own home for their
memories, and a group is only a list of who shares with whom: one invite link brings a family in, and
leaving a group stops the sharing without deleting anything. [Running Clonaar Memory for families and
friends](docs/hosting.md) explains how it works and how to run it.

## For developers

Two ways in.

**Use the privacy filter in your own app.** Any app that remembers things about people has to decide
what that memory may tell someone else. `@clonaar/filter` answers it for one fact at a time:
`shared`, `private` or `never_store`, with the reason. Fixed-shape secrets (card numbers, PINs,
API keys) are refused before any model sees them, and when the model is unsure, the fact stays
private. It works with OpenAI, Anthropic or a local model.

```ts
import OpenAI from 'openai';
import { createFilter, MemoryVerdictCache } from '@clonaar/filter';
import { openAIModel } from '@clonaar/filter/openai';

const filter = createFilter({
  model: openAIModel({ client: new OpenAI(), model: 'gpt-5.4-mini' }),
  cache: new MemoryVerdictCache(),
});

(await filter.place('Loves thriller movies')).placement; // 'shared'
(await filter.place('Is paying off a car loan')).placement; // 'private'
(await filter.place('Bank PIN is 4821')).placement; // 'never_store', the model is never asked
```

It is measured, not promised, on facts it was never tuned on. We pulled 2,622 facts out of 300
LongMemEval conversations with Mem0's own extraction prompt, had GPT-5.4 and Claude Sonnet 5.5 each
label them against a written rubric, and scored the filter (gpt-5.4-mini) once, by rules fixed in
advance ([study](benchmarks/paper)):

| On facts never seen while tuning                | Private facts shared | Harmless facts held back |
| ----------------------------------------------- | -------------------- | ------------------------ |
| **`@clonaar/filter`**                           | **8%** (10 of 123)   | **3%** (71 of 2,161)     |
| Same written rules in one prompt, same model    | 8%                   | 3%                       |
| One "is this private?" prompt, same model       | 27%                  | 30%                      |
| A strict public/private classifier (AIM-style¹) | 1%                   | 98%                      |
| Typical memory (no check: share everything)     | 100%                 | 0%                       |

A fact counts as private only when both judges say so; facts they disagree on are reported
separately. The judges agree with people's own privacy ratings (ConfAIde) at a Spearman correlation
of 0.76. What still slips through is listed in full: among the 10, a mortgage pre-approval, the
name of a neurologist, two facts about a Bible study group and a planned talk with a partner.

Most of the gain is the written rules, not the way the checks are wired: given the same rules in one
prompt, the same model did just as well. What the filter adds is for when a model fails: card numbers
and passwords are refused by a pattern check that needs no model, a check that errors, times out or is
unsure keeps the fact private, and every decision records its reason for you to read.

Which design leaks least depends on whose labels you use. The judges above applied the same written
rules the filter follows. When they labelled the facts again with only the setting described, the
rules-in-one-prompt shared 19% of private facts and the filter 46%, most of the difference being
everyday spending. On three volunteers' labels the one-prompt version also leaked less (8 of 84
against 15). The [paper](docs/clonaar-memory-paper.pdf) reports all three.

What it does not do: it is a guard against sharing what people say in ordinary words, not a lock
against someone who sets out to disguise a fact. An attacker that read its prompts and saw every
verdict got 11 to 13 of 20 private facts past it with rewordings such as "works from a base of about 80k
a year" for an income, depending on which model judged the rewrites. Every result, every mistake and every attack attempt is published in
[the study](benchmarks/paper), with how to run it again.

¹ Rebuilt from the description in Johnson et al. (2026); their prompt is not published.

The [placement benchmark](benchmarks/placement) is the filter's rule test: in three runs of its 127
invented statements, none of the 210 judgements of a private or never-store statement shared it.

**Build on Clonaar Memory.** Your app or agent can save to a Clonaar Memory server and ask it about people, through the
[TypeScript](packages/client) or [Python](python) client, the [HTTP API](docs/api.md) or the
[MCP connector](docs/mcp.md). Run one for yourself with the Docker command above to try it.

### Packages

| Package                                          | Description                                                         | License    |
| ------------------------------------------------ | ------------------------------------------------------------------- | ---------- |
| [`@clonaar/filter`](packages/filter)             | Places each fact as shared, private or never stored                 | Apache-2.0 |
| [`@clonaar/core`](packages/core)                 | Memory model, permission rules and the service                      | Apache-2.0 |
| [`@clonaar/store-sqlite`](packages/store-sqlite) | Keeps everything in one SQLite file                                 | Apache-2.0 |
| [`@clonaar/client`](packages/client)             | Typed client for apps and agents                                    | Apache-2.0 |
| [`clonaar-memory`](python) (Python)              | The same client for Python, sync and async                          | Apache-2.0 |
| [`@clonaar/server`](packages/server)             | HTTP API and MCP connector ([API](docs/api.md), [MCP](docs/mcp.md)) | Apache-2.0 |

The [study](benchmarks/paper) measures the filter on published conversations (LoCoMo, LongMemEval,
PrivacyLens) against eight other ways of deciding, the [placement benchmark](benchmarks/placement)
tests its rules on invented people, the [leak benchmark](benchmarks/leak) tries tricky wording and
planted instructions, and the
[examples](examples) show Clonaar Memory in use from TypeScript, Python and a Claude assistant. The [paper](docs/clonaar-memory-paper.pdf)
([source](docs/report)) describes the design and how it was tested.

What comes next is in the [roadmap](docs/roadmap.md).

## Stay up to date

If Clonaar Memory is useful to you, **star it** — it helps other people find it. To hear about each new
version, choose **Watch → Custom → Releases** at the top of this page, and GitHub will tell you when
one is published.

## Development

Clonaar Memory is open: any assistant can join it through the Model Context Protocol, and every part of it
is here. If you want AI that brings people closer while what's private stays private, build it with us.

Requires Node.js 22 or later and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm build
pnpm test
pnpm lint
```

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

All of Clonaar Memory is licensed under the [Apache License 2.0](LICENSE): the server, the filter, the
clients, the benchmarks and the examples, so any of it can be used in any application, open or
closed. The name "Clonaar Memory" and its logo are not covered by the license; see
[TRADEMARK.md](TRADEMARK.md).
