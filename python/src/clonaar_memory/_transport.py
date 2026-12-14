from __future__ import annotations

import os
from typing import Any, TypeVar

import httpx

from ._api import Call
from ._errors import ClonaarMemoryApiError, error_from_response
from ._version import __version__

T = TypeVar("T")

DEFAULT_TIMEOUT = 30.0
USER_AGENT = f"clonaar-memory-python/{__version__}"


def settings(base_url: str | None, token: str | None, token_variable: str) -> tuple[str, str]:
    """The server address and token, from the arguments or else the environment."""
    base_url = base_url or os.environ.get("CLONAAR_BASE_URL")
    token = token or os.environ.get(token_variable)
    if not base_url:
        raise ValueError(
            "Pass base_url or set CLONAAR_BASE_URL to the Clonaar Memory server's address."
        )
    if not token:
        raise ValueError(f"Pass token or set {token_variable}.")
    return base_url.rstrip("/"), token


def headers(token: str) -> dict[str, str]:
    return {
        "authorization": f"Bearer {token}",
        "accept": "application/json",
        "user-agent": USER_AGENT,
    }


def request_options(call: Call[Any]) -> dict[str, Any]:
    options: dict[str, Any] = {"params": dict(call.params)}
    if call.body is not None:
        options["json"] = call.body
    return options


def result(call: Call[T], response: httpx.Response) -> T:
    if response.status_code == 204:
        return call.parse(None)
    try:
        payload = response.json()
    except ValueError:
        payload = None
    if not response.is_success:
        raise error_from_response(response.status_code, payload)
    if payload is None:
        raise ClonaarMemoryApiError(
            "network", "The server answered with something other than JSON.", response.status_code
        )
    return call.parse(payload)


def unreachable(error: httpx.HTTPError) -> ClonaarMemoryApiError:
    message = (
        "The Clonaar Memory server did not answer in time."
        if isinstance(error, httpx.TimeoutException)
        else "The Clonaar Memory server could not be reached."
    )
    failure = ClonaarMemoryApiError("network", message, 0)
    failure.__cause__ = error
    return failure


class SyncTransport:
    def __init__(
        self, base_url: str, token: str, timeout: float, http_client: httpx.Client | None
    ) -> None:
        self._base_url = base_url
        self._headers = headers(token)
        self._timeout = timeout
        self._owns_client = http_client is None
        self._client = http_client or httpx.Client()

    def send(self, call: Call[T]) -> T:
        try:
            response = self._client.request(
                call.method,
                self._base_url + call.path,
                headers=self._headers,
                timeout=self._timeout,
                **request_options(call),
            )
        except httpx.HTTPError as error:
            raise unreachable(error) from error
        return result(call, response)

    def close(self) -> None:
        if self._owns_client:
            self._client.close()


class AsyncTransport:
    def __init__(
        self, base_url: str, token: str, timeout: float, http_client: httpx.AsyncClient | None
    ) -> None:
        self._base_url = base_url
        self._headers = headers(token)
        self._timeout = timeout
        self._owns_client = http_client is None
        self._client = http_client or httpx.AsyncClient()

    async def send(self, call: Call[T]) -> T:
        try:
            response = await self._client.request(
                call.method,
                self._base_url + call.path,
                headers=self._headers,
                timeout=self._timeout,
                **request_options(call),
            )
        except httpx.HTTPError as error:
            raise unreachable(error) from error
        return result(call, response)

    async def close(self) -> None:
        if self._owns_client:
            await self._client.aclose()
