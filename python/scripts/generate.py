"""Writes the sync and async clients from one description, so the two can never drift apart.

Run from the `python` folder after changing the description below:

    uv run python scripts/generate.py && uv run ruff format src

Every request itself is described once in `src/atrium_ai/_api.py`; this file only says which
method of which client sends it.
"""

from __future__ import annotations

from pathlib import Path
from typing import NamedTuple

PACKAGE = Path(__file__).resolve().parent.parent / "src" / "atrium_ai"


class Method(NamedTuple):
    name: str
    params: str
    returns: str
    call: str
    doc: str


GROUPS: dict[str, list[Method]] = {
    "memories": [
        Method(
            "save",
            "statements: Sequence[str]",
            "list[SaveResult]",
            "save_memories(statements)",
            "Saves statements about the member. The server places each one as shared or private,\n"
            "        and refuses statements that must never be stored.",
        ),
        Method(
            "list",
            "*, placement: Placement | None = None",
            "list[Memory]",
            "list_memories(placement)",
            "The member's memories, newest first.",
        ),
        Method(
            "set_placement",
            "memory_id: str, placement: Placement",
            "Memory",
            "set_placement(memory_id, placement)",
            "Moves a memory to shared or private.",
        ),
        Method(
            "delete",
            "memory_id: str",
            "None",
            "delete_memory(memory_id)",
            "Deletes a memory for good.",
        ),
    ],
    "access": [
        Method(
            "overview",
            "",
            "AccessOverview",
            "access_overview()",
            "Who reads my shared memories, who asks to, and whose I read.",
        ),
        Method(
            "request",
            "person: str",
            "Access",
            "request_access(person)",
            "Asks a member for permission to read their shared memories.",
        ),
        Method(
            "approve",
            "person: str",
            "Access",
            "approve(person)",
            "Lets a member read my shared memories, whether or not they asked.",
        ),
        Method(
            "remove",
            "person: str",
            "None",
            "remove_viewer(person)",
            "Declines a request, or stops a member reading my shared memories.",
        ),
        Method(
            "leave",
            "person: str",
            "None",
            "leave(person)",
            "Withdraws my request, or stops reading a member's shared memories.",
        ),
    ],
    "blocks": [
        Method("list", "", "list[Block]", "list_blocks()", "The members this member has blocked."),
        Method(
            "add",
            "person: str",
            "Block",
            "block(person)",
            "Ends all access between the member and another, in both directions.",
        ),
        Method(
            "remove",
            "person: str",
            "None",
            "unblock(person)",
            "Removes a block. Access is not restored.",
        ),
    ],
    "connections": [
        Method(
            "list",
            "",
            "list[Connection]",
            "list_connections()",
            "AI assistants the member connected by signing in.",
        ),
        Method(
            "remove",
            "connection_id: str",
            "None",
            "remove_connection(connection_id)",
            "Disconnects an assistant; its tokens stop working at once.",
        ),
    ],
}

MEMBER: list[Method] = [
    Method("me", "", "Member", "me()", "The member this client acts for."),
    Method(
        "ask",
        "about: str, *, question: str | None = None, limit: int | None = None",
        "Answer",
        "ask(about, question, limit)",
        "Reads what a member who approved this one has shared, best match to the question\n"
        "        first.\n\n"
        "        Raises ``AtriumApiError`` with code ``not_available`` for anyone else,\n"
        "        whatever the reason.",
    ),
    Method(
        "audit_log",
        "*, limit: int | None = None, before: datetime | None = None",
        "list[AuditEntry]",
        "audit_log(limit, before)",
        "Who read the member's shared memories, newest first. Pass the oldest entry's ``at``\n"
        "        as ``before`` for the next page.",
    ),
]

ADMIN: list[Method] = [
    Method("list_members", "", "list[Member]", "list_members()", "Every member of the server."),
    Method(
        "add_member",
        "handle: str, display_name: str",
        "Member",
        "add_member(handle, display_name)",
        "Adds a member.",
    ),
    Method(
        "issue_token",
        "person: str",
        "str",
        "issue_token(person)",
        "Creates an access key for a member. It is returned once and cannot be read again.",
    ),
    Method(
        "revoke_tokens",
        "person: str",
        "int",
        "revoke_tokens(person)",
        "Signs a member out everywhere: their keys and connected assistants stop working.",
    ),
]


def method(m: Method, is_async: bool, in_group: bool) -> str:
    # Inside a class with a method named `list`, a bare `list[...]` would name that method.
    returns = m.returns.replace("list[", "builtins.list[") if in_group else m.returns
    params = "self" + (f", {m.params}" if m.params else "")
    run = "async def" if is_async else "def"
    wait = "await " if is_async else ""
    return (
        f"    {run} {m.name}({params}) -> {returns}:\n"
        f'        """{m.doc}"""\n'
        f"        return {wait}self._transport.send(_api.{m.call})\n"
    )


