from __future__ import annotations

from collections.abc import Callable

import pytest

from clonaar_memory import AsyncClonaarMemory, AsyncClonaarMemoryAdmin, ClonaarMemoryApiError

from .conftest import Server

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


async def test_the_async_client_does_what_the_sync_one_does(
    server: Server, new_handle: Callable[[str], str]
) -> None:
    mom_handle, ravi_handle = new_handle("mom"), new_handle("ravi")
    async with AsyncClonaarMemoryAdmin(base_url=server.base_url, token=server.admin_token) as admin:
        await admin.add_member(mom_handle, "Mom")
        await admin.add_member(ravi_handle, "Ravi")
        mom_token = await admin.issue_token(mom_handle)
        ravi_token = await admin.issue_token(ravi_handle)

    async with (
        AsyncClonaarMemory(base_url=server.base_url, token=mom_token) as mom,
        AsyncClonaarMemory(base_url=server.base_url, token=ravi_token) as ravi,
    ):
        [saved] = await mom.memories.save(["Is getting back into gardening"])
        assert saved.memory is not None
        await mom.memories.set_placement(saved.memory.id, "shared")
        await mom.access.approve(ravi_handle)

        answer = await ravi.ask(mom_handle, question="gift ideas")
        assert [memory.text for memory in answer.memories] == ["Is getting back into gardening"]

        await mom.blocks.add(ravi_handle)
        with pytest.raises(ClonaarMemoryApiError) as refused:
            await ravi.ask(mom_handle)
        assert refused.value.code == "not_available"
