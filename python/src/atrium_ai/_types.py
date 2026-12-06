from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal, TypeAlias

PersonId: TypeAlias = str
"""A member's handle (``mom``) or full address (``mom@family.example``)."""

Placement: TypeAlias = Literal["shared", "private"]

PlacementReason: TypeAlias = dict[str, Any]
"""Why the filter kept a memory private or refused a statement, such as ``{"kind": "unsure"}``."""


@dataclass(frozen=True, slots=True)
class Member:
    id: PersonId
    display_name: str
    created_at: datetime


@dataclass(frozen=True, slots=True)
class Memory:
    id: str
    text: str
    placement: Placement
    placed_by: Literal["filter", "owner"]
    """Who decided the placement: the filter, or the member by changing it."""
    reasons: tuple[PlacementReason, ...]
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class SaveResult:
    """The result for one saved statement."""

    status: Literal["stored", "refused"]
    memory: Memory | None
    """The stored memory, or ``None`` when the statement was refused."""
    reasons: tuple[PlacementReason, ...]
    """Why the statement was refused or kept private. Empty for a shared memory."""


@dataclass(frozen=True, slots=True)
class SharedMemory:
    """Another member's shared memory, as a reader sees it."""

    id: str
    text: str
    created_at: datetime


@dataclass(frozen=True, slots=True)
class Answer:
    about: Member
    memories: tuple[SharedMemory, ...]
    """Best match to the question first."""


@dataclass(frozen=True, slots=True)
class Access:
    owner: PersonId
    viewer: PersonId
    state: Literal["requested", "approved"]
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class AccessOverview:
    viewers: tuple[Access, ...]
    """People who may read my shared memories."""
    requests: tuple[Access, ...]
    """People asking to read my shared memories."""
    reading: tuple[Access, ...]
    """People whose shared memories I may read."""
    pending: tuple[Access, ...]
    """My requests still waiting for an answer."""


@dataclass(frozen=True, slots=True)
class Block:
    blocked: PersonId
    created_at: datetime


@dataclass(frozen=True, slots=True)
class AuditEntry:
    id: str
    reader: PersonId
    memory_ids: tuple[str, ...]
    at: datetime


@dataclass(frozen=True, slots=True)
class Connection:
    """An AI assistant the member connected by signing in."""

    id: str
    client: str
    client_id: str
    created_at: datetime
    last_used_at: datetime
