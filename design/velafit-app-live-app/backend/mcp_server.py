"""
VelaFit MCP Server (P2) — Standard JSON-RPC 2.0 Model Context Protocol (stdio)

Exposes VelaFit's 9 deterministic nutrition, training, long-term memory, and
progress analytics tools so any MCP client (Antigravity, Claude Desktop,
Cursor, etc.) can safely read/write the user's VelaFit health database.

Usage:
    python backend/mcp_server.py
"""

import asyncio
import json
import os
import sys
from datetime import datetime
from pathlib import Path
from typing import Any, Dict

# Ensure `backend` package is importable regardless of cwd
ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.app.core.database import AsyncSessionLocal, engine, init_db_schema
from backend.app.services.agent_service import OPENAI_TOOLS, AgentService

SERVER_INFO = {
    "name": "velafit-health-mcp",
    "version": "1.0.0",
}

DEFAULT_USER_ID = os.environ.get("VELAFIT_MCP_USER_ID", "default")


def _mcp_tools_schema() -> list[Dict[str, Any]]:
    tools = []
    for item in OPENAI_TOOLS:
        fn = item.get("function", {})
        tools.append(
            {
                "name": fn["name"],
                "description": fn.get("description", ""),
                "inputSchema": fn.get("parameters", {"type": "object", "properties": {}}),
            }
        )
    return tools


async def handle_rpc(req: Dict[str, Any]) -> Dict[str, Any] | None:
    req_id = req.get("id")
    method = req.get("method", "")
    params = req.get("params") or {}

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": "2024-11-05",
                "capabilities": {"tools": {}},
                "serverInfo": SERVER_INFO,
            },
        }

    if method == "notifications/initialized":
        return None

    if method == "tools/list":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {"tools": _mcp_tools_schema()},
        }

    if method == "tools/call":
        tool_name = str(params.get("name") or "")
        arguments = params.get("arguments") or {}
        user_id = str(arguments.pop("user_id", None) or DEFAULT_USER_ID)
        date_str = str(arguments.get("date") or datetime.now().strftime("%Y-%m-%d"))

        actions_out: list[Dict[str, Any]] = []
        state_patch: Dict[str, Any] = {}
        try:
            async with AsyncSessionLocal() as db:
                svc = AgentService(db)
                result = await svc._execute_tool(
                    user_id=user_id,
                    default_date=date_str,
                    name=tool_name,
                    args=arguments,
                    actions_out=actions_out,
                    state_patch=state_patch,
                )
                await db.commit()
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [
                        {
                            "type": "text",
                            "text": json.dumps(result, ensure_ascii=False, indent=2),
                        }
                    ],
                    "isError": bool(result.get("error") and not result.get("ok", True)),
                },
            }
        except Exception as exc:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": f"Tool execution error: {exc}"}],
                    "isError": True,
                },
            }

    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


def _write_message(payload: Dict[str, Any]) -> None:
    """Write one UTF-8 JSON-RPC line to stdout without relying on locale encoding."""
    data = (json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8")
    sys.stdout.buffer.write(data)
    sys.stdout.buffer.flush()


async def main() -> None:
    await init_db_schema()

    # NOTE: MCP stdio is line-delimited UTF-8 JSON-RPC. Reading via
    # loop.connect_read_pipe() fails on Windows Proactor pipes (WinError 6), so
    # read binary lines in a worker thread: works on both Windows and POSIX and
    # avoids locale-dependent decoding of stdin.
    try:
        while True:
            raw_bytes = await asyncio.to_thread(sys.stdin.buffer.readline)
            if not raw_bytes:
                break
            raw = raw_bytes.decode("utf-8", errors="ignore").strip()
            if not raw:
                continue
            try:
                req = json.loads(raw)
            except Exception:
                continue
            resp = await handle_rpc(req)
            if resp is not None:
                _write_message(resp)
    finally:
        # Release the aiosqlite connection thread; otherwise the process can
        # linger after stdin EOF (notably on Windows).
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
