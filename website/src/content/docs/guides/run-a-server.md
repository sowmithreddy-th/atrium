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

```sh
git clone https://github.com/sowmithreddy-th/atrium.git
cd atrium
docker compose up --detach
docker compose logs atrium
```

The log shows a link to the setup page, with a one-time setup code in it. Only someone who can read
the server's log has the code, so nobody else can set up your server before you do. The page asks for
the server's name, the model and your own account, and checks the model works before saving.

The container runs as an unprivileged user, keeps its database in the `atrium-data` volume, restarts
on failure and reports its health at `/healthz`. A published image will replace the local build at
the first release.

Compose publishes the server on `127.0.0.1:8080` only. Nothing outside the machine can reach it until
you put a proxy in front of it.

To set the server up from files instead, as a script or a deployment tool would, put the settings in
a `.env` file beside `compose.yaml`; see [configuration](../../reference/configuration/). The setup
page then asks only for what the file leaves out, and the pages cannot change what it sets.

### On a hosting service

The repository includes a [Render](https://render.com) blueprint, `render.yaml`: one web service
with a 1 GB disk for the database. Create a Blueprint from the repository, then open the service's
logs for the setup code and open `/setup` on its address. Any service that runs a Docker image with a
persistent disk mounted at `/data` works the same way.

## Serve it over HTTPS

Passwords and keys travel with requests, so anything beyond your own machine must use HTTPS. Any
reverse proxy works. With [Caddy](https://caddyserver.com), which obtains certificates by itself:

```text title="Caddyfile"
atrium.example.com {
  reverse_proxy 127.0.0.1:8080
}
```

Then, on the administration page under **Server**, set the web address to
`https://atrium.example.com`. This also turns on sign-in for hosted assistants such as ChatGPT and
Claude, with no restart; see [connect an assistant](../connect-an-assistant/).

## Add people

On the administration page, type a person's name and choose **Create invitation link**. Send them the
link privately. It works once, for seven days; they choose their own password with it, and you never
see it.

When someone forgets their password, choose **Password reset link** beside their name and send them
that. Their old password stops working once they choose a new one, and they are signed out of other
browsers.

If the only administrator forgets their password, make a reset link on the server itself:

```sh
docker compose exec atrium node dist/main.js reset-password priya
```

**Sign out everywhere** ends a person's access keys and connected assistants, for a lost phone or a
leaked key. **Remove** deletes them and everything that was theirs. **Make administrator** lets them
open the administration page too; Atrium always keeps at least one administrator.

Nothing on the administration page, or anywhere else, lets an administrator read someone's memories.

To manage people from a script, use the [admin API](../../reference/http-api/#administrator) with an
administrator's access key.

## Back it up

Everything is in one SQLite file, `/data/atrium.db` in the container, including the settings and the
model's API key. When Atrium stops, it closes the database cleanly, so the file is complete on its
own. Stop it for a moment, copy the file and start it again:

```sh
docker compose stop
docker compose cp atrium:/data/atrium.db ./atrium-backup.db
docker compose start
```

Keep backups encrypted and somewhere other than the server. They contain every member's private
memories and the model's API key.

## Update it

```sh
git pull
docker compose up --detach --build
```

The database is upgraded automatically when the new version starts. Take a backup first.

## What leaves your server

Only the statements members save, sent to the model provider you chose so the filter can place them,
and one tiny check whenever the model is changed. Nothing else, and there is no telemetry. With a
local model, nothing leaves at all.
