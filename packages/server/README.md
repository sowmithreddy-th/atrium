# @atrium-ai/server

The Atrium server: an HTTP API where each member's memories are placed as shared or private, and
approved members can ask about each other.

> Part of [Atrium](../../README.md). Under development.

It also serves an [MCP connector](../../docs/mcp.md) at `/mcp`, so AI assistants can save and ask
directly, and a web page for members at `/account`.

## Running it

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

| Variable                | Default     | Meaning                                                      |
| ----------------------- | ----------- | ------------------------------------------------------------ |
| `ATRIUM_SERVER_NAME`    | (required)  | The host name in member addresses, such as `family.example`  |
| `ATRIUM_ADMIN_TOKEN`    | (required)  | At least 32 characters; used to add members and issue tokens |
| `ATRIUM_MODEL_PROVIDER` | (required)  | `anthropic` or `openai`                                      |
| `ATRIUM_MODEL`          | (required)  | The model the filter uses                                    |
| `ATRIUM_MODEL_BASE_URL` |             | An OpenAI-compatible server, for example a local Ollama      |
| `ATRIUM_PUBLIC_URL`     |             | The HTTPS address members use; turns on assistant sign-in    |
| `ATRIUM_DATABASE`       | `atrium.db` | Path of the SQLite file                                      |
| `ATRIUM_HOST`           | `127.0.0.1` | Address to listen on                                         |
| `ATRIUM_PORT`           | `8080`      | Port to listen on                                            |

The model's key goes in `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`; a local OpenAI-compatible server
may need none. The lists of assistants that may sign in are in [docs/mcp.md](../../docs/mcp.md).

## Running it with Docker

From the repository root, put the settings above in a `.env` file, then:

```sh
docker compose up --detach
```

The image runs as an unprivileged user, keeps the database in the `/data` volume and reports its
health at `/healthz`. Compose publishes the port on `127.0.0.1` only; put a TLS proxy such as Caddy
in front of it before members connect from elsewhere. A published image arrives with the first
release.

## First steps

```sh
# Add a member and give them a token (shown once).
curl -X POST localhost:8080/v1/admin/members \
  -H "authorization: Bearer $ATRIUM_ADMIN_TOKEN" -H 'content-type: application/json' \
  -d '{"handle":"mom","displayName":"Mom"}'
curl -X POST localhost:8080/v1/admin/members/mom/tokens \
  -H "authorization: Bearer $ATRIUM_ADMIN_TOKEN"

# As that member, save what you know about yourself.
curl -X POST localhost:8080/v1/memories \
  -H "authorization: Bearer $MOM_TOKEN" -H 'content-type: application/json' \
  -d '{"statements":["Is getting back into gardening"]}'
```

Members can also open `/account` in a browser and sign in with their token. There they add and
remove memories, move them between shared and private, approve or decline people, block someone,
see who read their shared memories and disconnect assistants. The page runs no scripts; the browser
keeps only a sign-in cookie, which ends after a week without use, after 30 days, on sign-out, or when
the administrator signs the member out everywhere.

The full reference is in [docs/api.md](../../docs/api.md).

## What the server sends elsewhere

Only the statements members save, to the model provider you configured, so the filter can place
them. Nothing else leaves the server, and there is no telemetry.

## License

[GNU Affero General Public License v3.0](../../LICENSE).
