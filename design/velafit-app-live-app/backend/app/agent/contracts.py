from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable


class AgentRequestConflict(RuntimeError):
    """同一 requestId 被用于不同请求体时抛出，避免幂等键串用。"""


@dataclass(slots=True)
class AgentTurnRequest:
    user_id: str
    message: str
    session_id: str | None = None
    image: str | None = None
    selected_date: str | None = None
    mode: str = "chat"
    request_id: str | None = None


@dataclass(slots=True)
class ToolOutcome:
    """工具执行结果：data 回给模型，action/patch 供 UI 与状态同步，mutated 表示真实写库。"""

    data: dict[str, Any]
    action: dict[str, Any] | None = None
    patch: dict[str, Any] | None = None
    mutated: bool = False


@dataclass(slots=True)
class TurnEvent:
    type: str
    data: dict[str, Any]


def deep_merge(target: dict[str, Any], patch: dict[str, Any] | None) -> dict[str, Any]:
    """Recursively merge a state patch into target (mutates and returns target)."""
    for key, value in (patch or {}).items():
        if isinstance(value, dict) and isinstance(target.get(key), dict):
            deep_merge(target[key], value)
        else:
            target[key] = deepcopy(value)
    return target


@dataclass
class TurnState:
    """Mutable per-request execution state; never shared across requests or tasks."""

    user_id: str
    date_str: str
    actions: list[dict[str, Any]] = field(default_factory=list)
    state_patch: dict[str, Any] = field(default_factory=dict)
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    attempted_mutations: int = 0
    successful_mutations: int = 0
    completed_writes: dict[str, dict[str, Any]] = field(default_factory=dict)

    def merge_patch(self, patch: dict[str, Any] | None) -> None:
        deep_merge(self.state_patch, patch)

    def record_tool(
        self,
        name: str,
        args: dict[str, Any],
        ok: bool,
        *,
        error: str | None = None,
        deduplicated: bool = False,
    ) -> None:
        record: dict[str, Any] = {"name": name, "args": args, "ok": bool(ok)}
        if error:
            record["error"] = error
        if deduplicated:
            record["deduplicated"] = True
        self.tool_calls.append(record)


EventSink = Callable[[TurnEvent], Awaitable[None]]
