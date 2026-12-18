# @clonaar/server

The Clonaar Memory server: an HTTP API where each member's memories are placed as shared or private, and
members of the same server can ask about each other.

> Part of [Clonaar Memory](../../README.md). Under development.

It also serves an [MCP connector](../../docs/mcp.md) at `/mcp`, so AI assistants can save and ask
directly, a web page for members at `/account`, and one for administrators at `/admin`.

## Running it

From the repository root, with the published image:

```sh
docker compose up --detach
docker compose logs clonaar-memory
```

To build the image from this repository instead, for example to try a change:

```sh
docker compose -f compose.yaml -f compose.build.yaml up --detach --build
```

or, with Node.js 22:

```sh
pnpm install
pnpm build
node packages/server/dist/main.js
```

Nothing needs configuring first. The log shows a link to the setup page, with a one-time setup code:

```text
Clonaar Memory is not set up yet. To set it up, open http://localhost:8080/setup?code=K7QM-3XPA-9HTN
```

The page asks for the server's name, the model that sorts facts (checked before it is saved) and the
first administrator's account. From then on the administrator invites people at `/admin`: each gets
a link, checks the name and username the administrator suggested, chooses their own password, and
lands on their page at `/account`.

The image runs as an unprivileged user, keeps the database in the `/data` volume and reports its
health at `/healthz`. Compose publishes the port on `127.0.0.1` only; put a TLS proxy such as Caddy
in front of it, and set its address on the administration page, before members connect from
elsewhere. The image is `ghcr.io/sowmithreddy-th/clonaar-memory`, tagged `latest`, `0.1` and each
version such as `0.1.0`.

## Settings

Any setting can be fixed with an environment variable instead, or in a `.env` file beside
`compose.yaml`. A fixed setting wins, and the pages show it but cannot change it.

| Variable                 | Default             | Meaning                                                          |
| ------------------------ | ------------------- | ---------------------------------------------------------------- |
| `CLONAAR_SERVER_NAME`    |                     | The host name in member addresses, such as `family.example`      |
| `CLONAAR_PUBLIC_URL`     |                     | The HTTPS address members use; turns on assistant sign-in        |
| `CLONAAR_MODEL_PROVIDER` |                     | `anthropic` or `openai`                                          |
| `CLONAAR_MODEL`          |                     | The model the filter uses; required with the provider            |
| `CLONAAR_MODEL_BASE_URL` |                     | Another OpenAI-compatible API: Gemini, Groq, OpenRouter, Ollama… |
| `CLONAAR_ADMIN_TOKEN`    |                     | At least 32 characters; lets scripts use the admin API           |
| `CLONAAR_DATABASE`       | `clonaar-memory.db` | Path of the SQLite file                                          |
| `CLONAAR_HOST`           | `127.0.0.1`         | Address to listen on                                             |
| `CLONAAR_PORT`           | `8080`              | Port to listen on                                                |
| `CLONAAR_HOST_PORT`      | `8080`              | With Docker Compose, the port on your computer                   |
| `CLONAAR_VERSION`        | `latest`            | With Docker Compose, the version to run, such as `0.1`           |

The model's key goes in `CLONAAR_MODEL_API_KEY`, whatever the provider (`ANTHROPIC_API_KEY` or
`OPENAI_API_KEY` work too); a local OpenAI-compatible server may need none. Another provider with an
OpenAI-compatible API, such as Google Gemini, Groq or OpenRouter, is `openai` with its address in
`CLONAAR_MODEL_BASE_URL`. The lists of assistants that may sign in are in [docs/mcp.md](../../docs/mcp.md).

## From a script

Administrators can use their own access key, made on their page, on the admin API; so can the admin
token, if one is set:

```sh
# Add a member and give them an access key (shown once).
curl -X POST localhost:8080/v1/admin/members \
  -H "authorization: Bearer $ADMIN_KEY" -H 'content-type: application/json' \
  -d '{"handle":"mom","displayName":"Mom"}'
curl -X POST localhost:8080/v1/admin/members/mom/tokens \
  -H "authorization: Bearer $ADMIN_KEY"

# As that member, save what you know about yourself.
curl -X POST localhost:8080/v1/memories \
  -H "authorization: Bearer $MOM_KEY" -H 'content-type: application/json' \
  -d '{"statements":["Is getting back into gardening"]}'
```

The full reference is in [docs/api.md](../../docs/api.md).

If the only administrator forgets their password, make a reset link on the server's machine:

```sh
docker compose exec clonaar-memory node dist/main.js reset-password priya   # with Docker
node packages/server/dist/main.js reset-password priya              # with Node.js
```

## The pages

Members sign in at `/account` with their username and password, or an access key. There they add
and remove memories, move them between shared and private, choose who can read what they share,
block someone, see how many questions their shared memories answered, connect and disconnect assistants and change their
password. Administrators also open `/admin`, to invite people, send password reset links, remove
people and change the server's address and model. Nothing there reads anyone's memories.

The pages' only script turns a password into a key in the browser (PBKDF2-SHA256, 600,000 rounds),
so the server never receives the password and keeps only a hash of the key. The browser keeps only a
sign-in cookie, which ends after a week without use, after 30 days, on sign-out, or when the password
changes. Five wrong passwords pause signing in for that username.

## What the server sends elsewhere

Only the statements members save, to the model provider you chose, so the filter can place them,
and one tiny request to check a model when it is set. Once a day, on a day it is used, the server
also downloads a small public file from GitHub to see whether a newer version is out. It sends
nothing about anyone; GitHub's count of those downloads is how many Clonaar Memory servers are in use. Turn it off
on the administration page or with `CLONAAR_UPDATE_CHECK=off`.

## License

[Apache License 2.0](../../LICENSE).
