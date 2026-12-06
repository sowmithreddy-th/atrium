"""Written by scripts/generate.py: change that file, not this one."""

from __future__ import annotations

import builtins
from collections.abc import Sequence
from datetime import datetime
from types import TracebackType

import httpx

from . import _api
from ._transport import DEFAULT_TIMEOUT, SyncTransport, settings
from ._types import (
    Access,
    AccessOverview,
    Answer,
    AuditEntry,
    Block,
    Connection,
    Member,
    Memory,
    Placement,
    SaveResult,
)


class MemoriesResource:
    def __init__(self, transport: SyncTransport) -> None:
        self._transport = transport

    def save(self, statements: Sequence[str]) -> builtins.list[SaveResult]:
        """Saves statements about the member. The server places each one as shared or private,
        and refuses statements that must never be stored."""
        return self._transport.send(_api.save_memories(statements))

    def list(self, *, placement: Placement | None = None) -> builtins.list[Memory]:
        """The member's memories, newest first."""
        return self._transport.send(_api.list_memories(placement))

    def set_placement(self, memory_id: str, placement: Placement) -> Memory:
        """Moves a memory to shared or private."""
        return self._transport.send(_api.set_placement(memory_id, placement))

    def delete(self, memory_id: str) -> None:
        """Deletes a memory for good."""
        return self._transport.send(_api.delete_memory(memory_id))


class AccessResource:
    def __init__(self, transport: SyncTransport) -> None:
        self._transport = transport

    def overview(self) -> AccessOverview:
        """Who reads my shared memories, who asks to, and whose I read."""
        return self._transport.send(_api.access_overview())

    def request(self, person: str) -> Access:
        """Asks a member for permission to read their shared memories."""
        return self._transport.send(_api.request_access(person))

    def approve(self, person: str) -> Access:
        """Lets a member read my shared memories, whether or not they asked."""
        return self._transport.send(_api.approve(person))

    def remove(self, person: str) -> None:
        """Declines a request, or stops a member reading my shared memories."""
        return self._transport.send(_api.remove_viewer(person))

    def leave(self, person: str) -> None:
        """Withdraws my request, or stops reading a member's shared memories."""
        return self._transport.send(_api.leave(person))


class BlocksResource:
    def __init__(self, transport: SyncTransport) -> None:
        self._transport = transport

    def list(self) -> builtins.list[Block]:
        """The members this member has blocked."""
        return self._transport.send(_api.list_blocks())

    def add(self, person: str) -> Block:
        """Ends all access between the member and another, in both directions."""
        return self._transport.send(_api.block(person))

    def remove(self, person: str) -> None:
        """Removes a block. Access is not restored."""
        return self._transport.send(_api.unblock(person))


class ConnectionsResource:
    def __init__(self, transport: SyncTransport) -> None:
        self._transport = transport

    def list(self) -> builtins.list[Connection]:
        """AI assistants the member connected by signing in."""
        return self._transport.send(_api.list_connections())

    def remove(self, connection_id: str) -> None:
        """Disconnects an assistant; its tokens stop working at once."""
        return self._transport.send(_api.remove_connection(connection_id))


class Atrium:
    """Acts for one member of an Atrium server.

    ```python
    with Atrium(base_url="https://atrium.example", token="atr_...") as atrium:
        atrium.memories.save(["Is training for the Chicago marathon in October"])
        answer = atrium.ask("mom", question="birthday gift ideas")
    ```
    """

    def __init__(
        self,
        *,
        base_url: str | None = None,
        token: str | None = None,
        timeout: float = DEFAULT_TIMEOUT,
        http_client: httpx.Client | None = None,
    ) -> None:
        """``base_url`` and ``token`` default to ``ATRIUM_BASE_URL`` and
        ``ATRIUM_TOKEN``. ``timeout`` is in seconds."""
        base_url, token = settings(base_url, token, "ATRIUM_TOKEN")
        self._transport = SyncTransport(base_url, token, timeout, http_client)
        self.memories = MemoriesResource(self._transport)
        self.access = AccessResource(self._transport)
        self.blocks = BlocksResource(self._transport)
        self.connections = ConnectionsResource(self._transport)

    def me(self) -> Member:
        """The member this client acts for."""
        return self._transport.send(_api.me())

    def ask(self, about: str, *, question: str | None = None, limit: int | None = None) -> Answer:
        """Reads what a member who approved this one has shared, best match to the question
        first.

        Raises ``AtriumApiError`` with code ``not_available`` for anyone else,
        whatever the reason."""
        return self._transport.send(_api.ask(about, question, limit))

    def audit_log(
        self, *, limit: int | None = None, before: datetime | None = None
    ) -> list[AuditEntry]:
        """Who read the member's shared memories, newest first. Pass the oldest entry's ``at``
        as ``before`` for the next page."""
        return self._transport.send(_api.audit_log(limit, before))

    def close(self) -> None:
        self._transport.close()

    def __enter__(self) -> Atrium:
        return self

    def __exit__(
        self,
        kind: type[BaseException] | None,
        error: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        self.close()


class AtriumAdmin:
    """The server administrator's operations: adding members and issuing their keys.

    ```python
    with AtriumAdmin(base_url="https://atrium.example", token="...") as admin:
        admin.add_member("mom", "Mom")
        key = admin.issue_token("mom")  # shown once: give it to Mom
    ```
    """

    def __init__(
        self,
        *,
        base_url: str | None = None,
        token: str | None = None,
        timeout: float = DEFAULT_TIMEOUT,
        http_client: httpx.Client | None = None,
    ) -> None:
        """``base_url`` and ``token`` default to ``ATRIUM_BASE_URL`` and
        ``ATRIUM_ADMIN_TOKEN``. ``timeout`` is in seconds."""
        base_url, token = settings(base_url, token, "ATRIUM_ADMIN_TOKEN")
        self._transport = SyncTransport(base_url, token, timeout, http_client)

    def list_members(self) -> list[Member]:
        """Every member of the server."""
        return self._transport.send(_api.list_members())

    def add_member(self, handle: str, display_name: str) -> Member:
        """Adds a member."""
        return self._transport.send(_api.add_member(handle, display_name))

    def issue_token(self, person: str) -> str:
        """Creates an access key for a member. It is returned once and cannot be read again."""
        return self._transport.send(_api.issue_token(person))

    def revoke_tokens(self, person: str) -> int:
        """Signs a member out everywhere: their keys and connected assistants stop working."""
        return self._transport.send(_api.revoke_tokens(person))

    def close(self) -> None:
        self._transport.close()

    def __enter__(self) -> AtriumAdmin:
        return self

    def __exit__(
        self,
        kind: type[BaseException] | None,
        error: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        self.close()
