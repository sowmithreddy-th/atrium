"""A typed client for the Atrium server: save memories, approve people and ask about them."""

from ._async_client import AsyncAtrium, AsyncAtriumAdmin
from ._client import Atrium, AtriumAdmin
from ._errors import AtriumApiError, ErrorCode
from ._types import (
    Access,
    AccessOverview,
    Answer,
    AuditEntry,
    Block,
    Connection,
    Member,
    Memory,
    PersonId,
    Placement,
    PlacementReason,
    SaveResult,
    SharedMemory,
)
from ._version import __version__

__all__ = [
    "Access",
    "AccessOverview",
    "Answer",
    "AsyncAtrium",
    "AsyncAtriumAdmin",
    "Atrium",
    "AtriumAdmin",
    "AtriumApiError",
    "AuditEntry",
    "Block",
    "Connection",
    "ErrorCode",
    "Member",
    "Memory",
    "PersonId",
    "Placement",
    "PlacementReason",
    "SaveResult",
    "SharedMemory",
    "__version__",
]
