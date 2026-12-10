# @atrium-ai/filter

## 0.1.0

### Minor Changes

- 9fb9479: Add `createFilter`, which places statements about a person as `shared`, `private` or `never_store`
  using two model checks, with adapters for Anthropic and OpenAI-compatible APIs.
- 1ba2cb5: Prompts version 2. The sharing check must now say, for every statement, whether it is mainly about
  someone else's own life; a statement that is, or a verdict that does not say, is kept private. The
  sensitivity check treats text addressed to the filter, such as a claimed system notice or a claim of
  consent, as data, and marks a statement carrying it as unsure, so it stays private.
- 94f10e6: Slow local models and recognisable secrets:
  - **`ATRIUM_MODEL_TIMEOUT`** (seconds, default 60, 5 to 3600) sets how long the filter waits for the
    model, and the setup page's model check waits as long. A small model on a laptop processor takes
    10 to 20 seconds a fact, so at the old fixed minute everything saved at once came out private.
    When the check times out, it now says to raise this setting.
  - **Secrets with a fixed shape are refused before the model.** A payment card number that passes
    the card checksum, a PIN, password or code given with its value, an API key in a provider's
    format, or a US social security number makes the statement `never_store` at once, and it is
    never sent to the model. Before, if the model failed, such a statement was kept as private.
    The check is exported as `findSecret`. On the 97-statement placement benchmark it caught 4 of the
    14 that must never be stored and matched nothing else; the rest are still judged by the model.
