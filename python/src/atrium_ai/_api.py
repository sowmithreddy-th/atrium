"""Every request the clients make, described once and shared by the sync and async clients."""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, Generic, TypeVar
from urllib.parse import quote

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
    SharedMemory,
)

T = TypeVar("T")
Json = Any


@dataclass(frozen=True, slots=True)
class Call(Generic[T]):
    method: str
    path: str
    parse: Callable[[Json], T]
    body: Json = None
    params: Mapping[str, str] = field(default_factory=dict)


def _segment(value: str) -> str:
    return quote(value, safe="")


def _date(value: str) -> datetime:
    return datetime.fromisoformat(value)


def _wire_date(value: datetime) -> str:
    return value.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _nothing(_: Json) -> None:
    return None


def _member(raw: Json) -> Member:
    return Member(id=raw["id"], display_name=raw["displayName"], created_at=_date(raw["createdAt"]))


def _memory(raw: Json) -> Memory:
    return Memory(
        id=raw["id"],
        text=raw["text"],
        placement=raw["placement"],
        placed_by=raw["placedBy"],
        reasons=tuple(raw["reasons"]),
        created_at=_date(raw["createdAt"]),
        updated_at=_date(raw["updatedAt"]),
    )


def _save_result(raw: Json) -> SaveResult:
    if raw["status"] == "stored":
        memory = _memory(raw["memory"])
        return SaveResult(status="stored", memory=memory, reasons=memory.reasons)
    return SaveResult(status="refused", memory=None, reasons=tuple(raw["reasons"]))


def _shared_memory(raw: Json) -> SharedMemory:
    return SharedMemory(id=raw["id"], text=raw["text"], created_at=_date(raw["createdAt"]))


def _access(raw: Json) -> Access:
    return Access(
        owner=raw["owner"],
        viewer=raw["viewer"],
        state=raw["state"],
        created_at=_date(raw["createdAt"]),
        updated_at=_date(raw["updatedAt"]),
    )


def _block(raw: Json) -> Block:
    return Block(blocked=raw["blocked"], created_at=_date(raw["createdAt"]))


def _audit_entry(raw: Json) -> AuditEntry:
    return AuditEntry(
        id=raw["id"],
        reader=raw["reader"],
        memory_ids=tuple(raw["memoryIds"]),
        at=_date(raw["at"]),
    )


def _connection(raw: Json) -> Connection:
    return Connection(
        id=raw["id"],
        client=raw["client"],
        client_id=raw["clientId"],
        created_at=_date(raw["createdAt"]),
        last_used_at=_date(raw["lastUsedAt"]),
    )


# Member


def me() -> Call[Member]:
    return Call("GET", "/v1/me", _member)


def save_memories(statements: Sequence[str]) -> Call[list[SaveResult]]:
    if isinstance(statements, str):
        raise TypeError("statements must be a list of strings, not one string.")
    return Call(
        "POST",
        "/v1/memories",
        lambda raw: [_save_result(result) for result in raw["results"]],
        body={"statements": list(statements)},
    )


def list_memories(placement: Placement | None) -> Call[list[Memory]]:
    return Call(
        "GET",
        "/v1/memories",
        lambda raw: [_memory(memory) for memory in raw["memories"]],
        params={} if placement is None else {"placement": placement},
    )


def set_placement(memory_id: str, placement: Placement) -> Call[Memory]:
    return Call(
        "PATCH", f"/v1/memories/{_segment(memory_id)}", _memory, body={"placement": placement}
    )


def delete_memory(memory_id: str) -> Call[None]:
    return Call("DELETE", f"/v1/memories/{_segment(memory_id)}", _nothing)


def access_overview() -> Call[AccessOverview]:
    def parse(raw: Json) -> AccessOverview:
        return AccessOverview(
            **{
                key: tuple(_access(item) for item in raw[key])
                for key in ("viewers", "requests", "reading", "pending")
            }
        )

    return Call("GET", "/v1/access", parse)


def request_access(person: str) -> Call[Access]:
    return Call("POST", "/v1/access/requests", _access, body={"person": person})


def approve(person: str) -> Call[Access]:
    return Call("PUT", f"/v1/access/viewers/{_segment(person)}", _access)


def remove_viewer(person: str) -> Call[None]:
    return Call("DELETE", f"/v1/access/viewers/{_segment(person)}", _nothing)


def leave(person: str) -> Call[None]:
    return Call("DELETE", f"/v1/access/reading/{_segment(person)}", _nothing)


def list_blocks() -> Call[list[Block]]:
    return Call("GET", "/v1/blocks", lambda raw: [_block(block) for block in raw["blocks"]])


def block(person: str) -> Call[Block]:
    return Call("PUT", f"/v1/blocks/{_segment(person)}", _block)


def unblock(person: str) -> Call[None]:
    return Call("DELETE", f"/v1/blocks/{_segment(person)}", _nothing)


def ask(about: str, question: str | None, limit: int | None) -> Call[Answer]:
    body: dict[str, Json] = {"about": about}
    if question is not None:
        body["question"] = question
    if limit is not None:
        body["limit"] = limit
    return Call(
        "POST",
        "/v1/ask",
        lambda raw: Answer(
            about=_member(raw["about"]),
            memories=tuple(_shared_memory(memory) for memory in raw["memories"]),
        ),
        body=body,
    )


def audit_log(limit: int | None, before: datetime | None) -> Call[list[AuditEntry]]:
    params: dict[str, str] = {}
    if limit is not None:
        params["limit"] = str(limit)
    if before is not None:
        params["before"] = _wire_date(before)
    return Call(
        "GET",
        "/v1/audit",
        lambda raw: [_audit_entry(entry) for entry in raw["entries"]],
        params=params,
    )


def list_connections() -> Call[list[Connection]]:
    return Call(
        "GET",
        "/v1/connections",
        lambda raw: [_connection(connection) for connection in raw["connections"]],
    )


def remove_connection(connection_id: str) -> Call[None]:
    return Call("DELETE", f"/v1/connections/{_segment(connection_id)}", _nothing)


# Administrator


def list_members() -> Call[list[Member]]:
    return Call(
        "GET", "/v1/admin/members", lambda raw: [_member(member) for member in raw["members"]]
    )


def add_member(handle: str, display_name: str) -> Call[Member]:
    return Call(
        "POST",
        "/v1/admin/members",
        _member,
        body={"handle": handle, "displayName": display_name},
    )


def issue_token(person: str) -> Call[str]:
    return Call(
        "POST", f"/v1/admin/members/{_segment(person)}/tokens", lambda raw: str(raw["token"])
    )


def revoke_tokens(person: str) -> Call[int]:
    return Call(
        "DELETE", f"/v1/admin/members/{_segment(person)}/tokens", lambda raw: int(raw["revoked"])
    )
