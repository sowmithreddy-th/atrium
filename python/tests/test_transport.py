"""How the client speaks HTTP, checked without a server."""

from __future__ import annotations

import json
from collections.abc import Callable
from datetime import UTC, datetime, timedelta, timezone

import httpx
import pytest

from atrium_ai import Atrium, AtriumApiError, __version__

Handler = Callable[[httpx.Request], httpx.Response]
BASE = "https://atrium.example"


def client(handler: Handler) -> Atrium:
    transport = httpx.MockTransport(handler)
    return Atrium(base_url=BASE, token="atr_secret", http_client=httpx.Client(transport=transport))


def test_sends_the_token_and_names_itself() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(204)

    client(handler).memories.delete("a/b c")

    [request] = seen
    assert request.method == "DELETE"
    assert request.url.raw_path == b"/v1/memories/a%2Fb%20c"
    assert request.headers["authorization"] == "Bearer atr_secret"
    assert request.headers["user-agent"] == f"atrium-ai-python/{__version__}"


def test_reads_a_refused_statement() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert json.loads(request.content) == {"statements": ["My PIN is 4821"]}
        return httpx.Response(
            200, json={"results": [{"status": "refused", "reasons": [{"kind": "never_store"}]}]}
        )

    [result] = client(handler).memories.save(["My PIN is 4821"])

    assert result.status == "refused"
    assert result.memory is None
    assert result.reasons == ({"kind": "never_store"},)


def test_sends_audit_dates_in_utc_to_the_millisecond() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"entries": []})

    before = datetime(2026, 12, 6, 9, 30, 0, 123456, tzinfo=timezone(timedelta(hours=-6)))
    client(handler).audit_log(limit=5, before=before)

    assert dict(seen[0].url.params) == {"limit": "5", "before": "2026-12-06T15:30:00.123Z"}


def test_reads_dates_as_aware_datetimes() -> None:
    member = {"id": "mom@a.example", "displayName": "Mom", "createdAt": "2026-12-06T15:30:00.123Z"}

    me = client(lambda _: httpx.Response(200, json=member)).me()

    assert me.created_at == datetime(2026, 12, 6, 15, 30, 0, 123000, tzinfo=UTC)


def test_reports_an_answer_that_is_not_atrium_as_a_network_error() -> None:
    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(502, text="<html>Bad gateway</html>")

    with pytest.raises(AtriumApiError) as error:
        client(handler).me()

    assert (error.value.code, error.value.status) == ("network", 502)


@pytest.mark.parametrize(
    ("failure", "message"),
    [
        (httpx.ConnectError("refused"), "could not be reached"),
        (httpx.ReadTimeout("slow"), "did not answer in time"),
    ],
)
def test_reports_an_unreachable_server(failure: httpx.HTTPError, message: str) -> None:
    def handler(_: httpx.Request) -> httpx.Response:
        raise failure

    with pytest.raises(AtriumApiError, match=message) as error:
        client(handler).me()

    assert (error.value.code, error.value.status) == ("network", 0)
    assert error.value.__cause__ is failure


def test_reads_its_settings_from_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ATRIUM_BASE_URL", f"{BASE}/")
    monkeypatch.setenv("ATRIUM_TOKEN", "atr_from_env")
    with Atrium() as atrium:
        assert atrium is not None

    monkeypatch.delenv("ATRIUM_TOKEN")
    with pytest.raises(ValueError, match="ATRIUM_TOKEN"):
        Atrium()
    monkeypatch.delenv("ATRIUM_BASE_URL")
    with pytest.raises(ValueError, match="ATRIUM_BASE_URL"):
        Atrium(token="atr_x")
