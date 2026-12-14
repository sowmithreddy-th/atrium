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


def test_shares_stops_sharing_and_blocks(member: Member) -> None:
    mom, ravi = member("mom"), member("ravi")
    mom_id, ravi_id = mom.me().id, ravi.me().id
    assert mom_id.endswith(f"@{SERVER_NAME}")
    [saved] = mom.memories.save(["Is getting back into gardening"])
    assert saved.memory is not None
    mom.memories.set_placement(saved.memory.id, "shared")

    # Everyone on the server reads what she shares, with nothing to approve.
    assert ravi_id in mom.sharing.overview().shared_with
    assert mom_id in ravi.sharing.overview().can_ask
    answer = ravi.ask(mom_id, question="gift ideas", limit=5)
    assert answer.about.id == mom_id
    assert [memory.text for memory in answer.memories] == ["Is getting back into gardening"]

    # She stops sharing with him alone; he is refused like anyone, and she still reads him.
    assert mom.sharing.stop(ravi_id).person == ravi_id
    overview = mom.sharing.overview()
    assert ravi_id not in overview.shared_with
    assert [stopped.person for stopped in overview.stopped] == [ravi_id]
    assert ravi_id in overview.can_ask
    with pytest.raises(ClonaarMemoryApiError) as stopped:
        ravi.ask(mom_id)
    assert stopped.value.code == "not_available"
    mom.sharing.resume(ravi_id)
    assert ravi.ask(mom_id).memories != ()

    assert mom.blocks.add(ravi_id).blocked == ravi_id
    assert [block.blocked for block in mom.blocks.list()] == [ravi_id]
    with pytest.raises(ClonaarMemoryApiError) as blocked:
        ravi.ask(mom_id)
    assert blocked.value.code == "not_available"
    mom.blocks.remove(ravi_id)
    assert ravi_id in mom.sharing.overview().shared_with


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
