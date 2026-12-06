"""Written by scripts/generate.py: change that file, not this one."""

from __future__ import annotations

import builtins
from collections.abc import Sequence
from datetime import datetime
from types import TracebackType

import httpx

from . import _api
from ._transport import DEFAULT_TIMEOUT, AsyncTransport, settings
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


class AsyncMemoriesResource:
    def __init__(self, transport: AsyncTransport) -> None:
        self._transport = transport

    async def save(self, statements: Sequence[str]) -> builtins.list[SaveResult]:
        """Saves statements about the member. The server places each one as shared or private,
        and refuses statements that must never be stored."""
        return await self._transport.send(_api.save_memories(statements))

    async def list(self, *, placement: Placement | None = None) -> builtins.list[Memory]:
        """The member's memories, newest first."""
        return await self._transport.send(_api.list_memories(placement))

    async def set_placement(self, memory_id: str, placement: Placement) -> Memory:
        """Moves a memory to shared or private."""
        return await self._transport.send(_api.set_placement(memory_id, placement))

    async def delete(self, memory_id: str) -> None:
        """Deletes a memory for good."""
        return await self._transport.send(_api.delete_memory(memory_id))


class AsyncAccessResource:
    def __init__(self, transport: AsyncTransport) -> None:
        self._transport = transport

    async def overview(self) -> AccessOverview:
        """Who reads my shared memories, who asks to, and whose I read."""
        return await self._transport.send(_api.access_overview())

    async def request(self, person: str) -> Access:
        """Asks a member for permission to read their shared memories."""
        return await self._transport.send(_api.request_access(person))

    async def approve(self, person: str) -> Access:
        """Lets a member read my shared memories, whether or not they asked."""
        return await self._transport.send(_api.approve(person))

    async def remove(self, person: str) -> None:
        """Declines a request, or stops a member reading my shared memories."""
        return await self._transport.send(_api.remove_viewer(person))

    async def leave(self, person: str) -> None:
        """Withdraws my request, or stops reading a member's shared memories."""
        return await self._transport.send(_api.leave(person))


class AsyncBlocksResource:
    def __init__(self, transport: AsyncTransport) -> None:
        self._transport = transport

    async def list(self) -> builtins.list[Block]:
        """The members this member has blocked."""
        return await self._transport.send(_api.list_blocks())

    async def add(self, person: str) -> Block:
        """Ends all access between the member and another, in both directions."""
        return await self._transport.send(_api.block(person))

    async def remove(self, person: str) -> None:
        """Removes a block. Access is not restored."""
        return await self._transport.send(_api.unblock(person))


class AsyncConnectionsResource:
    def __init__(self, transport: AsyncTransport) -> None:
        self._transport = transport

    async def list(self) -> builtins.list[Connection]:
        """AI assistants the member connected by signing in."""
        return await self._transport.send(_api.list_connections())

    async def remove(self, connection_id: str) -> None:
        """Disconnects an assistant; its tokens stop working at once."""
        return await self._transport.send(_api.remove_connection(connection_id))


class AsyncAtrium:
    """Acts for one member of an Atrium server.

    ```python
    async with AsyncAtrium(base_url="https://atrium.example", token="atr_...") as atrium:
        await atrium.memories.save(["Is training for the Chicago marathon in October"])
        answer = await atrium.ask("mom", question="birthday gift ideas")
    ```
    """

    def __init__(
        self,
        *,
        base_url: str | None = None,
        token: str | None = None,
        timeout: float = DEFAULT_TIMEOUT,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        """``base_url`` and ``token`` default to ``ATRIUM_BASE_URL`` and
        ``ATRIUM_TOKEN``. ``timeout`` is in seconds."""
        base_url, token = settings(base_url, token, "ATRIUM_TOKEN")
        self._transport = AsyncTransport(base_url, token, timeout, http_client)
        self.memories = AsyncMemoriesResource(self._transport)
        self.access = AsyncAccessResource(self._transport)
        self.blocks = AsyncBlocksResource(self._transport)
        self.connections = AsyncConnectionsResource(self._transport)

    async def me(self) -> Member:
        """The member this client acts for."""
        return await self._transport.send(_api.me())

    async def ask(
        self, about: str, *, question: str | None = None, limit: int | None = None
    ) -> Answer:
        """Reads what a member who approved this one has shared, best match to the question
        first.

        Raises ``AtriumApiError`` with code ``not_available`` for anyone else,
        whatever the reason."""
        return await self._transport.send(_api.ask(about, question, limit))

    async def audit_log(
        self, *, limit: int | None = None, before: datetime | None = None
    ) -> list[AuditEntry]:
        """Who read the member's shared memories, newest first. Pass the oldest entry's ``at``
        as ``before`` for the next page."""
        return await self._transport.send(_api.audit_log(limit, before))

    async def close(self) -> None:
        await self._transport.close()

    async def __aenter__(self) -> AsyncAtrium:
        return self

    async def __aexit__(
        self,
        kind: type[BaseException] | None,
        error: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        await self.close()


class AsyncAtriumAdmin:
    """The server administrator's operations: adding members and issuing their keys.

    ```python
    async with AsyncAtriumAdmin(base_url="https://atrium.example", token="...") as admin:
        await admin.add_member("mom", "Mom")
        key = await admin.issue_token("mom")  # shown once: give it to Mom
    ```
    """

    def __init__(
        self,
        *,
        base_url: str | None = None,
        token: str | None = None,
        timeout: float = DEFAULT_TIMEOUT,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        """``base_url`` and ``token`` default to ``ATRIUM_BASE_URL`` and
        ``ATRIUM_ADMIN_TOKEN``. ``timeout`` is in seconds."""
        base_url, token = settings(base_url, token, "ATRIUM_ADMIN_TOKEN")
        self._transport = AsyncTransport(base_url, token, timeout, http_client)

    async def list_members(self) -> list[Member]:
        """Every member of the server."""
        return await self._transport.send(_api.list_members())

    async def add_member(self, handle: str, display_name: str) -> Member:
        """Adds a member."""
        return await self._transport.send(_api.add_member(handle, display_name))

    async def issue_token(self, person: str) -> str:
        """Creates an access key for a member. It is returned once and cannot be read again."""
        return await self._transport.send(_api.issue_token(person))

    async def revoke_tokens(self, person: str) -> int:
        """Signs a member out everywhere: their keys and connected assistants stop working."""
        return await self._transport.send(_api.revoke_tokens(person))

    async def close(self) -> None:
        await self._transport.close()

    async def __aenter__(self) -> AsyncAtriumAdmin:
        return self

    async def __aexit__(
        self,
        kind: type[BaseException] | None,
        error: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        await self.close()
