---

title: Configuration
description: Every setting of the Clonaar Memory server.
---

Nothing needs configuring: a server started with no settings asks for its name, its model and the
first administrator on its [setup page](../../guides/run-a-server/#start-it), and keeps them in its
database. The administration page can later change the web address and the model.

Any setting can instead be given as an environment variable, or in a `.env` file when run with Docker
Compose. A setting given that way wins, and the pages show it but cannot change it. Clonaar Memory refuses to
start, and says which setting is wrong, if one is invalid.

## Server

| Variable                 | Default                                  | Meaning                                                                                    |
| ------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------ |
| `CLONAAR_SERVER_NAME`    |                                          | The host name in member addresses, such as `oak-street.example`                            |
| `CLONAAR_PUBLIC_URL`     |                                          | The HTTPS address members use; turns on sign-in for hosted assistants                      |
| `CLONAAR_ADMIN_TOKEN`    |                                          | At least 32 characters; lets scripts use the admin API                                     |
| `CLONAAR_DATABASE`       | `clonaar-memory.db`                      | Path of the SQLite file (`/data/clonaar-memory.db` in the container)                       |
| `CLONAAR_KEY_FILE`       | `clonaar-memory.key` beside the database | Where the key that locks the database is kept; made on the first start                     |
| `CLONAAR_ENCRYPTION_KEY` |                                          | The key itself, 32 bytes as base64 (`openssl rand -base64 32`); used instead of a key file |
| `CLONAAR_HOST`           | `127.0.0.1`                              | Address to listen on (`0.0.0.0` in the container)                                          |
| `CLONAAR_PORT`           | `8080`                                   | Port to listen on                                                                          |
| `CLONAAR_HOST_PORT`      | `8080`                                   | With Docker Compose, the port on your computer that reaches Clonaar Memory                 |
| `CLONAAR_VERSION`        | `latest`                                 | With Docker Compose, the version to run: `0.1` for that version and its fixes, or `0.1.0`  |
| `CLONAAR_UPDATE_CHECK`   | `on`                                     | `off` stops the daily check for a newer version, and the page cannot turn it back on       |

### The encryption key

Every memory, the reasons beside it, and every saved setting (the model's API key among them) are
locked in the database with AES-256-GCM. A copy of the file, or of a backup, shows only scrambled
text without the key. On its first start Clonaar Memory makes the key and writes it to `CLONAAR_KEY_FILE`,
readable only by the server's own user; a database from an older version is locked the first time
it starts, and the readable copies are wiped from the file.

Clonaar Memory refuses to start if a locked database's key is missing or wrong, and never makes a new key
for it. Keep a copy of the key somewhere other than the server: the administration page has a
button to download it. If the key is lost, the memories cannot be opened again.

The key protects copies of the file. On its own it does not protect against someone who controls the
running server, because the server holds it so it can answer while nobody is there. Private facts
have a second lock, each member's own, which this key does not open; see
[your privacy](../../start/privacy/).

## Filter model

The model is set whole or not at all: once `CLONAAR_MODEL_PROVIDER` is set, the rest it needs must
be too.

| Variable                 | Meaning                                                                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLONAAR_MODEL_PROVIDER` | `anthropic` or `openai`                                                                                                                                     |
| `CLONAAR_MODEL`          | The model the filter uses; required with the provider                                                                                                       |
| `CLONAAR_MODEL_BASE_URL` | Another OpenAI-compatible API, such as Google Gemini's, Groq's, OpenRouter's or a local Ollama ([addresses](../../guides/choose-a-model/#another-provider)) |
| `CLONAAR_MODEL_API_KEY`  | The model's key, whatever the provider; it wins over the two below                                                                                          |
| `ANTHROPIC_API_KEY`      | Required when the provider is `anthropic`, unless `CLONAAR_MODEL_API_KEY` is set                                                                            |
| `OPENAI_API_KEY`         | Required when the provider is `openai`, unless `CLONAAR_MODEL_API_KEY` or `CLONAAR_MODEL_BASE_URL` is set                                                   |
| `CLONAAR_MODEL_TIMEOUT`  | Seconds the model may take over what is saved at once; default `60`, 5 to 3600                                                                              |

`CLONAAR_MODEL_TIMEOUT` can be set on its own, with a model chosen on the setup page. Past it, every
fact still waiting is kept private, so raise it for a local model on a computer without a graphics
card.

A key entered on the setup or administration page is stored in the database, so backups hold it too.
See [choose a model](../../guides/choose-a-model/).

## Assistant sign-in

These decide which hosted assistants may sign in to the MCP connector. Each is a comma-separated list
of `host=Name` pairs.

| Variable                         | Default                                                     |
| -------------------------------- | ----------------------------------------------------------- |
| `CLONAAR_OAUTH_CLIENT_HOSTS`     | `chatgpt.com=ChatGPT,claude.ai=Claude,claude.com=Claude`    |
| `CLONAAR_OAUTH_REDIRECT_DOMAINS` | The domains of ChatGPT, Claude, Gemini, Muse and Perplexity |

See the [MCP connector reference](../mcp/) for what each list controls.

## Limits

| Limit                          | Value                            |
| ------------------------------ | -------------------------------- |
| Statements per save            | 50                               |
| Characters per statement       | 1,000                            |
| Request body                   | 256 KB                           |
| Memories returned per answer   | 25 (5 by default)                |
| People asked about at once     | 6                                |
| Password                       | 12 to 200 characters             |
| Wrong passwords before a pause | 5, then 30 s, doubling to 15 min |
| Sign-in or invitation link     | 7 days, used once                |
| Web session, idle              | 7 days                           |
| Web session, at most           | 30 days                          |
| Connector access token         | 1 hour                           |
| Unused assistant connection    | 90 days                          |
