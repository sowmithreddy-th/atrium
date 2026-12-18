---

title: Troubleshooting
description: What to do when setup, signing in, the model or an assistant does not work.
---

The server's log says what went wrong in most cases. With Docker Compose, read it with:

```sh
docker compose logs clonaar-memory
```

## Setting up

**I lost the setup link.** It is in the log, as is the code on its own:

```sh
docker compose logs clonaar-memory | grep -i setup
```

The code changes every time Clonaar Memory starts, so use the newest one. After 20 wrong codes the setup page
stops accepting any; restart Clonaar Memory and use the new code it prints.

**The page does not open at `localhost:8080`.** Check the server is running with
`docker compose ps`. If another program already uses port 8080, Docker says so when Clonaar Memory starts.
Put `CLONAAR_HOST_PORT=8081` in a `.env` file beside `compose.yaml`, run `docker compose up -d`, and
open the link Clonaar Memory prints, which now uses port 8081.

**Clonaar Memory stops at once with "Clonaar Memory cannot start. Fix these settings".** A setting in `.env` or the
environment is wrong; the message names each one and why. Everything there is optional, so you can
also remove the line and choose it on the setup page.

**A Cloudflare build fails with "The Cloudflare application detection logic has been run in the
root of a workspace", or "This is Clonaar Memory's source code".** Cloudflare was given the main Clonaar Memory
repository, or a fork of it, which is the source code and cannot be deployed. In Cloudflare, delete
that Worker (**Settings**, then **Delete**); in GitHub, delete that repository or fork. Then press the
[Deploy to Cloudflare](../run-a-server/#on-cloudflare-free) button, which copies the ready-to-run Clonaar Memory
into a new repository of yours.

**Every page sends me to "Choose a model again".** The model was set in the server's environment
(`CLONAAR_MODEL` and the others), and that setting was removed. Your people and memories are kept. Enter
the setup code from the log and choose a model on that page, or put the setting back and restart.

## The model

When you set or change the model, Clonaar Memory sends it one tiny request first and saves nothing if that
fails. The message says why:

| Message                                           | What to do                                                                                                                                                 |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The provider did not accept the API key           | Copy the key again, whole, and check it is still active                                                                                                    |
| The provider does not know that model             | Check the model's name, or leave it empty: OpenAI then uses gpt-5.4-mini, Anthropic claude-haiku-5-5, and another provider lists its models to choose from |
| The provider refused for now                      | The account may be out of credit, or busy; check it and try again                                                                                          |
| Clonaar Memory could not reach the model's server | Check the address, and that the server is running (see below)                                                                                              |
| The model did not answer within 20 seconds        | Try again; a model on your own computer may still be loading                                                                                               |

**A model on my own computer (Ollama) cannot be reached.** Inside Docker, `localhost` is the
container, not your computer. Use `http://host.docker.internal:11434/v1` as the address instead.
On Linux, also add `extra_hosts: ["host.docker.internal:host-gateway"]` to the service in
`compose.yaml`.

**Every fact comes back private.** The filter could not check them, so it kept them private; each one
says so. The key may have stopped working or run out of credit. Change the model on the
administration page, then share the facts you want shared from your page.

## Signing in

**Someone forgot their password.** An administrator opens the administration page and chooses
**Password reset link** beside their name, then sends them the link. On the page it opens they
choose a new password and type their **recovery key**, which opens their private facts again.

**Someone lost their recovery key too.** Then nobody can open their private facts. After the reset
their page says they are locked; **Lost your recovery key?** there deletes them and starts a new lock.
Their shared facts stay, and they connect their assistants again.

**"Your private memories are locked."** The password was reset without the recovery key. Type the
recovery key and the password on that page. If you did not reset your password, someone else did:
check **Sign-in history** under Password.

**The only administrator forgot their password.** On the machine that runs Clonaar Memory, make a reset link
from the command line:

```sh
docker compose exec clonaar-memory node dist/main.js reset-password priya
```

With Node.js, run `node packages/server/dist/main.js reset-password priya` from the repository with
the same settings as the server. Open the link it prints and choose a new password.

**"Too many tries. Try again in a minute."** Five wrong passwords pause signing in for that username:
30 seconds at first, doubling up to 15 minutes. Wait, or use a reset link.

**"This link no longer works."** Invitation and reset links work once, for seven days, and a new one
replaces the old. Ask an administrator for another.

**A link opens `localhost` on someone else's phone.** Links use the server's web address. Until one is
set, they use the address the administrator's browser used, which only works on that computer. Set the
web address under **Server** on the administration page, then make the link again.

**I was signed out.** Sessions end after a week without use, after 30 days, when your password
changes, and when an administrator signs you out everywhere. Sign in again.

**"This page was open too long, or came from somewhere else."** Reload the page and try again. Forms
only work from a page Clonaar Memory showed you recently.

## Assistants

**ChatGPT or Claude cannot connect.** They reach Clonaar Memory over the internet, so the server needs an HTTPS
address set as its web address; see [run a server](../run-a-server/#serve-it-over-https). The address to
give them is on your page under **Your AI assistants**.

**An assistant stopped working.** Its connection may have been disconnected on your page, ended by
**Sign out everywhere**, or gone unused for 90 days. Keys stop working when you choose **Revoke them**.
Connect again.

**I cannot change a setting on the administration page.** It is set in the server's environment or
`.env` file, which always wins. Change it there and restart Clonaar Memory.

## Still stuck

Open an [issue](https://github.com/sowmithreddy-th/clonaar-memory/issues/new/choose) with what you did, what
you expected and the log's last lines. Remove any keys or passwords from what you paste. For a security
problem, follow the [security policy](https://github.com/sowmithreddy-th/clonaar-memory/security/policy)
instead.
