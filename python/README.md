# clonaar-memory

A typed Python client for the [Clonaar Memory](https://github.com/sowmithreddy-th/clonaar-memory) server, for apps and
agents, and the same [privacy filter](#the-privacy-filter-in-your-own-app) the server runs. It has
one dependency, [httpx](https://www.python-httpx.org), and comes in a normal and an async version
with the same methods. Requires Python 3.11 or later.

```sh
pip install clonaar-memory
```

> Version 0.1: the API may still change before 1.0.

## Acting for a member

```python
from clonaar_memory import ClonaarMemory

# Reads CLONAAR_BASE_URL and CLONAAR_TOKEN (the member's access key, cmk_…) when not passed.
with ClonaarMemory(base_url="https://clonaar.example", token="cmk_...") as clonaar:
    # Save what the member said about themselves. The server places each fact.
    clonaar.memories.save(["Is training for the Chicago marathon in October"])

    # Read what someone on this server has shared.
    answer = clonaar.ask("mom", question="birthday gift ideas")
    for memory in answer.memories:
        print(memory.text)
```

The async client is the same with `await`:

```python
from clonaar_memory import AsyncClonaarMemory

async with AsyncClonaarMemory() as clonaar:
    answer = await clonaar.ask("mom", question="birthday gift ideas")
```

| Area       | Methods                                                                                |
| ---------- | -------------------------------------------------------------------------------------- |
| The member | `me()`                                                                                 |
| Memories   | `memories.save`, `memories.list`, `memories.set_placement`, `memories.delete`          |
| Sharing    | `sharing.overview()`, `sharing.stop(person)`, `sharing.resume(person)`                 |
| Blocks     | `blocks.list`, `blocks.add`, `blocks.remove`                                           |
| Asking     | `ask(person, question=..., limit=...)`                                                 |
| Assistants | `connections.list`, `connections.remove`                                               |

Results are frozen dataclasses, and dates are timezone-aware `datetime` objects. People are named by
handle (`mom`) or address (`mom@clonaar.example`).

## Errors

Every failure is a `ClonaarMemoryApiError` with a `code` and the HTTP `status`:

```python
from clonaar_memory import ClonaarMemoryApiError

try:
    clonaar.ask("uncle")
except ClonaarMemoryApiError as error:
    if error.code == "not_available":
        ...  # Not allowed, blocked or not a member: the server never says which.
```

`network` means the server could not be reached or did not answer as Clonaar Memory does; its `status` is 0
when no answer came. Requests are abandoned after `timeout` seconds (30 by default); saving waits for the server's model
to place each fact, so with a small model on a laptop, raise it (`timeout=600`). To set proxies,
retries or other connection options, pass your own `httpx.Client` (or `httpx.AsyncClient`) as
`http_client`.

## Administration

```python
from clonaar_memory import ClonaarMemoryAdmin

# Reads CLONAAR_BASE_URL and CLONAAR_ADMIN_TOKEN when not passed.
with ClonaarMemoryAdmin() as admin:
    admin.add_member("mom", "Mom")
    key = admin.issue_token("mom")  # shown once: give it to Mom
```

## The privacy filter, in your own app

New in version 0.2.

`clonaar_memory.filter` is the filter the server runs, in Python, with no server needed. It places
each statement about a person as `shared`, `private` or `never_store`, with the reasons. The prompts
are the npm package [`@clonaar/filter`](https://github.com/sowmithreddy-th/clonaar-memory/tree/main/packages/filter)'s,
word for word, and a test keeps them that way.

```python
from clonaar_memory.filter import Filter, OpenAICompatibleModel

privacy = Filter(OpenAICompatibleModel("gpt-5.4-mini"))  # reads OPENAI_API_KEY
facts = ["Loves thriller movies", "Is paying off a car loan", "Bank PIN is 4821"]
for decision in privacy.place_many(facts):
    print(decision.placement, decision.reasons)
# shared ()
# private ({'kind': 'kept_private', 'note': 'debt'},)
# never_store ({'kind': 'never_store'},)
```

- **Anthropic:** `AnthropicModel("claude-haiku-5-5")` reads `ANTHROPIC_API_KEY`.
- **Another provider:** any OpenAI-compatible API takes `base_url=` and `api_key=`, for example
  Google Gemini's: `OpenAICompatibleModel("<model name>", base_url="https://generativelanguage.googleapis.com/v1beta/openai/", api_key=...)`. Groq,
  OpenRouter, Mistral and DeepSeek work the same way.
- **No API key:** `OpenAICompatibleModel.ollama("qwen3:4b-instruct-2507-q4_K_M")` uses a model on your
  own computer through [Ollama](https://ollama.com). Any other OpenAI-compatible server (vLLM, LM
  Studio, LiteLLM) works with `base_url=`.
- **Time limit:** `timeout=` (60 seconds by default) bounds the whole call; anything not decided
  by then stays private. Small local models are slow, so raise it for them (`timeout=600`).
- **Async:** `AsyncFilter` with `AsyncOpenAICompatibleModel` or `AsyncAnthropicModel`, with the
  same `timeout`.
- **Any other model:** pass any object with a `name` and a `complete(system, user) -> str` method,
  for example one that calls a LangChain chat model.
- **Fails safe:** an error, a refusal or an answer it cannot read keeps the statement private, and
  card numbers, PINs and API keys are refused before any model sees them.
- **Cache:** `cache=MemoryVerdictCache()`, or your own `get`/`set` store. Keys and stored verdicts
  are the same as the TypeScript filter's, so the two can share one store.

## Development

The tests run against the real server, so build it first at the repository root with
`pnpm install && pnpm build`. Then, in this folder, with [uv](https://docs.astral.sh/uv/):

```sh
uv run pytest
uv run ruff format . && uv run ruff check . && uv run mypy
```

The normal and async clients are written by `scripts/generate.py`: change that file and run it, not
the generated `_client.py` and `_async_client.py`.

## License

[Apache License 2.0](https://github.com/sowmithreddy-th/clonaar-memory/blob/main/python/LICENSE).
