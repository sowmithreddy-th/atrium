---

title: Configuration
description: Every setting of the Atrium server.
---

Atrium is configured with environment variables, or with a `.env` file when run with Docker Compose.
It refuses to start, and says which setting is wrong, if a required one is missing or invalid.

## Server

| Variable             | Default     | Meaning                                                               |
| -------------------- | ----------- | --------------------------------------------------------------------- |
| `ATRIUM_SERVER_NAME` | (required)  | The host name in member addresses, such as `family.example`           |
| `ATRIUM_ADMIN_TOKEN` | (required)  | At least 32 characters; used to add members and issue their keys      |
| `ATRIUM_PUBLIC_URL`  |             | The HTTPS address members use; turns on sign-in for hosted assistants |
| `ATRIUM_DATABASE`    | `atrium.db` | Path of the SQLite file (`/data/atrium.db` in the container)          |
| `ATRIUM_HOST`        | `127.0.0.1` | Address to listen on (`0.0.0.0` in the container)                     |
| `ATRIUM_PORT`        | `8080`      | Port to listen on                                                     |

## Filter model

| Variable                | Default    | Meaning                                                                       |
| ----------------------- | ---------- | ----------------------------------------------------------------------------- |
| `ATRIUM_MODEL_PROVIDER` | (required) | `anthropic` or `openai`                                                       |
| `ATRIUM_MODEL`          | (required) | The model the filter uses                                                     |
| `ATRIUM_MODEL_BASE_URL` |            | An OpenAI-compatible server, for example a local Ollama                       |
| `ANTHROPIC_API_KEY`     |            | Required when the provider is `anthropic`                                     |
| `OPENAI_API_KEY`        |            | Required when the provider is `openai`, unless `ATRIUM_MODEL_BASE_URL` is set |

See [choose a model](../../guides/choose-a-model/).

## Assistant sign-in

These decide which hosted assistants may sign in to the MCP connector. Each is a comma-separated list
of `host=Name` pairs.

| Variable                        | Default                                                  |
| ------------------------------- | -------------------------------------------------------- |
| `ATRIUM_OAUTH_CLIENT_HOSTS`     | `chatgpt.com=ChatGPT,claude.ai=Claude,claude.com=Claude` |
| `ATRIUM_OAUTH_REDIRECT_DOMAINS` | The domains of ChatGPT, Claude, Gemini and Perplexity    |

See the [MCP connector reference](../mcp/) for what each list controls.

## Limits

| Limit                        | Value              |
| ---------------------------- | ------------------ |
| Statements per save          | 50                 |
| Characters per statement     | 1,000              |
| Request body                 | 256 KB             |
| Memories returned per answer | 25 (10 by default) |
| Web session, idle            | 7 days             |
| Web session, at most         | 30 days            |
| Connector access token       | 1 hour             |
| Unused assistant connection  | 90 days            |
