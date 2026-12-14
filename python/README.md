# clonaar-memory

A typed Python client for the [Clonaar Memory](https://github.com/sowmithreddy-th/clonaar-memory) server, for apps and
agents. It has one dependency, [httpx](https://www.python-httpx.org), and comes in a normal and an
async version with the same methods. Requires Python 3.11 or later.

> Under development.

## Acting for a member

```python
from clonaar_memory import ClonaarMemory

# Reads CLONAAR_BASE_URL and CLONAAR_TOKEN (the member's access key, atr_…) when not passed.
with ClonaarMemory(base_url="https://clonaar.example", token="atr_...") as clonaar:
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
| Access     | `access.overview`, `access.set_readers`, `access.request`, `access.approve`, `access.remove`, `access.leave` |
| Blocks     | `blocks.list`, `blocks.add`, `blocks.remove`                                           |
| Asking     | `ask(person, question=..., limit=...)`                                                 |
| Assistants | `connections.list`, `connections.remove`                                               |

Results are frozen dataclasses, and dates are timezone-aware `datetime` objects. People are named by
handle (`mom`) or address (`mom@clonaar.example`).

## Errors

Every failure is an `ClonaarMemoryApiError` with a `code` and the HTTP `status`:

```python
from clonaar_memory import ClonaarMemoryApiError

try:
    clonaar - memory.ask("uncle")
except ClonaarMemoryApiError as error:
    if error.code == "not_available":
        ...  # Not allowed, blocked or not a member: the server never says which.
```

`network` means the server could not be reached or did not answer as Clonaar Memory does; its `status` is 0
when no answer came. Requests are abandoned after `timeout` seconds (30 by default). To set proxies,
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

[Apache License 2.0](LICENSE).
