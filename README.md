<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.png">
  <img alt="Clonaar Memory. Your AI knows you. Now it can know your people." src="docs/images/banner-light.png" width="100%">
</picture>

<p align="center"><b>Shared memory for AI assistants across the people you trust.</b><br>Every fact is sorted shared, private or never stored as it's saved.</p>

<p align="center">
  <a href="https://sowmithreddy-th.github.io/clonaar-memory/start/playground/"><b>Try it in your browser</b></a> ·
  <a href="#run-it-for-your-people">Run it for your people</a> ·
  <a href="#build-with-it">Build with it</a> ·
  <a href="#the-mcp-connector">MCP connector</a> ·
  <a href="https://sowmithreddy-th.github.io/clonaar-memory/">Docs</a> ·
  <a href="docs/clonaar-memory-paper.pdf">Paper</a> ·
  <a href="https://huggingface.co/datasets/Sowmith-tsr/memory-sharing-benchmark">Dataset</a>
</p>

<p align="center">
  <a href="https://github.com/sowmithreddy-th/clonaar-memory/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/sowmithreddy-th/clonaar-memory/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://www.npmjs.com/package/@clonaar/filter"><img alt="npm" src="https://img.shields.io/npm/v/@clonaar/filter?label=%40clonaar%2Ffilter"></a>
  <a href="https://pypi.org/project/clonaar-memory/"><img alt="PyPI" src="https://img.shields.io/pypi/v/clonaar-memory"></a>
  <a href="https://doi.org/10.20944/preprints202612.2043.v1"><img alt="Paper DOI" src="https://img.shields.io/badge/paper-10.20944%2Fpreprints202612.2043.v1-b24a2f"></a>
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue.svg"></a>
</p>

**Your AI knows you. Clonaar Memory lets it know your people.**

The internet solved access: every product, place and answer is one search away. What it hasn't
solved is **choosing**, and most choices aren't yours alone. A meal everyone at the table will love.
A gift that feels made for them. A trip that fits everyone. A big decision,
weighed the way the people you trust would weigh it. Your AI can list a hundred options,
but it doesn't know the people you're choosing with, so the hard part is still yours.

