"""Written by scripts/generate.py: change that file, not this one."""

from __future__ import annotations

import builtins
from collections.abc import Sequence
from types import TracebackType

import httpx

from . import _api
from ._transport import DEFAULT_TIMEOUT, AsyncTransport, settings
from ._types import (
    Answer,
    Block,
    Connection,
    Member,
    Memory,
    Placement,
    SaveResult,
    SharingOverview,
    Stopped,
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


class AsyncSharingResource:
    def __init__(self, transport: AsyncTransport) -> None:
        self._transport = transport

    async def overview(self) -> SharingOverview:
        """Who reads my shared memories, whom I stopped sharing with, and whom I can ask about."""
        return await self._transport.send(_api.sharing_overview())

    async def stop(self, person: str) -> Stopped:
        """Stops sharing with one person: they read none of my shared memories until I share
        again. They are not told, and I still read what they share."""
        return await self._transport.send(_api.stop_sharing(person))

    async def resume(self, person: str) -> None:
        """Shares with them again, as with everyone else."""
        return await self._transport.send(_api.share_again(person))


class AsyncBlocksResource:
    def __init__(self, transport: AsyncTransport) -> None:
        self._transport = transport

    async def list(self) -> builtins.list[Block]:
        """The members this member has blocked."""
        return await self._transport.send(_api.list_blocks())

    async def add(self, person: str) -> Block:
        """Neither reads what the other shares, and neither can reach the other."""
        return await self._transport.send(_api.block(person))

    async def remove(self, person: str) -> None:
        """Removes a block: each reads what the other shares again, unless one stopped sharing."""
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


class AsyncClonaarMemory:
    """Acts for one member of a Clonaar Memory server.

    ```python
    async with AsyncClonaarMemory(base_url="https://clonaar.example", token="atr_...") as clonaar:
        await clonaar.memories.save(["Is training for the Chicago marathon in October"])
        answer = await clonaar.ask("mom", question="birthday gift ideas")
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
        """``base_url`` and ``token`` default to ``CLONAAR_BASE_URL`` and
        ``CLONAAR_TOKEN``. ``timeout`` is in seconds."""
        base_url, token = settings(base_url, token, "CLONAAR_TOKEN")
        self._transport = AsyncTransport(base_url, token, timeout, http_client)
        self.memories = AsyncMemoriesResource(self._transport)
        self.sharing = AsyncSharingResource(self._transport)
        self.blocks = AsyncBlocksResource(self._transport)
        self.connections = AsyncConnectionsResource(self._transport)

    async def me(self) -> Member:
        """The member this client acts for."""
        return await self._transport.send(_api.me())

    async def ask(
        self, about: str, *, question: str | None = None, limit: int | None = None
    ) -> Answer:
        """Reads what another member has shared, best match to the question first.

        Raises ``ClonaarMemoryApiError`` with code ``not_available`` when this member
        may not read them, whatever the reason."""
        return await self._transport.send(_api.ask(about, question, limit))

    async def close(self) -> None:
        await self._transport.close()

    async def __aenter__(self) -> AsyncClonaarMemory:
        return self

    async def __aexit__(
        self,
        kind: type[BaseException] | None,
        error: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        await self.close()


class AsyncClonaarMemoryAdmin:
    """The server administrator's operations: adding members and issuing their keys.

    ```python
    async with AsyncClonaarMemoryAdmin(base_url="https://clonaar.example", token="...") as admin:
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
        """``base_url`` and ``token`` default to ``CLONAAR_BASE_URL`` and
        ``CLONAAR_ADMIN_TOKEN``. ``timeout`` is in seconds."""
        base_url, token = settings(base_url, token, "CLONAAR_ADMIN_TOKEN")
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

    async def __aenter__(self) -> AsyncClonaarMemoryAdmin:
        return self

    async def __aexit__(
        self,
        kind: type[BaseException] | None,
        error: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        await self.close()
