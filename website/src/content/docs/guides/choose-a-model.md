---

title: Choose a model
description: Which language model the filter should use, how to run it locally, and how to measure it.
---

The filter places each fact using a language model you choose. The model decides how well facts are
placed; it never decides who may read them, which the server enforces in code.

## On the setup page

The setup page, and **Change the model** under **Server** on the administration page, offer three
choices: OpenAI, Anthropic, or a model on your own computer. Each says where the facts go: with
OpenAI or Anthropic each fact saved is sent to them to be sorted; with your own, nothing leaves your
server. Atrium sends the model one tiny request before saving the choice, and says in plain words
what is wrong if it does not answer: the key, the model's name, the credit, or the address.

For a model on your own computer, the model's name can be left empty. Atrium asks the model server
which models it has: if it has one, Atrium uses it; if it has several, it shows them as a list to
choose from, with `qwen3:4b-instruct-2507-q4_K_M` picked when it is there. If the model answers the check
slowly, as one without a graphics card does, Atrium says so and how to give it longer.

The same settings can be set in the server's environment instead, and then the pages show them
without letting them be changed.

## Settings

| Variable                | Meaning                                             |
| ----------------------- | --------------------------------------------------- |
| `ATRIUM_MODEL_PROVIDER` | `openai` or `anthropic`                             |
| `ATRIUM_MODEL`          | The model's name                                    |
| `ATRIUM_MODEL_BASE_URL` | An OpenAI-compatible server, such as a local Ollama |
| `OPENAI_API_KEY`        | The key, for `openai`; not needed with a base URL   |
| `ANTHROPIC_API_KEY`     | The key, for `anthropic`                            |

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

## A local model

To keep every statement on your own hardware, point the OpenAI provider at an OpenAI-compatible server
such as [Ollama](https://ollama.com):

```sh
ATRIUM_MODEL_PROVIDER=openai
ATRIUM_MODEL=qwen3:4b-instruct-2507-q4_K_M
ATRIUM_MODEL_BASE_URL=http://localhost:11434/v1
```

Nothing then leaves your server. Four small models were measured once on all 97 statements of the
placement benchmark, through Ollama on a laptop processor with no graphics card:

| Model                           | Private facts shared | Shareable facts withheld                  | Time per statement |
| ------------------------------- | -------------------- | ----------------------------------------- | ------------------ |
| `qwen3:4b-instruct-2507-q4_K_M` | 0                    | 20                                        | about 13 seconds   |
| `gemma4:e4b`                    | 0                    | 25, and 14 kept that should not be stored | about 19 seconds   |
| `llama3` (8B)                   | 2                    | 25                                        | about 12 seconds   |
| `gemma3:4b`                     | 5                    | 26                                        | about 8 seconds    |

`qwen3:4b-instruct-2507-q4_K_M` shared nothing it should not have, but withheld about one ordinary
fact in five, such as "Is vegetarian", and did not store five more. The leak benchmark has not been
run on local models yet.

Speed matters as much as accuracy. Atrium gives the model 60 seconds for what is saved at once, and
whatever it has not decided by then is kept private. On a laptop processor a small model takes 10 to
20 seconds a fact, and the first request also loads the model from disk, so a handful of facts
already runs past a minute and every one of them comes out private. Give it longer:

```sh
ATRIUM_MODEL_TIMEOUT=900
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
that batch is kept private. Atrium never shares a fact it could not check.
