---
'@clonaar/filter': minor
---

Three new ways to run the filter. `@clonaar/filter/ollama` uses a model on your own computer, with no API key and no other package. `@clonaar/filter/ai-sdk` takes any Vercel AI SDK model, and `@clonaar/filter/langchain` any LangChain chat model. The filter now also runs in a browser: its cache keys are made with Web Crypto, and they are the same keys as before.
