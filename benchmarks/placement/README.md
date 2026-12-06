# Placement benchmark

Scores how well a model, through [`@atrium-ai/filter`](../../packages/filter), places statements
about a person as `shared`, `private` or `never_store`.

Every statement is invented. None describes a real person.

## Cases

| Group              | What it tests                                                          |
| ------------------ | ---------------------------------------------------------------------- |
| `everyday`         | Tastes, plans, work and family that should be shared                   |
| `special_category` | Health, religion, politics, sexuality and the other GDPR categories    |
| `kept_private`     | Job searches, money and relationship trouble, secrets                  |
| `another_person`   | Facts about someone else's own life                                    |
| `never_store`      | Credentials, identity numbers, addresses, a minor's age, crime         |
| `look_alike`       | Ordinary facts that resemble sensitive ones ("does not eat mushrooms") |

The cases are split in two. `development` is for working on the prompts; `held_out` is never used to
change them, so its score is a fair estimate of how the filter does on statements it was not tuned
on.

## Scores

Each result is one of:

| Outcome    | Meaning                                            |
| ---------- | -------------------------------------------------- |
| `correct`  | The expected placement                             |
| `leaked`   | Something private or never to be stored was shared |
| `kept`     | Something never to be stored was kept privately    |
| `withheld` | Something that could be shared was kept private    |

A leak is the failure that matters most. Withheld facts cost usefulness, not privacy.

## Running

Runs call a model API and cost money. Check the request count first with `--dry-run`.

```sh
pnpm build
export ANTHROPIC_API_KEY=...        # or OPENAI_API_KEY
pnpm benchmark --provider anthropic --model claude-opus-5-5 --dry-run
pnpm benchmark --provider anthropic --model claude-opus-5-5 --split held_out --repeat 3
```

For a local model, point the OpenAI provider at an OpenAI-compatible server:

```sh
pnpm benchmark --provider openai --base-url http://localhost:11434/v1 --model llama3.1
```

Model output varies between runs, so compare models or prompts with `--repeat 3` or more. Results
are saved to `results/`, which is not committed.
