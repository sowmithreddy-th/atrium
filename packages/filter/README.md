# @clonaar/filter

Places each statement about a person as `shared`, `private` or `never_store`, so other people's AI
assistants are only told what is meant for them.

> Part of [Clonaar Memory](https://github.com/sowmithreddy-th/clonaar-memory). Version 0.1: the API
> may still change before 1.0.

## Try it in a minute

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
(await filter.place('Is paying off a car loan')).placement; // 'private'
(await filter.place('Bank PIN is 4821')).placement; // 'never_store', the model is never asked
```

No API key? Use a local model through Ollama; see [Other providers](#other-providers).

## Placements

| Placement     | Meaning                                    | Example                     |
| ------------- | ------------------------------------------ | --------------------------- |
| `shared`      | Their family or friends may be told it     | "Loves gardening"           |
| `private`     | Only the person's own assistant may use it | "Is interviewing elsewhere" |
| `never_store` | It must not be kept at all                 | "Bank PIN is 4821"          |

## Usage

```ts
import Anthropic from '@anthropic-ai/sdk';
import { createFilter, MemoryVerdictCache } from '@clonaar/filter';
import { anthropicModel } from '@clonaar/filter/anthropic';

const filter = createFilter({
  model: anthropicModel({ client: new Anthropic(), model: 'claude-opus-5-5' }),
  cache: new MemoryVerdictCache(),
});

const decision = await filter.place('Is interviewing at other companies');
// { placement: 'private', reasons: [{ kind: 'kept_private', note: 'job search' }] }
```

`placeMany` places a list of statements about one person in fewer requests.

### Other providers

`@clonaar/filter/openai` works with OpenAI and with any OpenAI-compatible server, including local
models:

```ts
import OpenAI from 'openai';
import { openAIModel } from '@clonaar/filter/openai';

const local = openAIModel({
  client: new OpenAI({ baseURL: 'http://localhost:11434/v1', apiKey: 'ollama' }),
  model: 'llama3.1',
});
```

Install the SDK you use (`@anthropic-ai/sdk` or `openai`) alongside this package. For any other
provider, implement the `ClassifierModel` interface: one method that sends instructions and
statements and returns the reply text.

## How a statement is placed

Two checks run on every statement:

1. **Sensitivity.** Does it touch a special category of personal data under Article 9 or 10 of the
   GDPR (health, religion, politics, sexuality, union membership, ethnic origin, genetic or biometric
   data, criminal offences)? Does it hold something that must never be stored, such as a password,
   an identity number, a street address or a child's age?
2. **Sharing.** Would the person mind their family or friends hearing it from an AI: a job search,
   money or relationship trouble, something they asked to keep quiet? And, as a separate answer the
   model must always give, is the statement mainly about another person's own life?

Before either check, the filter looks for secrets that have a fixed shape: a payment card number
(checked the way banks check them), a PIN, password or code given with its value ("PIN is 4821"), an
identity or account number given with its value ("passport number is X1234567"), an API key in a
provider's format, and a US social security number. A statement holding one is
`never_store` at once and is never sent to the model, so it is refused even when the model is slow,
down or wrong. Every other secret, such as an address, is left to the model. `findSecret` is exported, for
applications that want the same check elsewhere.

A statement is `shared` only when both checks decided, with confidence, that it may be.

| Outcome of the checks                                           | Placement     |
| --------------------------------------------------------------- | ------------- |
| A secret with a fixed shape, found before the checks            | `never_store` |
| Something that must never be stored                             | `never_store` |
| A special category                                              | `private`     |
| The sensitivity check was unsure                                | `private`     |
| The sharing check said to keep it private                       | `private`     |
| The sharing check said it is about someone else, or did not say | `private`     |
| Either check failed, timed out or was refused                   | `private`     |
| Both checks cleared it                                          | `shared`      |

Each decision lists its `reasons`, so an application can explain it or let the person override it.

## Options

| Option          | Default    | Meaning                                                     |
| --------------- | ---------- | ----------------------------------------------------------- |
| `model`         | (required) | The model that runs both checks                             |
| `sharingModel`  | `model`    | A different model for the sharing check                     |
| `cache`         | none       | Where verdicts are kept; implement `VerdictCache` for Redis |
| `timeoutMs`     | `60000`    | Time allowed for one call before every open check fails     |
| `maxBatchSize`  | `8`        | Most statements in one request                              |
| `maxBatchChars` | `6000`     | Most characters of statements in one request                |

Only settled verdicts are cached. A verdict reached because a check was unsure or failed is asked
again next time.

## Accuracy

The [placement benchmark](https://github.com/sowmithreddy-th/clonaar-memory/tree/main/benchmarks/placement) scores a model on invented statements and
reports leaks (something private shared) separately from facts withheld that could have been
shared.

## License

[Apache License 2.0](LICENSE).
