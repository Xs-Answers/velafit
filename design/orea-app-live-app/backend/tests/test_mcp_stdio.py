"""End-to-end stdio regression test for the Orea MCP server.

Runs the real server process on a throwaway SQLite database, which also covers
Windows pipes (the previous loop.connect_read_pipe() implementation crashed
with WinError 6 there).
"""

import json
import os
import subprocess
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def test_mcp_server_stdio_roundtrip(tmp_path):
    db_file = tmp_path / "mcp_test.db"
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite+aiosqlite:///{db_file.as_posix()}"
    env["OREA_MCP_USER_ID"] = "mcp_test"
    env["PYTHONIOENCODING"] = "utf-8"
    env["PYTHONDONTWRITEBYTECODE"] = "1"

    requests = [
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "pytest", "version": "1.0"},
            },
        },
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
        {
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {
                "name": "search_food_nutrition",
                "arguments": {"query": "鸡胸肉", "grams": 200},
            },
        },
    ]
    payload = "\n".join(json.dumps(r, ensure_ascii=False) for r in requests) + "\n"

    proc = subprocess.run(
        [sys.executable, str(PROJECT_ROOT / "backend" / "mcp_server.py")],
        input=payload,
        capture_output=True,
        text=True,
        encoding="utf-8",
        cwd=str(PROJECT_ROOT),
        env=env,
        timeout=90,
    )

    assert proc.returncode == 0, f"stderr: {proc.stderr}"
    responses = [json.loads(line) for line in proc.stdout.splitlines() if line.strip()]
    by_id = {r["id"]: r for r in responses}

    assert by_id[1]["result"]["serverInfo"]["name"] == "orea-health-mcp"

    tools = by_id[2]["result"]["tools"]
    assert len(tools) == 10
    assert "search_food_nutrition" in {t["name"] for t in tools}

    call_result = by_id[3]["result"]
    assert call_result["isError"] is False
    text = call_result["content"][0]["text"]
    assert "鸡胸肉" in text
    assert "kcal" in text
