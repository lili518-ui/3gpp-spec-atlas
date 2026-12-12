"""The server's streamable HTTP mode (what Cloud Run serves): routes, MCP calls, PORT handling."""

from __future__ import annotations

import asyncio
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pytest

MCP = Path(__file__).resolve().parents[1]


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="module")
def server(atlas):  # noqa: ARG001 - skips with the atlas fixture when the database is missing
    port = _free_port()
    env = dict(os.environ, PORT=str(port), PYTHONPATH=str(MCP), ATLAS_COMMIT="test-commit")
    proc = subprocess.Popen([sys.executable, "-m", "atlas_mcp.server", "--http", "--host", "127.0.0.1"],
                            cwd=MCP, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    base = f"http://127.0.0.1:{port}"
    for _ in range(100):
        try:
            urllib.request.urlopen(base + "/health", timeout=1)
            break
        except OSError:
            time.sleep(0.1)
    else:
        proc.kill()
        pytest.fail("HTTP server did not start: " + proc.stderr.read().decode()[-2000:])
    yield base
    proc.terminate()
    proc.wait(timeout=10)


def test_info_and_health(server):
    assert urllib.request.urlopen(server + "/health").read() == b"ok"
    info = json.loads(urllib.request.urlopen(server + "/").read())
    assert info["mcp_endpoint"] == "/mcp" and info["tools"] == 11 and info["default_release"] == 17
    from atlas_mcp import __version__
    assert info["server_version"] == __version__ and info["commit"] == "test-commit"


def test_mcp_over_http(server):
    from mcp.client.session import ClientSession
    from mcp.client.streamable_http import streamable_http_client

    async def go():
        async with streamable_http_client(server + "/mcp") as st:
            async with ClientSession(st[0], st[1]) as s:
                await s.initialize()
                tools = await s.list_tools()
                assert len(tools.tools) == 11
                assert all(t.annotations.read_only_hint for t in tools.tools)
                r = await s.call_tool("atlas_lookup_protocol", {"protocol": "auto", "object": "Attach request Msg"})
                assert r.structured_content["results"][0]["clause"] == "8.2.4"
                r = await s.call_tool("atlas_where_defined", {"entity": "IMSI 302720123456789"})
                assert r.structured_content["error"]["code"] == "identifier_refused"

    asyncio.run(go())
