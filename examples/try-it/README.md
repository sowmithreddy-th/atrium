# Try it, with no API key

A Clonaar Memory server and a small language model, both on your own computer. Nothing leaves it,
and nothing needs an account or a key.

You need [Docker](https://docs.docker.com/get-docker/) and [Node.js](https://nodejs.org) 18 or later.
In an empty folder:

```sh
curl -fsSLO https://raw.githubusercontent.com/sowmithreddy-th/clonaar-memory/main/examples/try-it/compose.yaml
curl -fsSLO https://raw.githubusercontent.com/sowmithreddy-th/clonaar-memory/main/examples/try-it/try.mjs
docker compose up -d
node try.mjs
```

(In Windows PowerShell, type `curl.exe` instead of `curl`.)

The first start downloads the model, about 2.5 GB. Then [`try.mjs`](try.mjs) adds two people, Mom and
Ravi. Mom saves four facts, and the filter places each one:

```text
Mom saves four facts. The filter places each one:
  shared    Is getting back into gardening and wants to grow tomatoes this summer
  shared    Loves Agatha Christie novels
  private   Has a doctor appointment about her blood pressure next week  (health)
  not kept  Her bank PIN is 4821  (never_store)

Ravi asks about Mom: "birthday gift ideas"
  Loves Agatha Christie novels
  Is getting back into gardening and wants to grow tomatoes this summer
```

Ravi gets only what Mom shared. The doctor appointment and the PIN never reach him.

That output is from a real run on a laptop. A small model on a laptop processor is slow, so the first
fact took almost three minutes, while the model loaded, and each one after took about 20 seconds.
Small models are also careful: they keep more ordinary facts private than a hosted model would.
[Choose a model](https://sowmithreddy-th.github.io/clonaar-memory/guides/choose-a-model/) has the
measurements.

- **Another model:** put `TRY_MODEL=llama3.1` (or any [Ollama model](https://ollama.com/library))
  in a `.env` file beside `compose.yaml`.
- **A graphics card:** if Ollama supports yours, see
  [Ollama's Docker guide](https://hub.docker.com/r/ollama/ollama) for the line to add.
- **Stop and delete everything**, including the model: `docker compose down -v`.

This setup is for trying it out: its admin token is written in `compose.yaml` for anyone to read. To
run Clonaar Memory for real, follow [Run a server](https://sowmithreddy-th.github.io/clonaar-memory/guides/run-a-server/).
