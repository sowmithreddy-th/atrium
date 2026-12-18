# Gift helper

[`src/index.ts`](src/index.ts) is a Claude assistant that knows your people, but only what they
chose to share. It gives Claude two tools backed by Clonaar Memory:

- `list_people`: who the user may read, so "Mom" can be matched to `mom@oak-street.example`.
- `ask_about_person`: what that person shared that bears on the question (its own tool, made over the HTTP API; the connector's is `ask_about_people`).

Ask it for a gift idea and it looks the person up before answering, says which shared fact each
suggestion comes from, and never sees what the person kept private.

```sh
# Run the quick start first, so Mom has shared something.
# Then, from the repository root, as Ravi:
export CLONAAR_BASE_URL=http://127.0.0.1:8080
export CLONAAR_TOKEN=cmk_...        # Ravi's key
export ANTHROPIC_API_KEY=...
node examples/gift-helper/dist/index.js "What should I get Mom for her birthday?"
```

It uses the tool runner of the [Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript)
with `claude-opus-5-5`. Each run is a paid call to Claude.
