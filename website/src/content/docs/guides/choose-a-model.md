---

title: Choose a model
description: Which language model the filter should use, how to run it locally, and how to measure it.
---

The filter places each fact using a language model you choose. The model decides how well facts are
placed; it never decides who may read them, which the server enforces in code.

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

Any model you use should be measured the same way before people rely on it.

## A local model

To keep every statement on your own hardware, point the OpenAI provider at an OpenAI-compatible server
such as [Ollama](https://ollama.com):

```sh
ATRIUM_MODEL_PROVIDER=openai
ATRIUM_MODEL=llama3.1
ATRIUM_MODEL_BASE_URL=http://localhost:11434/v1
```

Nothing then leaves your server. Local models have not yet been measured on the benchmarks; run them
first.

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