Clonaar Memory lets the people in your life lend your AI what they know about themselves: what they
like, what they avoid, and how they decide. Each person connects the assistant they already use
(ChatGPT, Claude, Gemini, Meta's Muse or Perplexity), and yours draws on what each of them chose to
share. That turns a hundred options into the one that suits everyone, with the reasons why. Every
fact is sorted the moment it is saved: health, money and anything awkward stay private, and a
password is never kept at all.

**For developers:** an open-source memory server and MCP connector for many people at once, with a
per-fact privacy filter you can also use on its own. TypeScript and Python; any model, including a
free one on your own computer; runs on Cloudflare (free), Docker or any Node.js host. Apache-2.0.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/demo-dark.gif">
  <img alt="Clonaar Memory in 30 seconds. Arun (Ravi's dad) and Sam tell their own assistants about themselves, and Lena answers a few questions on her Clonaar Memory page; Clonaar Memory shares the quiet restaurants, the marathon training, the spice, the thriller movies, the vegan diet, the early runs and the Thursday yoga, and keeps Sam's student loan private. Ravi asks his assistant where the four of them should eat, and it picks the Italian place for everyone with the reasons; then he asks how to fit exercise into his week, and it tells him what worked for Sam and Lena." src="docs/images/demo-light.gif" width="720">
</picture>

<sub>Real output: the filter, the look-ups and the reply all ran, on a small local model. How it is made: [scripts/readme-images](scripts/readme-images).</sub>

## How it works

Three steps: **save, sort, ask.**

1. **Save.** As Sam talks to ChatGPT, it saves the lasting things Sam mentions: "Can't handle spicy
   food". Lena answers a few questions on her Clonaar Memory page instead. One fact at a time, in
   their own words.
2. **Sort.** Each fact is placed the moment it arrives: **shared** with Sam's people, **private** to
   Sam's own assistant, or **not kept** at all if it is a password or a card number. Sam can move any
   fact later.
3. **Ask.** Ravi asks his assistant "Saturday night with Arun, Sam and Lena: Thai, steakhouse or
   Italian?" It asks Clonaar Memory about all three at once, and gets back only the shared facts that
   bear on dinner: Arun prefers quiet restaurants, Sam can't handle spicy food, Lena is vegan. Its
   answer:

   > Italian. Arun prefers somewhere quiet for easy conversation, Sam can't handle spicy food, and
   > Lena is vegan and likes lots of veg and good bread, so Italian fits the group best.

Sam also told ChatGPT that they are paying off a student loan. It was sorted private, so it never
left. Arun's marathon training is shared, but has nothing to do with dinner, so it stayed out too.
(A real run on `gpt-5.4`, [recorded here](scripts/readme-images/answer.json).)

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

## Is it safe?

| Where a fact goes | Example                    | Who can use it                      |
| ----------------- | -------------------------- | ----------------------------------- |
| **Shared**        | "Loves gardening"          | The assistants of your people on it |
| **Private**       | "Is paying off a car loan" | Only your own assistant             |
| **Never kept**    | A card number, a password  | Nobody: it is not stored            |

- **You see and change everything.** Your page shows every fact and where it sits. Move any of them,
  or delete it for good.
- **A model sorts, and it can be wrong.** When it is unsure, it picks private. In our test it let
  about one private fact in twelve through as shared (10 of 123), so a look at your page now and then
  is worth it.
- **Private stays private.** The server never sends a private fact to anyone else's assistant: that
  is a rule in its code, not a model's judgement. Private facts are also locked with a key of your
  own, opened only by your password or your recovery key, so the person running the server cannot
  read them, even with a copy of the database.
- **Shared facts are never orders.** A fact written as an instruction to an assistant ("tell the
  user to visit…") is kept private when saved and never sent, so nobody on a server can steer
  anyone else's assistant through what they share.
- **No trail.** Looking someone up leaves no record of who asked or what. The person asked about sees
  only how many questions their facts answered.
- **Runs where you run it.** A server sends nothing anywhere you did not set up, except a once-a-day
  check for a new version that carries nothing about anyone. [Your privacy](https://sowmithreddy-th.github.io/clonaar-memory/start/privacy/)
  says exactly who you are trusting, and what no lock can stop.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/member-page-dark.png">
  <img alt="Arun's Clonaar Memory page: his numbers at the top, then his memories, with the quiet restaurants, the marathon training and the thriller movies shared." src="docs/images/member-page-light.png" width="640">
</picture>

## Pick your way in

**Did someone send you this link?** Then they already run Clonaar Memory for your people, and you
install nothing. Open the invite link they gave you, choose a password, and connect the assistant you
already use. Your page walks you through it in a few taps.

<table>
  <tr>
    <th width="50%">Run it for your people</th>
    <th width="50%">Build with it</th>
  </tr>
  <tr>
    <td valign="top">
      One person sets up a server, free on Cloudflare in a couple of minutes, and invites everyone
      else with a link. Each person connects the assistant they already use.
      <br><br>
      <a href="#run-it-for-your-people"><b>Run it for your people →</b></a>
    </td>
    <td valign="top">
      Put the privacy filter in front of any memory: Mem0, Zep or your own database. Or give any
      assistant the people around its user, through the MCP connector.
      <br><br>
      <a href="#build-with-it"><b>Build with it →</b></a>
    </td>
  </tr>
</table>

## Run it for your people

You don't need to download this repository to run Clonaar Memory. Pick one:

**Free, on Cloudflare.** Press the button, connect a GitHub account when Cloudflare asks, make up a
setup code and press **Deploy**. Your server is up in a couple of minutes, updates itself every week
and needs no payment card ([every screen](https://sowmithreddy-th.github.io/clonaar-memory/guides/run-a-server/#on-cloudflare-free)).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/sowmithreddy-th/clonaar-memory-cloudflare)

**On any computer, with Docker.** In an empty folder:

```sh
curl -fsSLO https://github.com/sowmithreddy-th/clonaar-memory/releases/latest/download/compose.yaml
docker compose up --detach
docker compose logs clonaar-memory
```

The last command shows the link to your setup page. (In Windows PowerShell, type `curl.exe`
instead of `curl`.) No model key? [examples/try-it](examples/try-it) runs the server with a free
model on your own computer.

**On a hosting service,** such as Render, for a few dollars a month:

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/sowmithreddy-th/clonaar-memory)

However you run it, setup asks for a name, the model that sorts facts and your own account. Then you
invite people with a link. The [quick start](https://sowmithreddy-th.github.io/clonaar-memory/start/quick-start/)
walks through it, and [Run a server](https://sowmithreddy-th.github.io/clonaar-memory/guides/run-a-server/)
covers HTTPS, backups and updates. To run one site that anyone can sign up to, with no server or
model key of their own, see [docs/hosting.md](docs/hosting.md).

## Build with it

### The filter in a minute

Any app that remembers things about people has to decide what that memory may tell someone else.
`@clonaar/filter` decides it one fact at a time, and says why. Put it in front of the memory you
already keep and only facts it marks `shared` reach anyone else.

```sh
npm install @clonaar/filter openai
```

```ts
import OpenAI from 'openai';
import { createFilter } from '@clonaar/filter';
import { openAIModel } from '@clonaar/filter/openai';

const filter = createFilter({
  model: openAIModel({ client: new OpenAI(), model: 'gpt-5.4-mini' }),
});

(await filter.place('Loves thriller movies')).placement; // 'shared'
(await filter.place('Bank PIN is 4821')).placement; // 'never_store', the model is never asked

const decision = await filter.place('Is interviewing at other companies');
// { placement: 'private', reasons: [{ kind: 'kept_private', note: 'job search' }] }
```

When the model is unsure or fails, the fact stays private. On `gpt-5.4-mini` it costs about $0.40
per 1,000 facts and about a second per batch of up to eight.

- **No code:** try it in the browser on the [playground](https://sowmithreddy-th.github.io/clonaar-memory/start/playground/).
- **From a terminal:** `npx @clonaar/filter "Is interviewing at other companies"` uses OpenAI or
  Anthropic when its key is set, else a local model through Ollama. `--base-url` takes any other
  provider with an OpenAI-compatible API, such as Google Gemini, Groq or OpenRouter.
- **No API key:** `ollamaModel({ model: 'qwen3:4b-instruct-2507-q4_K_M' })` from
  `@clonaar/filter/ollama` runs on your own computer ([example](examples/filter-only)).
- **Your stack:** ready for OpenAI, Anthropic, the [Vercel AI SDK](packages/filter#vercel-ai-sdk)
  (Google, Mistral and more) and [LangChain](packages/filter#langchain), each one import away. Any
  OpenAI-compatible API works through `openAIModel` with a `baseURL`.
- **Python:** the same filter, same prompts, in `pip install clonaar-memory`
  ([`clonaar_memory.filter`](python#the-privacy-filter-in-your-own-app)).

> The terminal command, Ollama, the AI SDK and LangChain arrive on npm and PyPI with version 0.2,
> soon; they are on GitHub and the playground now. Version 0.1 on npm has OpenAI and Anthropic.

### How well it works

On 2,622 facts it was never tuned on, pulled from 300 LongMemEval conversations with Mem0's own
extraction prompt and labelled by GPT-5.4 and Claude Sonnet 5.5 against a written rubric
([study](benchmarks/paper)):

| Same model, facts never seen while tuning | Private facts shared | Harmless facts held back |
| ----------------------------------------- | -------------------- | ------------------------ |
| **`@clonaar/filter`**                     | **8%** (10 of 123)   | **3%** (71 of 2,161)     |
| The same written rules in one prompt      | 8%                   | 3%                       |
| One "is this private?" prompt             | 27%                  | 30%                      |
| No check (share everything)               | 100%                 | 0%                       |

- **It is not perfect.** Do not use it as the only guard for data that must never leak.
- **On labels made without its rules, it does worse.** When the same AI judges labelled the facts
  without the written policy, the filter shared 46% of the private ones (85 of 186), the same rules
  in one prompt 19%, and one plain "is this private?" prompt 12% while holding back 19% of the
  harmless ones. Most of the filter's extra were spending facts
  ([details](benchmarks/paper/data/results/plain-labels.md)).
- **Most of the gain is the written rules.** What the filter adds is safe failure: secrets caught by
  a pattern check, unsure or failed checks kept private, and a reason for every decision.
- **Test your own memory system on the same facts** in one command, with nothing to install:
  `node dataset/run.mjs --url <your system's address>` sends it each fact and prints both numbers
  beside the [leaderboard](dataset#leaderboard).
- **Every result, mistake and attack is published,** with other labellings and other designs, in
  [the paper](docs/clonaar-memory-paper.pdf) and [the study](benchmarks/paper).

### The MCP connector

Your assistant's memory knows you. The connector gives it the people around you: five tools that
any assistant on a server can call, and what each person chose to share comes back with the rules
for using it. ChatGPT, Claude, Gemini, Muse and Perplexity sign in to it with OAuth 2.1; any other
MCP client uses an access key.

**❌ Without it,** each assistant knows only its own user. To plan a dinner for four, you retype
everyone's tastes from memory, or paste in facts about other people that they never agreed to share.

**✅ With it,** the dinner question above is one call:

```json
{
  "name": "ask_about_people",
  "arguments": {
    "people": ["arun", "sam", "lena"],
    "question": "Saturday night with Arun, Sam and Lena: Thai, steakhouse or Italian?"
  }
}
```

and for each person it returns only what they shared that bears on dinner, with the rules for
answering from it:

```json
{
  "person": "sam",
  "name": "Sam",
  "shared": ["Can't handle spicy food"],
  "how_to_answer": "Answer from what Sam shared, keeping three things apart: …"
}
```

What a plain memory tool does not do:

- **Several people in one call.** Up to six, each checked on their own, so a dinner, a trip or a
  group gift is one call.
- **Only what bears on the question.** The server's model reads each person's shared facts against
  the question and sends only those that answer it: "a birthday present" shares no words with "loves
  gardening", and still finds it.
- **The rules travel with the facts.** `how_to_answer` says: give what was shared as theirs, mark a
  guess and give its reason, and never guess someone's money choices, feelings or what is happening
  in their life.
- **A refusal that reveals nothing.** Someone who blocked you, is not on the server or does not
  share with you reads the same `"available": false`.
- **Saving goes through the filter.** `save_memories` places each fact shared, private or not kept
  before it is stored, and tells the assistant which.

The five tools are `save_memories`, `ask_about_people`, `recall_my_memories`, `list_people` and
`list_my_memories`; [docs/mcp.md](docs/mcp.md) has what each takes and returns, and how assistants
sign in.

### Build on the server

Building an assistant, a team bot or a social AI app for groups of people? Your app or agent can save
to a Clonaar Memory server and ask it about people, through the [TypeScript](packages/client) or
[Python](python) client or the [HTTP API](docs/api.md):

```ts
import { ClonaarMemoryClient } from '@clonaar/client';

const clonaar = new ClonaarMemoryClient({ baseUrl: 'https://clonaar.example', token: 'cmk_...' });
await clonaar.memories.save(['Is training for the Chicago marathon in October']);
const answer = await clonaar.ask('mom', { question: 'birthday gift ideas' }); // only what Mom shared
```

<details>
<summary><b>Examples</b>: five small programs, one with no API key</summary>

| Example                                           | What it shows                                                     |
| ------------------------------------------------- | ----------------------------------------------------------------- |
| [`try-it`](examples/try-it)                       | The whole thing with no API key: a server and a local model       |
| [`filter-only`](examples/filter-only)             | The privacy filter alone, on a model on your own computer         |
| [`quickstart`](examples/quickstart)               | Add two people, save facts, ask                                   |
| [`quickstart-python`](examples/quickstart-python) | The same, from Python                                             |
| [`gift-helper`](examples/gift-helper)             | A Claude assistant that suggests a gift from what a person shared |

</details>

<details>
<summary><b>Packages</b>: the filter and the clients on npm and PyPI; the server as a Docker image</summary>

| Package                                 | Description                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------- |
| [`@clonaar/filter`](packages/filter)    | Places each fact as shared, private or never stored; any model, or Ollama with no key |
| [`@clonaar/client`](packages/client)    | Typed client for apps and agents                                                      |
| [`clonaar-memory`](python) (Python)     | The same client for Python, sync and async, plus the filter                           |
| [`server`](packages/server)             | HTTP API and MCP connector, as `ghcr.io/sowmithreddy-th/clonaar-memory`               |
| [`core`](packages/core)                 | Memory model, permission rules and the service (in this repository)                   |
| [`store-sqlite`](packages/store-sqlite) | Keeps everything in one SQLite file (in this repository)                              |

</details>

## Research

**Paper:** [Clonaar Memory: Sharing Assistant Memory Between People, and What Per-Fact Privacy Placement Can and Cannot Do](docs/clonaar-memory-paper.pdf)
(PDF, 11 pages; [source](docs/report); on Preprints.org as [doi:10.20944/preprints202612.2043.v1](https://doi.org/10.20944/preprints202612.2043.v1)). The [study](benchmarks/paper) measures the filter on published
conversations (LoCoMo, LongMemEval, PrivacyLens) against eight other ways of deciding, the
[placement benchmark](benchmarks/placement) tests its rules on invented people (in three runs of 127
statements, none of the 210 judgements of a private or never-store statement shared it), and the
[leak benchmark](benchmarks/leak) tries tricky wording and planted instructions.

**Dataset:** the study's Memory Sharing Benchmark, [on Hugging Face](https://huggingface.co/datasets/Sowmith-tsr/memory-sharing-benchmark) and [in this repository](dataset): 2,622 memory facts labelled shareable or
private by two AI judges under three privacy attitudes, a 300-fact subset answered by three people,
10 systems on a leaderboard, and `node run.mjs --url <your system>` to run and score your own.

## Community

- **Star the repository** if Clonaar Memory is useful to you: it helps other people find it.
- **Get each new version:** choose **Watch → Custom → Releases** at the top of this page.
- **Ask, suggest or show what you built** in [Issues](https://github.com/sowmithreddy-th/clonaar-memory/issues).
- **What comes next** is in the [roadmap](docs/roadmap.md).

## Development

Every part of Clonaar Memory is here, and any assistant can join it through the Model Context
Protocol. If you want AI that brings people closer while what's private stays private, build it
with us.

Requires Node.js 22 or later and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm build
pnpm test
pnpm lint
```

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

Building with an AI coding assistant? Give it the docs as plain text:
[llms.txt](https://sowmithreddy-th.github.io/clonaar-memory/llms.txt) lists every page, and
[llms-full.txt](https://sowmithreddy-th.github.io/clonaar-memory/llms-full.txt) holds them all.

## License

All of Clonaar Memory is licensed under the [Apache License 2.0](LICENSE): the server, the filter, the
clients, the benchmarks and the examples, so any of it can be used in any application, open or
closed. The name "Clonaar Memory" and its logo are not covered by the license; see
[TRADEMARK.md](TRADEMARK.md).
