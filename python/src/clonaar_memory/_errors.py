from __future__ import annotations

from typing import Any, Literal, TypeAlias

ErrorCode: TypeAlias = Literal[
    "invalid",
    "unauthorized",
    "forbidden",
    "not_found",
    "not_available",
    "too_large",
    "rate_limited",
    "internal",
    "not_set_up",
    "network",
]
"""The server's error codes, and ``network`` when the server could not be reached or did not
answer as Clonaar Memory does."""

_SERVER_CODES = frozenset(
    {
        "invalid",
        "unauthorized",
        "forbidden",
        "not_found",
        "not_available",
        "too_large",
        "rate_limited",
        "internal",
        "not_set_up",
    }
)
"""The codes the server sends, as listed in docs/api.md (a test keeps the two the same)."""


class ClonaarMemoryApiError(Exception):
    """A request the server refused, or one that could not be made."""

    code: ErrorCode
    status: int
    """The HTTP status, or 0 when the server was not reached."""

    def __init__(self, code: ErrorCode, message: str, status: int) -> None:
        super().__init__(message)
        self.code = code
        self.status = status

    def __repr__(self) -> str:
        return (
            f"ClonaarMemoryApiError(code={self.code!r}, status={self.status}, "
            f"message={str(self)!r})"
        )


def error_from_response(status: int, payload: Any) -> ClonaarMemoryApiError:
    body = payload if isinstance(payload, dict) else {}
    code = body.get("code")
    detail = body.get("detail")
    return ClonaarMemoryApiError(
        code if code in _SERVER_CODES else "network",
        detail if isinstance(detail, str) else f"The server answered {status}.",
        status,
    )
