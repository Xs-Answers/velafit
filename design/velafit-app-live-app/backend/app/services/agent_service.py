from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession

from ..agent.context import (
    MET_TABLE,
    AgentContextBuilder,
    compute_targets,
    estimate_workout_kcal,
    infer_meal_type,
    normalize_date,
)
from ..agent.contracts import AgentRequestConflict, AgentTurnRequest, TurnState, deep_merge
from ..agent.fallback import parse_local_foods
from ..agent.memory import MemoryService
from ..agent.prompts import build_history_messages, build_system_prompt
from ..agent.runtime import AgentRuntime, MAX_TOOL_ROUNDS, summarize_actions
from ..agent.schemas import OPENAI_TOOLS, _build_provider_tools
from ..agent.tool_executor import INJURY_RISK_KEYWORDS, ToolExecutor
from ..agent.vision import VisionService, parse_vision_analysis
from ..repositories.velafit_repo import VelaFitRepository

logger = logging.getLogger(__name__)


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


# Backward-compatible module exports (tests / evals / old imports use these names).
_compute_targets = compute_targets
_infer_meal_type = infer_meal_type
_estimate_workout_kcal = estimate_workout_kcal
_parse_vision_analysis = parse_vision_analysis


class AgentService:
    """Compatibility facade only. The turn engine is AgentRuntime (one code path)."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = VelaFitRepository(db)

    def _runtime(self) -> AgentRuntime:
        # Pass a bound method so existing monkeypatch hooks on AgentService still work.
        return AgentRuntime(self.db, image_analyzer=self._analyze_image_for_agent)

    async def chat(
        self,
        user_id: str,
        message: str,
        *,
        image: str | None = None,
        session_id: str | None = None,
        selected_date: str | None = None,
        mode: str = "chat",
        request_id: str | None = None,
    ) -> dict[str, Any]:
        request = AgentTurnRequest(
            user_id=user_id,
            message=message,
            session_id=session_id,
            image=image,
            selected_date=selected_date,
            mode=mode,
            request_id=request_id,
        )
        return await self._runtime().run(request)

    async def chat_stream(
        self,
        user_id: str,
        message: str,
        *,
        image: str | None = None,
        session_id: str | None = None,
        selected_date: str | None = None,
        mode: str = "chat",
        request_id: str | None = None,
    ) -> AsyncIterator[str]:
        """SSE adapter around the SAME AgentRuntime turn path as chat()."""
        request = AgentTurnRequest(
            user_id=user_id,
            message=message,
            session_id=session_id,
            image=image,
            selected_date=selected_date,
            mode=mode,
            request_id=request_id,
        )
        runtime = self._runtime()
        queue: asyncio.Queue[tuple[str, Any]] = asyncio.Queue()

        async def emit(event) -> None:
            await queue.put(("event", event))

        async def worker() -> None:
            try:
                result = await runtime.run(request, emit=emit)
                await queue.put(("result", result))
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.exception("Agent stream turn failed")
                try:
                    await self.db.rollback()
                except Exception:
                    logger.exception("Agent stream rollback failed")
                await queue.put(("error", exc))
            finally:
                await queue.put(("end", None))

        task = asyncio.create_task(worker())
        result: dict[str, Any] | None = None
        failure: Exception | None = None
        try:
            while True:
                kind, payload = await queue.get()
                if kind == "end":
                    break
                if kind == "event":
                    yield _sse(payload.type, payload.data)
                elif kind == "result":
                    result = payload
                elif kind == "error":
                    failure = payload
            await task
            if failure is not None:
                if isinstance(failure, AgentRequestConflict):
                    yield _sse("error", {"code": "request_conflict", "message": str(failure)})
                else:
                    yield _sse("error", {"code": "agent_error", "message": "本轮处理失败，未提交任何变更，请重试。"})
                return
            if result is None:
                yield _sse("error", {"code": "empty_result", "message": "本轮没有返回结果，请重试。"})
                return
            if result.get("replayed"):
                yield _sse("status", {"stage": "replay", "text": "已恢复该请求上一次的成功结果"})
            reply = str(result.get("reply") or "")
            for offset in range(0, len(reply), 12):
                yield _sse("delta", {"text": reply[offset : offset + 12]})
                await asyncio.sleep(0)
            yield _sse("done", result)
        finally:
            if not task.done():
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)

    # ----- Legacy private hooks retained for existing tests / callers -----

    async def _execute_tool(
        self,
        user_id: str,
        default_date: str,
        name: str,
        args: dict[str, Any],
        actions_out: list[dict[str, Any]],
        state_patch: dict[str, Any],
    ) -> dict[str, Any]:
        """Thin legacy shim around ToolExecutor (also used by the MCP server and tests)."""
        state = TurnState(user_id=user_id, date_str=normalize_date(default_date))
        context = AgentContextBuilder(self.repo)
        result = await ToolExecutor(self.db, self.repo, context).execute(state, name, args)
        actions_out.extend(state.actions)
        deep_merge(state_patch, state.state_patch)
        return result

    async def _analyze_image_for_agent(self, image_data_url: str, user_note: str) -> dict[str, Any]:
        return await VisionService().analyze(image_data_url, user_note)

    async def _build_user_context(self, user_id: str, date_str: str) -> dict[str, Any]:
        return await AgentContextBuilder(self.repo).build(user_id, normalize_date(date_str))

    async def _compute_progress_analytics(self, user_id: str, end_date: str, days: int = 14) -> dict[str, Any]:
        return await AgentContextBuilder(self.repo).progress(user_id, normalize_date(end_date), days)

    async def _auto_extract_memories(self, user_id: str, text: str) -> list[dict[str, str]]:
        return await MemoryService(self.repo).auto_extract(user_id, text)

    def _build_history_messages(self, rows: list[Any]) -> list[dict[str, str]]:
        return build_history_messages(rows)

    def _build_system_prompt(self, ctx: dict[str, Any]) -> str:
        return build_system_prompt(ctx)

    def _parse_local_foods(self, text: str) -> list[dict[str, Any]]:
        return parse_local_foods(text)


__all__ = [
    "AgentService",
    "OPENAI_TOOLS",
    "MAX_TOOL_ROUNDS",
    "INJURY_RISK_KEYWORDS",
    "_build_provider_tools",
    "_parse_vision_analysis",
    "_compute_targets",
    "_infer_meal_type",
    "_estimate_workout_kcal",
    "summarize_actions",
]
