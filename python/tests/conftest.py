"""Starts the real Clonaar Memory server, built from this repository, for the tests to talk to.

The server's AI model is replaced by a stand-in that gives no usable verdict, so the filter keeps
every statement private, as it does whenever its model fails. No model is ever called.
"""

from __future__ import annotations

import json
import os
import secrets
import shutil
import socket
import subprocess
import threading
import time
import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx
import pytest

from clonaar_memory import ClonaarMemory, ClonaarMemoryAdmin

SERVER_ENTRY = Path(__file__).resolve().parents[2] / "packages" / "server" / "dist" / "main.js"
SERVER_NAME = "test.example"


@dataclass(frozen=True)
class Server:
    base_url: str
    admin_token: str


class _ModelStandIn(BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        self.rfile.read(int(self.headers.get("content-length", 0)))
        body = json.dumps(
            {
                "id": "stand-in",
                "object": "chat.completion",
                "created": 0,
                "model": "stand-in",
                "choices": [
                    {
                        "index": 0,
                        "message": {"role": "assistant", "content": "{}"},
                        "finish_reason": "stop",
                    }
                ],
            }
        ).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: object) -> None:
        pass


def _free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


@pytest.fixture(scope="session")
def model_url() -> Iterator[str]:
    model = ThreadingHTTPServer(("127.0.0.1", 0), _ModelStandIn)
    thread = threading.Thread(target=model.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{model.server_address[1]}/v1"
    model.shutdown()
    model.server_close()


@pytest.fixture(scope="session")
def server(model_url: str, tmp_path_factory: pytest.TempPathFactory) -> Iterator[Server]:
    node = shutil.which("node")
    if node is None or not SERVER_ENTRY.exists():
        message = "the server is not built: run `pnpm install && pnpm build` at the repository root"
        if os.environ.get("CLONAAR_REQUIRE_SERVER"):
            pytest.fail(message)
        pytest.skip(message)

    port = _free_port()
    admin_token = secrets.token_hex(32)
    env = {
        key: value
        for key, value in os.environ.items()
        if not key.startswith("CLONAAR_") and key not in ("OPENAI_API_KEY", "ANTHROPIC_API_KEY")
    }
    env.update(
        CLONAAR_SERVER_NAME=SERVER_NAME,
        CLONAAR_ADMIN_TOKEN=admin_token,
        CLONAAR_DATABASE=str(tmp_path_factory.mktemp("clonaar") / "clonaar-memory.db"),
        CLONAAR_PORT=str(port),
        CLONAAR_MODEL_PROVIDER="openai",
        CLONAAR_MODEL="stand-in",
        CLONAAR_MODEL_BASE_URL=model_url,
    )
    process = subprocess.Popen(
        [node, str(SERVER_ENTRY)],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    base_url = f"http://127.0.0.1:{port}"
    try:
        deadline = time.monotonic() + 30
        while True:
            if process.poll() is not None:
                output = process.stdout.read() if process.stdout else ""
                pytest.fail(f"the server stopped at start:\n{output}")
            try:
                if httpx.get(f"{base_url}/healthz", timeout=1).is_success:
                    break
            except httpx.HTTPError:
                pass
            if time.monotonic() > deadline:
                pytest.fail("the server did not start within 30 seconds")
            time.sleep(0.1)
        yield Server(base_url, admin_token)
    finally:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
        if process.stdout:
            process.stdout.close()


@pytest.fixture
def admin(server: Server) -> Iterator[ClonaarMemoryAdmin]:
    with ClonaarMemoryAdmin(base_url=server.base_url, token=server.admin_token) as client:
        yield client


@pytest.fixture
def new_handle() -> Callable[[str], str]:
    """A handle no other test uses, since every test shares one server."""
    return lambda name: f"{name}_{uuid.uuid4().hex[:8]}"


@pytest.fixture
def member(
    server: Server, admin: ClonaarMemoryAdmin, new_handle: Callable[[str], str]
) -> Iterator[Callable[[str], ClonaarMemory]]:
    """Adds a member and returns a client acting for them."""
    clients: list[ClonaarMemory] = []

    def make(name: str) -> ClonaarMemory:
        handle = new_handle(name)
        admin.add_member(handle, name.title())
        client = ClonaarMemory(base_url=f"{server.base_url}/", token=admin.issue_token(handle))
        clients.append(client)
        return client

    yield make
    for client in clients:
        client.close()
