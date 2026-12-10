from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal, TypeAlias

PersonId: TypeAlias = str
"""A member's handle (``mom``) or full address (``mom@family.example``)."""

Placement: TypeAlias = Literal["shared", "private"]

Readers: TypeAlias = Literal["everyone", "approved"]
"""Who may read a member's shared memories: everyone on the Atrium, or only people they approved."""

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

    status: Literal["stored", "already", "refused"]
    """``already`` when the same fact was kept before, so it was not added again."""
    memory: Memory | None
    """The stored memory (for ``already``, the one kept before), or ``None`` when refused."""
    reasons: tuple[PlacementReason, ...]
    """Why the statement was refused or kept private. Empty for a shared memory."""
    replaces: Memory | None = None
    """For stored: an earlier memory this one changed, now set aside, or None."""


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
    readers: Readers
    """Who may read my shared memories: everyone here (the default) or only ``viewers``."""
    viewers: tuple[Access, ...]
    """People I approved, who may read my shared memories whichever ``readers`` I chose."""
    requests: tuple[Access, ...]
    """People asking to read my shared memories."""
    reading: tuple[Access, ...]
    """People who approved me. Anyone on the Atrium who lets everyone read may be asked too."""
    pending: tuple[Access, ...]
    """My requests still waiting for an answer."""


@dataclass(frozen=True, slots=True)
class Block:
    blocked: PersonId
    created_at: datetime


@dataclass(frozen=True, slots=True)
class Connection:
    """An AI assistant the member connected by signing in."""

    id: str
    client: str
    client_id: str
    created_at: datetime
    last_used_at: datetime
