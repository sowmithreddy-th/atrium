"""A typed client for a Clonaar Memory server: save memories, then ask about people."""

from ._async_client import AsyncClonaarMemory, AsyncClonaarMemoryAdmin
from ._client import ClonaarMemory, ClonaarMemoryAdmin
from ._errors import ClonaarMemoryApiError, ErrorCode
from ._types import (
    Answer,
    Block,
    Connection,
    Member,
    Memory,
    PersonId,
    Placement,
    PlacementReason,
    SaveResult,
    SharedMemory,
    SharingOverview,
    Stopped,
)
from ._version import __version__

__all__ = [
    "Answer",
    "AsyncClonaarMemory",
    "AsyncClonaarMemoryAdmin",
    "Block",
    "ClonaarMemory",
    "ClonaarMemoryAdmin",
    "ClonaarMemoryApiError",
    "Connection",
    "ErrorCode",
    "Member",
    "Memory",
    "PersonId",
    "Placement",
    "PlacementReason",
    "SaveResult",
    "SharedMemory",
    "SharingOverview",
    "Stopped",
    "__version__",
]
