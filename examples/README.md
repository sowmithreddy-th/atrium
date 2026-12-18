# Examples

Small programs that use Clonaar Memory. Start with [`try-it`](try-it): it brings its own server and
model. The others run against a server you start yourself.

| Example                                  | What it shows                                                     | Needs                    |
| ---------------------------------------- | ----------------------------------------------------------------- | ------------------------ |
| [`try-it`](try-it)                       | The whole thing with no API key: a server and a local model       | Docker, Node.js 18       |
| [`filter-only`](filter-only)             | The privacy filter alone, on a model on your own computer         | Node.js 22, Ollama       |
| [`quickstart`](quickstart)               | Add two people, save facts, ask                                   | Node.js 22               |
| [`quickstart-python`](quickstart-python) | The same, from Python                                             | Python 3.11, uv          |
| [`gift-helper`](gift-helper)             | A Claude assistant that suggests a gift from what a person shared | Node.js 22, a Claude key |

To connect ChatGPT, Claude or another assistant directly instead, see the [MCP connector](../docs/mcp.md).

## Starting a server

One command, with Docker. Make up an admin token, at least 32 characters, and keep it for the
examples:

```sh
export CLONAAR_ADMIN_TOKEN=$(openssl rand -hex 32)
docker run --rm -p 127.0.0.1:8080:8080 \
  -e CLONAAR_SERVER_NAME=oak-street.example -e CLONAAR_ADMIN_TOKEN \
  -e CLONAAR_MODEL_PROVIDER=openai -e CLONAAR_MODEL=gpt-5.4-mini -e OPENAI_API_KEY \
  ghcr.io/sowmithreddy-th/clonaar-memory
```

With Anthropic, use `-e CLONAAR_MODEL_PROVIDER=anthropic -e CLONAAR_MODEL=claude-haiku-5-5 -e ANTHROPIC_API_KEY`.
With another provider that has an OpenAI-compatible API, such as Google Gemini, Groq or OpenRouter,
keep `CLONAAR_MODEL_PROVIDER=openai` and give its address, model and key:
`-e CLONAAR_MODEL=<model name> -e CLONAAR_MODEL_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/ -e CLONAAR_MODEL_API_KEY`.

No key at all? With [Ollama](https://ollama.com) running on your computer, use
`-e CLONAAR_MODEL=qwen3:4b-instruct-2507-q4_K_M -e CLONAAR_MODEL_BASE_URL=http://host.docker.internal:11434/v1`
in place of the key (on Linux, also `--add-host=host.docker.internal:host-gateway`). A small model on a
laptop takes seconds to minutes a fact, so the examples allow ten minutes a request.

Then, in another terminal with the same `CLONAAR_ADMIN_TOKEN`, set
`CLONAAR_BASE_URL=http://127.0.0.1:8080` and run an example. The server keeps nothing after it stops.

To run the server from this repository instead, for example with your own changes:

```sh
pnpm install
pnpm build
export CLONAAR_ADMIN_TOKEN=$(openssl rand -hex 32)
CLONAAR_SERVER_NAME=oak-street.example CLONAAR_MODEL_PROVIDER=openai CLONAAR_MODEL=gpt-5.4-mini \
  node packages/server/dist/main.js
```

The filter calls the model you configured to place each fact. If it cannot reach the model, it keeps
every fact private, so the examples still run, but nothing is shared.

## Using an example in your own project

Inside this repository the examples use the packages next to them (`workspace:*` in
`package.json`). In a project of your own, install them from npm instead, for example
`npm install @clonaar/client`, and copy the `src` folder.

Every example is licensed under the [Apache License 2.0](quickstart/LICENSE), so you can copy it
into your own project.
