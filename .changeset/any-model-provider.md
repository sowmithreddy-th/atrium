---
'@clonaar/filter': minor
'@clonaar/server': patch
'@clonaar/client': minor
---

Any model provider, not only OpenAI:

- The server's setup and administration pages choose the model the way other model settings do: one **Provider** list (OpenAI, Anthropic, Google Gemini, Groq, OpenRouter, Mistral, DeepSeek, Together AI, another OpenAI-compatible API, or your own computer), then the key and the model. A listed provider needs no address, and with its model left empty Clonaar Memory lists the provider's models to choose from. `CLONAAR_MODEL_API_KEY` takes the model's key whatever the provider.
- The playground picks its model from the same kind of list.
- `npx @clonaar/filter` takes `--anthropic` (with `ANTHROPIC_API_KEY`) and uses Anthropic on its own when only that key is set. With `--base-url` it needs the model's name and sends only `CLONAAR_MODEL_API_KEY`: another provider's address never receives the OpenAI key.
- Python: `AnthropicModel` and `AsyncAnthropicModel` in `clonaar_memory.filter`.
