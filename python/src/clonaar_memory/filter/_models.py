"""What the filter needs from a language model, and one ready-made for OpenAI-compatible servers."""

from __future__ import annotations

import os
from typing import Any, Protocol

import httpx


class ClassifierModel(Protocol):
    """Sends instructions and statements to a model and returns its reply text.

    Raise when the provider fails or declines: the filter treats any exception as "could not
    decide" and keeps the statement private.
    """

    @property
    def name(self) -> str: ...

    def complete(self, system: str, user: str) -> str: ...


class AsyncClassifierModel(Protocol):
    """The async version of ``ClassifierModel``, for ``AsyncFilter``."""

    @property
    def name(self) -> str: ...

    async def complete(self, system: str, user: str) -> str: ...


class ModelRefusalError(Exception):
    """Raised by a model when the provider declined to answer."""

    def __init__(self, model: str) -> None:
        super().__init__(f"{model} declined to answer.")
        self.model = model


_OPENAI = "https://api.openai.com/v1"
_OLLAMA = "http://localhost:11434/v1"


def _settings(model: str, base_url: str, api_key: str | None) -> tuple[str, str, dict[str, str]]:
    url = base_url.rstrip("/") + "/chat/completions"
    key = api_key
    if key is None and base_url.rstrip("/") == _OPENAI:
        key = os.environ.get("OPENAI_API_KEY")
        if not key:
            raise ValueError("Set OPENAI_API_KEY, or pass api_key=.")
    headers = {"authorization": f"Bearer {key}"} if key else {}
    return f"openai:{model}", url, headers


def _body(model: str, system: str, user: str, extra: dict[str, Any] | None) -> dict[str, Any]:
    return {
        "model": model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "response_format": {"type": "json_object"},
        **(extra or {}),
    }


def _reply(name: str, response: httpx.Response) -> str:
    response.raise_for_status()
    choices = response.json().get("choices") or [{}]
    message = choices[0].get("message") or {}
    if message.get("refusal"):
        raise ModelRefusalError(name)
    content = message.get("content")
    return content if isinstance(content, str) else ""


class OpenAICompatibleModel:
    """A model behind the Chat Completions API: OpenAI, or any compatible server such as Ollama,
    vLLM, LM Studio or LiteLLM. Needs no package beyond this one.

    >>> model = OpenAICompatibleModel("gpt-5.4-mini")  # reads OPENAI_API_KEY
    >>> local = OpenAICompatibleModel.ollama("llama3.1")  # no key needed
    """

    def __init__(
        self,
        model: str,
        *,
        base_url: str = _OPENAI,
        api_key: str | None = None,
        timeout: float = 60.0,
        extra_body: dict[str, Any] | None = None,
        client: httpx.Client | None = None,
    ) -> None:
        self.name, self._url, self._headers = _settings(model, base_url, api_key)
        self._model = model
        self._extra = extra_body
        self._client = client or httpx.Client(timeout=timeout)

    @classmethod
    def ollama(
        cls, model: str, *, base_url: str = _OLLAMA, timeout: float = 600.0
    ) -> OpenAICompatibleModel:
        """A model on a local Ollama server. Local models are slow, so the time limit is long."""
        return cls(model, base_url=base_url, timeout=timeout)

    def complete(self, system: str, user: str) -> str:
        response = self._client.post(
            self._url, json=_body(self._model, system, user, self._extra), headers=self._headers
        )
        return _reply(self.name, response)


class AsyncOpenAICompatibleModel:
    """The async version of ``OpenAICompatibleModel``, for ``AsyncFilter``."""

    def __init__(
        self,
        model: str,
        *,
        base_url: str = _OPENAI,
        api_key: str | None = None,
        timeout: float = 60.0,
        extra_body: dict[str, Any] | None = None,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.name, self._url, self._headers = _settings(model, base_url, api_key)
        self._model = model
        self._extra = extra_body
        self._client = client or httpx.AsyncClient(timeout=timeout)

    @classmethod
    def ollama(
        cls, model: str, *, base_url: str = _OLLAMA, timeout: float = 600.0
    ) -> AsyncOpenAICompatibleModel:
        """A model on a local Ollama server. Local models are slow, so the time limit is long."""
        return cls(model, base_url=base_url, timeout=timeout)

    async def complete(self, system: str, user: str) -> str:
        response = await self._client.post(
            self._url, json=_body(self._model, system, user, self._extra), headers=self._headers
        )
        return _reply(self.name, response)
