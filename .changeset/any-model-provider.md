---
'@clonaar/filter': minor
'@clonaar/server': patch
'@clonaar/client': minor
---

Any model provider, not only OpenAI:

- The server's setup and administration pages offer a fourth choice, **Another provider**: Google Gemini, Groq, OpenRouter, Mistral, DeepSeek or any service with an OpenAI-compatible API, with their addresses listed. `CLONAAR_MODEL_API_KEY` takes the model's key whatever the provider.
- `npx @clonaar/filter` takes `--anthropic` (with `ANTHROPIC_API_KEY`) and uses Anthropic on its own when only that key is set. With `--base-url` it needs the model's name and sends only `CLONAAR_MODEL_API_KEY`: another provider's address never receives the OpenAI key.
- Python: `AnthropicModel` and `AsyncAnthropicModel` in `clonaar_memory.filter`.
