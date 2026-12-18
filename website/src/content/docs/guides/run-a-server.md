---

title: Run a server
description: Run Clonaar Memory for your people, with HTTPS, backups and updates.
---

A Clonaar Memory server is one process and one SQLite file. This guide covers running it for real: where the
data lives, how members reach it securely, and how to keep it backed up.

## Choose where it runs

Clonaar Memory has to be running whenever someone's assistant saves or asks something, so it needs a computer
that stays on. ChatGPT, Claude, Gemini, Muse and Perplexity also run on their companies' computers, not
yours: they can reach Clonaar Memory only at a public HTTPS address, such as `https://clonaar.example.com`.

| Where                                                       | Assistants that can connect            | Best for                      | What to know                                                                          |
| ----------------------------------------------------------- | -------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------- |
| [Cloudflare, free](#on-cloudflare-free)                     | All of them                            | Most groups                   | Free, always on, HTTPS included, nothing to install. Updates itself.                  |
| [A hosting service](#on-a-hosting-service)                  | All of them                            | Running the Docker image      | Always on, with HTTPS included. Costs a few dollars a month.                          |
| [A computer at home, with a tunnel](#on-a-computer-at-home) | All of them                            | Keeping the data in your home | Free. The computer must stay on and awake, or assistants cannot reach Clonaar Memory. |
| [Your own computer only](#start-it)                         | None; you use your Clonaar Memory page | Trying it out                 | Nothing outside the computer can reach it.                                            |

Whichever you choose, the computer needs Docker (or Node.js 22), and Clonaar Memory needs a model for the
filter; see [choose a model](../choose-a-model/).
The address must not change once people have connected: their assistants keep it.

## Start it

```sh
mkdir clonaar-memory
cd clonaar-memory
curl -fsSLO https://github.com/sowmithreddy-th/clonaar-memory/releases/latest/download/compose.yaml
docker compose up --detach
docker compose logs clonaar-memory
```

In Windows PowerShell, type `curl.exe` instead of `curl`. The folder holds only `compose.yaml` and,
if you add one, its `.env`; Docker downloads Clonaar Memory itself from
`ghcr.io/sowmithreddy-th/clonaar-memory`.

The log shows a link to the setup page, with a one-time setup code in it. Only someone who can read
the server's log has the code, so nobody else can set up your server before you do. The page asks for
the server's name, the model and your own account, and checks the model works before saving.

The container runs as an unprivileged user, keeps its database in the `clonaar-memory-data` volume, restarts
on failure and reports its health at `/healthz`.

Compose publishes the server on `127.0.0.1:8080` only. Nothing outside the machine can reach it until
you put a proxy in front of it.

To set the server up from files instead, as a script or a deployment tool would, put the settings in
a `.env` file beside `compose.yaml`; see [configuration](../../reference/configuration/). The setup
page then asks only for what the file leaves out, and the pages cannot change what it sets.

### On Cloudflare, free

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/sowmithreddy-th/clonaar-memory-cloudflare)

The button puts Clonaar Memory on your own Cloudflare account, on its free plan. You need a free
[Cloudflare](https://dash.cloudflare.com/sign-up) account and a free [GitHub](https://github.com/signup)
account: Cloudflare copies Clonaar Memory into a repository of yours and deploys it from there. Neither
asks for a payment card.

Use the button, not **Import a repository** in Cloudflare, and do not fork Clonaar Memory on GitHub first.
The main Clonaar Memory repository is the source code; the button uses a small, ready-to-run copy of it, and
also sets up your setup code, the store for the encryption key and the weekly updates.

1. **Press the button** and sign in to Cloudflare, or sign up. A new account first asks you to
   choose a name for your `workers.dev` address.
2. **Connect GitHub.** Under **Git account**, choose **New GitHub connection** (not GitLab). On
   GitHub, pick your account, choose **All repositories**, and press **Install & Authorize**.
   If Cloudflare then shows a list of repositories to import, do not pick one. Press the button
   again; GitHub is connected now, so it opens the right form:

   [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/sowmithreddy-th/clonaar-memory-cloudflare)

3. **Fill in the form.** Keep the name `clonaar-memory` (if your GitHub already has a repository called
   `clonaar-memory`, choose another, such as `clonaar-memory-oak-street`). Leave **KEYS** on **create new**. In
   **CLONAAR_SETUP_CODE**, make up a code of at least 12 characters, such as `blue-river-lamp-42`,
   and write it down. **Switch Preview builds off**: it is on at first, and would put up test copies
   of your server. Leave **Cloudflare Access** off: it would stop ChatGPT and Claude reaching it.
4. **Press Deploy** and wait a minute or two, until it says **Success**.
5. **Open your server.** Its address ends in `.workers.dev`, such as
   `https://clonaar-memory.your-name.workers.dev`. It is in the last lines on the screen, and always in the
   [Cloudflare dashboard](https://dash.cloudflare.com) under **Workers & Pages**, then your project.
   Open it in a new browser tab, so the Cloudflare page stays open behind it.
6. **Set it up.** Type your setup code, give your server a name, choose the model that sorts facts
   and paste its key, and create your own account. The web address is filled in for you. Then
   invite your people from the administration page.

The whole server runs in one [Durable Object](https://developers.cloudflare.com/durable-objects/),
with the memories in its own SQLite database, locked with a key Cloudflare keeps for you apart from
them in Workers KV. A group of people uses a small part of the free plan: each request takes a few
milliseconds of processor time, and passwords are turned into keys in each person's browser, so
signing in costs the server almost nothing.

The repository Cloudflare made for you checks once a week for a newer Clonaar Memory and copies it in;
Cloudflare then deploys it. To update at once, open **Actions** in that repository, choose **Update
Clonaar Memory** and press **Run workflow**. Each person can download everything kept about them from their
own page, in the open `clonaar-memories` format.

To deploy from a checkout instead: `cd packages/cloudflare`, then `pnpm exec wrangler deploy`, and
set the setup code with `pnpm exec wrangler secret put CLONAAR_SETUP_CODE`.

### On a hosting service

The repository includes a [Render](https://render.com) blueprint, `render.yaml`: one web service
running the released Docker image, with a 1 GB disk for the database. It costs Render's Starter
price, a few dollars a month; Render's free plan has no disk, so it would lose everything on restart. Create a Blueprint from the repository, then open the service's
logs for the setup code and open `/setup` on its address. Render gives the service an HTTPS address
such as `https://clonaar-memory-x1y2.onrender.com`; put it in the setup page's web address, or use your own
domain. Any service that runs a Docker image with a persistent disk mounted at `/data` works the same
way.

### On a computer at home

A tunnel gives a computer at home a public HTTPS address without opening anything on your router: the
computer connects out to the tunnel service, and requests come back through that connection. Start
Clonaar Memory as above, then choose one:

- **[Tailscale Funnel](https://tailscale.com/kb/1223/tailscale-funnel)**, if you have no domain.
  Install Tailscale on the computer, sign in, and run:

  ```sh
  tailscale funnel --bg 8080
  ```

  It prints an address such as `https://home-pc.tail1234.ts.net`, which stays the same and keeps
  working after a restart. The first time, Tailscale asks you to allow Funnel for your account.
- **[Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/)**, if your domain is on Cloudflare.
  In the Cloudflare dashboard, create a tunnel, install its connector on the computer as it shows you,
  and publish a hostname such as `clonaar.example.com` pointing to `http://localhost:8080`. Cloudflare's
  quick tunnels are not suitable: their address changes every time they start.

Then put the address in the setup page's web address, or later under **Server** on the administration
page. The tunnel provides HTTPS, so skip the next section.

For the computer to stay reachable, let Docker start when it starts (in Docker Desktop, **Start Docker
Desktop when you sign in**), and turn off sleep. Clonaar Memory starts with Docker, because `compose.yaml`
restarts it unless you stopped it yourself.

## Serve it over HTTPS

Passwords and keys travel with requests, so anything beyond your own machine must use HTTPS. Hosting
services and tunnels provide it; on your own server, any reverse proxy works. With [Caddy](https://caddyserver.com), which obtains certificates by itself:

```text title="Caddyfile"
clonaar.example.com {
  reverse_proxy 127.0.0.1:8080
}
```

Then, on the administration page under **Server**, set the web address to
`https://clonaar.example.com`. This also turns on sign-in for hosted assistants such as ChatGPT and
Claude, with no restart; see [connect an assistant](../connect-an-assistant/).

## Add people

On the administration page, type a person's name and choose **Create invitation link**. Send them the
link privately. It works once, for seven days. When they open it, they can change the name and
username you gave them (everyone on your server sees the name, so use the one everyone knows them by,
not what you call them), and they choose their own password, which you never see.

When someone forgets their password, choose **Password reset link** beside their name and send them
that. Their old password stops working once they choose a new one, and they are signed out of other
browsers. The link does not open their private facts: those are locked with their own key, and the
page the link opens asks for their **recovery key**. Without it their private facts stay locked, and
nobody can open them, you included. See [your privacy](../../start/privacy/).

If the only administrator forgets their password, make a reset link on the server itself:

```sh
docker compose exec clonaar-memory node dist/main.js reset-password priya
```

**Sign out everywhere** ends a person's access keys and connected assistants, for a lost phone or a
leaked key. **Remove** deletes them and everything that was theirs. **Make administrator** lets them
open the administration page too; Clonaar Memory always keeps at least one administrator.

Nothing on the administration page, or anywhere else, lets an administrator read someone's memories.

To manage people from a script, use the [admin API](../../reference/http-api/#administrator) with an
administrator's access key.

## Back it up

Everything is in one SQLite file, `/data/clonaar-memory.db` in the container, including the settings and the
model's API key. When Clonaar Memory stops, it closes the database cleanly, so the file is complete on its
own. Stop it for a moment, copy the file and start it again:

```sh
docker compose stop
docker compose cp clonaar-memory:/data/clonaar-memory.db ./clonaar-memory-backup.db
docker compose start
```

The memories and the model's API key in that file are locked with the server's encryption key,
kept beside it in `/data/clonaar-memory.key`. A backup of the database alone cannot be read, and so it
also cannot be restored without the key. **Keep a copy of the key somewhere other than the server**,
such as a password manager: on the administration page, under **Encryption key**, copy it or download
it as a file (a downloaded file can be put back as it is), or copy the file once:

```sh
docker compose cp clonaar-memory:/data/clonaar-memory.key ./clonaar-memory.key
```

Keep the key apart from the backups; together they open everything. To restore, put both back in
`/data`. If the key is lost, the memories cannot be opened again by anyone.

## Update it

Clonaar Memory does not update itself: nothing reaches into your server unless you ask. To hear when a new
version is out, choose **Watch → Custom → Releases** on the
[GitHub page](https://github.com/sowmithreddy-th/clonaar-memory), and read its release notes before
updating.

Take a backup, then, in the folder with your `compose.yaml`:

```sh
docker compose pull
docker compose up --detach
```

The first command downloads the new version; the second restarts Clonaar Memory on it. Your members, their
memories and the settings stay in the `clonaar-memory-data` volume, and the database is upgraded
automatically when the new version starts. `docker image prune` afterwards removes the old version
from your disk.

If the release notes say `compose.yaml` changed, download it again first, with the `curl` command
from [Start it](#start-it).

To stay on one version instead of the newest, put `CLONAAR_VERSION=0.1` (that version with its fixes)
or an exact version such as `CLONAAR_VERSION=0.1.0` in `.env`.

On a hosting service, redeploy the service from its dashboard, so it downloads the newest image.

## What leaves your server

Only the statements members save, sent to the model provider you chose so the filter can place them,
and one tiny check whenever the model is changed. With a local model, no words leave at all.

Once a day, on a day it is used, Clonaar Memory also downloads one small public file from GitHub to see
whether a newer version is out, and the administration page says so. It sends nothing about anyone:
no names, no memories, no numbers. GitHub, like any website, sees the internet address the request
comes from, and counts how often the file is downloaded; that count is how the people who make
Clonaar Memory know how many Clonaar Memory servers are in use. Turn it off under **Server** on the administration page, or
with `CLONAAR_UPDATE_CHECK=off`.

The same file can carry one announcement from the people who make Clonaar Memory. Everyone on your server then sees it on their own page, marked **From the makers of
Clonaar Memory**, until they close it. Its links can only lead to a few sites fixed in Clonaar Memory's code, and
open without telling those sites which Clonaar Memory you came from. Turning
the check off stops announcements too.