def closing(cls: str, is_async: bool) -> str:
    exit_params = (
        "        self,\n"
        "        kind: type[BaseException] | None,\n"
        "        error: BaseException | None,\n"
        "        traceback: TracebackType | None,\n"
    )
    if is_async:
        return (
            "    async def close(self) -> None:\n"
            "        await self._transport.close()\n\n"
            f"    async def __aenter__(self) -> {cls}:\n"
            "        return self\n\n"
            f"    async def __aexit__(\n{exit_params}    ) -> None:\n"
            "        await self.close()\n"
        )
    return (
        "    def close(self) -> None:\n"
        "        self._transport.close()\n\n"
        f"    def __enter__(self) -> {cls}:\n"
        "        return self\n\n"
        f"    def __exit__(\n{exit_params}    ) -> None:\n"
        "        self.close()\n"
    )


def client_class(
    cls: str, doc: str, variable: str, example: list[str], is_async: bool, transport: str
) -> str:
    http = "httpx.AsyncClient" if is_async else "httpx.Client"
    lines = "\n".join(f"    {line}" for line in example)
    return (
        f"class {cls}:\n"
        f'    """{doc}\n\n'
        "    ```python\n"
        f"{lines}\n"
        "    ```\n"
        '    """\n\n'
        "    def __init__(\n"
        "        self,\n"
        "        *,\n"
        "        base_url: str | None = None,\n"
        "        token: str | None = None,\n"
        "        timeout: float = DEFAULT_TIMEOUT,\n"
        f"        http_client: {http} | None = None,\n"
        "    ) -> None:\n"
        '        """``base_url`` and ``token`` default to ``ATRIUM_BASE_URL`` and\n'
        f'        ``{variable}``. ``timeout`` is in seconds."""\n'
        f'        base_url, token = settings(base_url, token, "{variable}")\n'
        f"        self._transport = {transport}(base_url, token, timeout, http_client)\n"
    )


def module(is_async: bool) -> str:
    prefix = "Async" if is_async else ""
    transport = "AsyncTransport" if is_async else "SyncTransport"
    run = "async " if is_async else ""
    wait = "await " if is_async else ""
    parts = [
        '"""Written by scripts/generate.py: change that file, not this one."""\n\n'
        "from __future__ import annotations\n\n"
        "import builtins\n"
        "from collections.abc import Sequence\n"
        "from datetime import datetime\n"
        "from types import TracebackType\n\n"
        "import httpx\n\n"
        "from . import _api\n"
        f"from ._transport import DEFAULT_TIMEOUT, {transport}, settings\n"
        "from ._types import (\n"
        "    Access,\n    AccessOverview,\n    Answer,\n    AuditEntry,\n    Block,\n"
        "    Connection,\n    Member,\n    Memory,\n    Placement,\n    SaveResult,\n"
        ")\n"
    ]
    for group, methods in GROUPS.items():
        body = "\n".join(method(m, is_async, in_group=True) for m in methods)
        parts.append(
            f"class {prefix}{group.capitalize()}Resource:\n"
            f"    def __init__(self, transport: {transport}) -> None:\n"
            "        self._transport = transport\n\n"
            f"{body}"
        )

    member = f"{prefix}Atrium"
    example = [
        f'{run}with {member}(base_url="https://atrium.example", token="atr_...") as atrium:',
        f'    {wait}atrium.memories.save(["Is training for the Chicago marathon in October"])',
        f'    answer = {wait}atrium.ask("mom", question="birthday gift ideas")',
    ]
    groups = "".join(
        f"        self.{group} = {prefix}{group.capitalize()}Resource(self._transport)\n"
        for group in GROUPS
    )
    parts.append(
        client_class(
            member,
            "Acts for one member of an Atrium server.",
            "ATRIUM_TOKEN",
            example,
            is_async,
            transport,
        )
        + groups
        + "\n"
        + "\n".join(method(m, is_async, in_group=False) for m in MEMBER)
        + "\n"
        + closing(member, is_async)
    )

    admin = f"{prefix}AtriumAdmin"
    example = [
        f'{run}with {admin}(base_url="https://atrium.example", token="...") as admin:',
        f'    {wait}admin.add_member("mom", "Mom")',
        f'    key = {wait}admin.issue_token("mom")  # shown once: give it to Mom',
    ]
    parts.append(
        client_class(
            admin,
            "The server administrator's operations: adding members and issuing their keys.",
            "ATRIUM_ADMIN_TOKEN",
            example,
            is_async,
            transport,
        )
        + "\n"
        + "\n".join(method(m, is_async, in_group=False) for m in ADMIN)
        + "\n"
        + closing(admin, is_async)
    )
    return "\n\n".join(parts)


def main() -> None:
    for name, is_async in (("_client.py", False), ("_async_client.py", True)):
        (PACKAGE / name).write_text(module(is_async), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
