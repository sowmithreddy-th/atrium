---
'@clonaar/filter': minor
---

A command line tool: `npx @clonaar/filter "Loves jazz" "Bank PIN is 4821"` places each fact with its reason. It uses OpenAI when `OPENAI_API_KEY` is set, else a model on your computer through Ollama, else only the pattern check. `--json` writes one line a fact for scripts. The pattern check no longer refuses an Indian postcode given as "PIN code 560034"; a bank PIN is still refused.
