from __future__ import annotations

from collections.abc import Callable
from datetime import datetime

import pytest

from clonaar_memory import ClonaarMemory, ClonaarMemoryAdmin, ClonaarMemoryApiError

from .conftest import SERVER_NAME, Server

Member = Callable[[str], ClonaarMemory]


def test_saves_lists_moves_and_deletes_memories(member: Member) -> None:
    mom = member("mom")

    results = mom.memories.save(["Loves gardening", "Is planning a trip to Lisbon"])

    assert [result.status for result in results] == ["stored", "stored"]
    first = results[0].memory
    assert first is not None
    assert isinstance(first.created_at, datetime)
    assert first.created_at.tzinfo is not None
    # The stand-in model gives no verdict, and a fact the filter could not judge stays private.
    assert first.placement == "private"
    assert first.reasons == results[0].reasons
    assert first.reasons

    moved = mom.memories.set_placement(first.id, "shared")
    assert (moved.placement, moved.placed_by) == ("shared", "owner")
    assert [memory.text for memory in mom.memories.list(placement="shared")] == ["Loves gardening"]

    mom.memories.delete(moved.id)
    assert [memory.text for memory in mom.memories.list()] == ["Is planning a trip to Lisbon"]


def test_approves_asks_and_blocks(member: Member) -> None:
    mom, ravi = member("mom"), member("ravi")
    mom_id, ravi_id = mom.me().id, ravi.me().id
    assert mom_id.endswith(f"@{SERVER_NAME}")
    assert mom.access.overview().readers == "everyone"
    assert mom.access.set_readers("approved") == "approved"
    # Switching keeps whoever could read her until then; she stops them all to start afresh.
    kept = [access.viewer for access in mom.access.overview().viewers]
    assert ravi_id in kept
    for viewer in kept:
        mom.access.remove(viewer)
    [saved] = mom.memories.save(["Is getting back into gardening"])
    assert saved.memory is not None
    mom.memories.set_placement(saved.memory.id, "shared")

    with pytest.raises(ClonaarMemoryApiError) as refused:
        ravi.ask(mom_id)
    assert refused.value.code == "not_available"

    assert ravi.access.request(mom_id).state == "requested"
    assert [access.viewer for access in mom.access.overview().requests] == [ravi_id]
    assert mom.access.approve(ravi_id).state == "approved"

    answer = ravi.ask(mom_id, question="gift ideas", limit=5)
    assert answer.about.id == mom_id
    assert [memory.text for memory in answer.memories] == ["Is getting back into gardening"]

    assert mom.blocks.add(ravi_id).blocked == ravi_id
    assert [block.blocked for block in mom.blocks.list()] == [ravi_id]
    with pytest.raises(ClonaarMemoryApiError) as blocked:
        ravi.ask(mom_id)
    assert blocked.value.code == "not_available"
    mom.blocks.remove(ravi_id)
    assert mom.access.overview().viewers == ()


def test_leaving_and_removing_end_access(member: Member) -> None:
    mom, ravi = member("mom"), member("ravi")
    mom_id, ravi_id = mom.me().id, ravi.me().id

    mom.access.approve(ravi_id)
    assert [access.owner for access in ravi.access.overview().reading] == [mom_id]
    ravi.access.leave(mom_id)
    assert ravi.access.overview().reading == ()

    ravi.access.request(mom_id)
    mom.access.remove(ravi_id)
    assert ravi.access.overview().pending == ()


def test_reports_invalid_input_and_a_bad_token(server: Server, member: Member) -> None:
    mom = member("mom")

    with pytest.raises(ClonaarMemoryApiError) as invalid:
        mom.memories.save([])
    assert (invalid.value.code, invalid.value.status) == ("invalid", 400)
    assert "statements" in str(invalid.value)

    with pytest.raises(TypeError):
        mom.memories.save("Loves gardening")

    with (
        ClonaarMemory(base_url=server.base_url, token="atr_nope") as stranger,
        pytest.raises(ClonaarMemoryApiError) as unauthorized,
    ):
        stranger.me()
    assert (unauthorized.value.code, unauthorized.value.status) == ("unauthorized", 401)


def test_lists_no_connections_for_a_member_who_connected_no_assistant(member: Member) -> None:
    mom = member("mom")

    assert mom.connections.list() == []
    with pytest.raises(ClonaarMemoryApiError) as missing:
        mom.connections.remove("nope")
    assert missing.value.code == "not_found"


def test_admin_adds_members_and_signs_them_out(admin: ClonaarMemoryAdmin, member: Member) -> None:
    mom = member("mom")
    mom_id = mom.me().id

    assert mom_id in [listed.id for listed in admin.list_members()]
    assert admin.revoke_tokens(mom_id) == 1
    with pytest.raises(ClonaarMemoryApiError) as signed_out:
        mom.me()
    assert signed_out.value.code == "unauthorized"


def test_admin_is_refused_with_a_member_token(server: Server) -> None:
    with (
        ClonaarMemoryAdmin(base_url=server.base_url, token="atr_x") as not_admin,
        pytest.raises(ClonaarMemoryApiError) as refused,
    ):
        not_admin.list_members()
    assert refused.value.code == "unauthorized"
