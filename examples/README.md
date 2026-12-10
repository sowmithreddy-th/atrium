# Examples

Small programs that use Atrium. Each runs against a server you start yourself.

| Example                                  | What it shows                                                     | Needs                    |
| ---------------------------------------- | ----------------------------------------------------------------- | ------------------------ |
| [`quickstart`](quickstart)               | Add two people, save facts, approve, ask                          | Node.js 22               |
| [`quickstart-python`](quickstart-python) | The same, from Python                                             | Python 3.11, uv          |
| [`gift-helper`](gift-helper)             | A Claude assistant that suggests a gift from what a person shared | Node.js 22, a Claude key |

To connect ChatGPT, Claude or another assistant directly instead, see the [MCP connector](../docs/mcp.md).

## Starting a server

From the repository root:

```sh
pnpm install
pnpm build

export ATRIUM_SERVER_NAME=family.example
export ATRIUM_ADMIN_TOKEN=$(openssl rand -hex 32)
export ATRIUM_MODEL_PROVIDER=openai
export ATRIUM_MODEL=gpt-5.4-mini
export OPENAI_API_KEY=...
node packages/server/dist/main.js
```

Then, in another terminal with the same `ATRIUM_ADMIN_TOKEN`, set
`ATRIUM_BASE_URL=http://127.0.0.1:8080` and run an example.

The filter calls the model you configured to place each fact. If it cannot reach the model, it keeps
every fact private, so the examples still run, but nothing is shared.

Every example is licensed under the [Apache License 2.0](quickstart/LICENSE), so you can copy it
into your own project.
