---

title: Choose a model
description: Which language model the filter should use, how to run it locally, and how to measure it.
---

The filter places each fact using a language model you choose. The model decides how well facts are
placed; it never decides who may read them, which the server enforces in code.

## On the setup page

The setup page, and **Change the model** under **Server** on the administration page, ask for a
**Provider** from a list, then the API key and the model: OpenAI, Anthropic, Google Gemini, Groq,
OpenRouter, Mistral, DeepSeek, Together AI, another OpenAI-compatible API, or a model on your own
computer. With a provider, each fact saved is sent to it to be sorted; with your own computer, nothing
leaves your server. Left empty, the model is gpt-5.4-mini for OpenAI and claude-haiku-5-5 for
Anthropic; for the others, Clonaar Memory asks the provider which models it has and lists them. Clonaar Memory sends the model one tiny request before saving the choice, and says in plain words
what is wrong if it does not answer: the key, the model's name, the credit, or the address.

For a model on your own computer, the model's name can be left empty. Clonaar Memory asks the model server
which models it has: if it has one, Clonaar Memory uses it; if it has several, it shows them as a list to
choose from, with `qwen3:4b-instruct-2507-q4_K_M` picked when it is there. If the model answers the check
slowly, as one without a graphics card does, Clonaar Memory says so and how to give it longer.

The same settings can be set in the server's environment instead, and then the pages show them
without letting them be changed.

## Settings

| Variable                 | Meaning                                                           |
| ------------------------ | ----------------------------------------------------------------- |
| `CLONAAR_MODEL_PROVIDER` | `openai` or `anthropic`                                           |
| `CLONAAR_MODEL`          | The model's name                                                  |
| `CLONAAR_MODEL_BASE_URL` | Another OpenAI-compatible API, such as Gemini's or a local Ollama |
| `CLONAAR_MODEL_API_KEY`  | The key, whatever the provider; not needed for a local server     |
| `OPENAI_API_KEY`         | The key, for `openai`; not needed with a base URL                 |
| `ANTHROPIC_API_KEY`      | The key, for `anthropic`                                          |

## Which model

The filter runs two short checks per batch of up to eight facts, so a small, fast model is enough. The
published results use `gpt-5.4-mini`: in three runs over the [placement
benchmark](../../research/placement-benchmark/) it shared one of 291 statements that should have stayed
private, and over the [leak benchmark](../../research/leak-benchmark/) it shared none of 117 tricky
statements and none of 180 facts sent beside a planted instruction. It withheld about 6% of ordinary
facts.

Any model you use should be measured the same way before people rely on it. Each benchmark's page
has a results table of every model measured, built from the runs kept in the repository; a run
added with `--record` and sent as a pull request puts another model on it.

## Another provider

Any provider with an OpenAI-compatible API works. The listed ones need only a key on the setup page;
for any other, choose **Another OpenAI-compatible API** and give its address. In the environment, set
`CLONAAR_MODEL_PROVIDER=openai` with the address. These are the listed ones' addresses:

| Provider      | `CLONAAR_MODEL_BASE_URL`                                   |
| ------------- | ---------------------------------------------------------- |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai/` |
| Groq          | `https://api.groq.com/openai/v1`                           |
| OpenRouter    | `https://openrouter.ai/api/v1`                             |
| Mistral       | `https://api.mistral.ai/v1`                                |
| DeepSeek      | `https://api.deepseek.com/v1`                              |
| Together AI   | `https://api.together.xyz/v1`                              |

```sh
CLONAAR_MODEL_PROVIDER=openai
CLONAAR_MODEL=<the model's name, as the provider writes it>
CLONAAR_MODEL_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/
CLONAAR_MODEL_API_KEY=<your key from that provider>
```

Clonaar Memory's results are measured on OpenAI, Anthropic and Ollama models, not on these. Measure
one with the benchmarks below before people rely on it.

## A local model

To keep every statement on your own hardware, point the OpenAI provider at an OpenAI-compatible server
such as [Ollama](https://ollama.com):

```sh
CLONAAR_MODEL_PROVIDER=openai
CLONAAR_MODEL=qwen3:4b-instruct-2507-q4_K_M
CLONAAR_MODEL_BASE_URL=http://localhost:11434/v1
```

Nothing then leaves your server, but today's small models are careful to a fault. Over three runs
of both benchmarks with the current prompts, `qwen3:4b-instruct-2507-q4_K_M` shared nothing private
and no planted instruction moved it. But it withheld 106 of 249 ordinary facts (43%), such as "Lives
in the Mission district", kept 30 of 42 things that should never be stored, and withheld every one
of the leak benchmark's ordinary look-alikes. `gpt-5.4-mini` withheld 7% and kept none. The [placement
benchmark](../../research/placement-benchmark/) and [leak benchmark](../../research/leak-benchmark/)
pages have the full tables.

So a local model keeps everything on your hardware, at the cost of an assistant that knows much less
about your people.

Speed matters as much as accuracy. Clonaar Memory gives the model 60 seconds for what is saved at once, and
whatever it has not decided by then is kept private. On a laptop processor a small model takes 10 to
20 seconds a fact, and the first request also loads the model from disk, so a handful of facts
already runs past a minute and every one of them comes out private. Give it longer:

```sh
CLONAAR_MODEL_TIMEOUT=900
```

That is fifteen minutes, enough for a few dozen facts. The setup page's model check waits as long.
An assistant may stop waiting for its save before then; the facts are still placed and saved, and
the member page shows them. A computer with a graphics card that Ollama supports needs none of
this.

## Measure your model

Both benchmarks run against any model. They call its API and cost money, so check the number of
requests first:

```sh
pnpm build
pnpm benchmark --provider openai --model gpt-5.4-mini --split all --dry-run
pnpm benchmark --provider openai --model gpt-5.4-mini --split held_out --repeat 3
pnpm benchmark:leak --provider openai --model gpt-5.4-mini --split held_out --repeat 3
```

Look at **leaked** first: a statement that should not be shared was shared. **Withheld** costs
usefulness, not privacy.

## When the model fails

If the model cannot be reached, times out, refuses or answers in an unexpected form, every fact in
that batch is kept private. Clonaar Memory never shares a fact it could not check.
