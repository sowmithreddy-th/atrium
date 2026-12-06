---

title: Run a server
description: Run Atrium for a family or a team, with HTTPS, backups and updates.
---

An Atrium server is one process and one SQLite file. This guide covers running it for real: where the
data lives, how members reach it securely, and how to keep it backed up.

## Requirements

- A machine that stays on: a small cloud server, a home server or a NAS that runs containers.
- Docker, or Node.js 22.
- A domain name, if members or their assistants will connect from outside your network.
- A model for the filter. See [choose a model](../choose-a-model/).

## Start it

Clone the repository, write a `.env` file with your [settings](../../reference/configuration/), and
start it with Docker Compose:

```sh
git clone https://github.com/sowmithreddy-th/atrium.git
cd atrium
docker compose up --detach
```

The container runs as an unprivileged user, keeps its database in the `atrium-data` volume, restarts
on failure and reports its health at `/healthz`. A published image will replace the local build at the
first release.

Compose publishes the server on `127.0.0.1:8080` only. Nothing outside the machine can reach it until
you put a proxy in front of it.

## Serve it over HTTPS

Members' keys travel with every request, so anything beyond your own machine must use HTTPS. Any
reverse proxy works. With [Caddy](https://caddyserver.com), which obtains certificates by itself:

```text title="Caddyfile"
atrium.example.com {
  reverse_proxy 127.0.0.1:8080
}
```

Then set `ATRIUM_PUBLIC_URL=https://atrium.example.com` and restart Atrium. This also turns on sign-in
for hosted assistants such as ChatGPT and Claude; see [connect an assistant](../connect-an-assistant/).

## Add members

Members are added by the administrator, using the admin token:

```sh
curl -X POST https://atrium.example.com/v1/admin/members \
  -H "authorization: Bearer $ATRIUM_ADMIN_TOKEN" -H 'content-type: application/json' \
  -d '{"handle":"mom","displayName":"Mom"}'
curl -X POST https://atrium.example.com/v1/admin/members/mom/tokens \
  -H "authorization: Bearer $ATRIUM_ADMIN_TOKEN"
```

Give each member their key privately. It is shown once; the server keeps only its hash. If a key is
lost or leaked, revoke it, which also signs the member out of the web page and disconnects their
assistants, and issue a new one:

```sh
curl -X DELETE https://atrium.example.com/v1/admin/members/mom/tokens \
  -H "authorization: Bearer $ATRIUM_ADMIN_TOKEN"
```

The administrator manages members and keys. There is no route by which the administrator reads anyone's
memories.

## Back it up

Everything is in one SQLite file, `/data/atrium.db` in the container. When Atrium stops, it closes the
database cleanly, so the file is complete on its own. Stop it for a moment, copy the file and start it
again:

```sh
docker compose stop
docker compose cp atrium:/data/atrium.db ./atrium-backup.db
docker compose start
```

Keep backups encrypted and somewhere other than the server. They contain every member's private
memories.

## Update it

```sh
git pull
docker compose up --detach --build
```

The database is upgraded automatically when the new version starts. Take a backup first.

## What leaves your server

Only the statements members save, sent to the model provider you configured so the filter can place
them. Nothing else, and there is no telemetry. With a local model, nothing leaves at all.
