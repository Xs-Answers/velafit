from __future__ import annotations

import copy
import hashlib
import json
import logging
import re
import time
import uuid
from typing import Any, Awaitable, Callable

from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import get_settings
from ..core.security import utcnow
from ..repositories.velafit_repo import VelaFitRepository
from .context import AgentContextBuilder, infer_meal_type, normalize_date
from .contracts import (
    AgentRequestConflict,
    AgentTurnRequest,
    EventSink,
    TurnEvent,
    TurnState,
)
from .fallback import LocalIntentEngine
from .memory import MemoryService
from .prompts import build_history_messages, build_system_prompt
from .provider import LLMProviderError, OpenAICompatibleClient
from .schemas import build_openai_tools
from .tool_executor import ToolExecutor
from .vision import VisionService

logger = logging.getLogger(__name__)
MAX_TOOL_ROUNDS = 5


def _clean_message(request: AgentTurnRequest) -> str:
    return request.message.strip() or ("帮我识别这张餐食图片并记入饮食" if request.image else "帮我看看今天的饮食和训练安排")


def _request_id(value: str | None) -> str:
    candidate = (value or "").strip()
    if not candidate:
        return f"srv_{uuid.uuid4().hex}"
    if not re.fullmatch(r"[A-Za-z0-9_-]{8,64}", candidate):
        raise ValueError("requestId 只能由 8~64 位字母、数字、下划线和连字符组成")
    return candidate


def _request_hash(request: AgentTurnRequest, clean_message: str, date_str: str) -> str:
    digest = hashlib.sha256()
    parts = [
        request.user_id,
        request.session_id or "",
        clean_message,
        date_str,
        request.mode,
    ]
    for part in parts:
        digest.update(part.encode("utf-8"))
        digest.update(b"\x00")
    if request.image:
        digest.update(hashlib.sha256(request.image.encode("utf-8")).digest())
    return digest.hexdigest()


def _looks_like_correction(text: str, ctx: dict[str, Any]) -> bool:
    return bool(ctx.get("todayMeals") and re.search(r"(这是|那是|其实是|应该是|不是|错了|搞错|识别错|更正|改成|记错)", text))


def summarize_actions(actions: list[dict[str, Any]]) -> str:
    """Deterministic factual summary used after model failure / loop exhaustion."""
    parts: list[str] = []
    for action in actions:
        action_type = action.get("type")
        if action_type == "MEAL_LOGGED":
            items = "、".join(
                f"{i.get('name')}{i.get('portion_g')}g" for i in (action.get("addedItems") or [])[:8]
            )
            parts.append(f"已记录{action.get('mealType', '')}：{items or '食物'}，约 {action.get('addedKcal', 0)} kcal")
        elif action_type == "MEAL_UPDATED":
            parts.append(f"已更正{action.get('mealType', '')}：{action.get('dish', '')}，约 {action.get('addedKcal', 0)} kcal")
        elif action_type == "METRIC_UPDATED":
            parts.append(str(action.get("summary") or action.get("title") or "指标已更新"))
        elif action_type == "WORKOUT_LOGGED":
            parts.append(f"已记录运动：{action.get('title', '')}，约 {action.get('kcal', 0)} kcal")
        elif action_type == "PLAN_GENERATED":
            parts.append(f"已生成训练计划《{action.get('title', '')}》" + ("并应用" if action.get("applied") else "，可预览后一键应用"))
    if not parts:
        return "本轮没有完成任何数据写入，请告诉我你想记录或调整什么。"
    return "已同步到你的数据：\n" + "\n".join(f"• {part}" for part in parts)


class AgentRuntime:
    """One turn engine used by /chat, /chat/stream, local evals and tests."""

    def __init__(
        self,
        db: AsyncSession,
        *,
        image_analyzer: Callable[[str, str], Awaitable[dict[str, Any]]] | None = None,
        provider: Any | None = None,
    ) -> None:
        self.db = db
        self.repo = VelaFitRepository(db)
        self.context = AgentContextBuilder(self.repo)
        self.memory = MemoryService(self.repo)
        self.executor = ToolExecutor(db, self.repo, self.context)
        self.local = LocalIntentEngine(self.executor, self.context)
        self.provider = provider or OpenAICompatibleClient()
        self._provider_injected = provider is not None
        self.vision = VisionService()
        self.image_analyzer = image_analyzer or self.vision.analyze

    async def run(self, request: AgentTurnRequest, emit: EventSink | None = None) -> dict[str, Any]:
        t0 = time.perf_counter()

        async def notify(event_type: str, data: dict[str, Any]) -> None:
            if emit is not None:
                await emit(TurnEvent(event_type, data))

        await notify("status", {"stage": "context", "text": "正在读取你的档案、长期记忆与历史趋势…"})
        clean_message = _clean_message(request)
        date_str = normalize_date(request.selected_date)
        request_id = _request_id(request.request_id)
        request_hash = _request_hash(request, clean_message, date_str)

        existing = await self.repo.get_agent_turn(request.user_id, request_id)
        if existing is not None:
            if existing.request_hash != request_hash:
                raise AgentRequestConflict("requestId 已用于另一条不同的请求")
            replayed = copy.deepcopy(existing.response_json or {})
            replayed["replayed"] = True
            return replayed

        session = await self.repo.get_or_create_agent_session(request.user_id, request.session_id, clean_message)
        await self.repo.create_agent_turn(
            request.user_id, session.id, request_id, request_hash
        )

        prior_rows = await self.repo.get_session_messages(request.user_id, session.id, limit=30)
        history = build_history_messages(prior_rows)
        await self.repo.append_agent_message(session.id, request.user_id, "user", clean_message)
        await self.memory.auto_extract(request.user_id, clean_message)

        state = TurnState(user_id=request.user_id, date_str=date_str)
        effective_message = clean_message
        if request.image:
            await notify("status", {"stage": "vision", "text": "正在调用视觉模型识别餐食并查表算热量…"})
            effective_message = await self._ingest_image(state, request.image, clean_message)

        ctx = await self.context.build(request.user_id, date_str)
        await notify("status", {"stage": "reasoning", "text": "正在调度 VelaFit 确定性工具与安全护栏…"})
        system_prompt = build_system_prompt(ctx)
        force_tool = "update_meal" if _looks_like_correction(clean_message, ctx) else None
        provider_name = "local-coach"
        model = "velafit-local-intent"
        settings = get_settings()
        cloud_enabled = self._provider_injected or bool(settings.effective_agent_key)

        if cloud_enabled:
            try:
                reply, model = await self._run_cloud_loop(
                    state, system_prompt, history, effective_message, force_tool=force_tool
                )
                provider_name = "cloud-llm"
            except LLMProviderError as exc:
                # NEVER replay the user's turn through the regex fallback after a
                # write-capable tool has been attempted: that was a duplicate-write bug.
                logger.warning("Agent LLM failed (mutations attempted=%s): %s", state.attempted_mutations, exc)
                if state.attempted_mutations > 0:
                    reply = summarize_actions(state.actions)
                    provider_name = "local-recovery"
                    model = "action-summary"
                else:
                    reply = await self.local.reply(state, clean_message, request.mode)
                    provider_name = "local-coach"
                    model = "velafit-local-intent"
        else:
            before_actions = len(state.actions)
            reply = await self.local.reply(state, clean_message, request.mode)
            if request.image and state.actions and len(state.actions) == before_actions:
                reply = summarize_actions(state.actions)

        for record in state.tool_calls:
            await notify("tool", {
                "name": record.get("name"),
                "ok": bool(record.get("ok")),
                "deduplicated": bool(record.get("deduplicated")),
            })

        latency_ms = int((time.perf_counter() - t0) * 1000)
        await self.repo.append_agent_message(
            session.id,
            request.user_id,
            "assistant",
            reply,
            tool_calls=state.tool_calls,
            actions=state.actions,
            provider=provider_name,
            model=model,
            latency_ms=latency_ms,
        )
        suggested_plan = next((a["plan"] for a in state.actions if a.get("type") == "PLAN_GENERATED" and a.get("plan")), None)
        response: dict[str, Any] = {
            "ok": True,
            "sessionId": session.id,
            "reply": reply,
            "actions": state.actions,
            "statePatch": state.state_patch,
            "suggestedPlan": suggested_plan,
            "toolCalls": state.tool_calls,
            "provider": provider_name,
            "model": model,
            "latencyMs": latency_ms,
            "requestId": request_id,
            "replayed": False,
        }
        turn = await self.repo.get_agent_turn(request.user_id, request_id)
        if turn is not None:
            turn.response_json = response
            turn.completed_at = utcnow()
        await self.db.commit()
        return response

    async def _run_cloud_loop(
        self,
        state: TurnState,
        system_prompt: str,
        history: list[dict[str, str]],
        user_message: str,
        *,
        force_tool: str | None = None,
    ) -> tuple[str, str]:
        settings = get_settings()
        model = settings.effective_agent_model
        tools_payload = build_openai_tools(strict_mode=settings.use_deepseek_strict_tools)
        messages: list[dict[str, Any]] = [{"role": "system", "content": system_prompt}]
        messages.extend(history[-20:])
        messages.append({"role": "user", "content": user_message})
        force_retry_used = False
        for _round in range(MAX_TOOL_ROUNDS):
            message, model = await self.provider.complete(messages, tools_payload)
            tool_calls = message.get("tool_calls") or []
            if not tool_calls:
                if (
                    force_tool
                    and not force_retry_used
                    and not any(t.get("name") == force_tool for t in state.tool_calls)
                ):
                    assistant_entry: dict[str, Any] = {"role": "assistant", "content": message.get("content") or ""}
                    if message.get("reasoning_content") is not None:
                        assistant_entry["reasoning_content"] = message.get("reasoning_content")
                    messages.append(assistant_entry)
                    messages.append({
                        "role": "user",
                        "content": (
                            f"【系统校验】本轮用户是在纠正已有记录，但你尚未调用 `{force_tool}`。"
                            f"请立即调用 `{force_tool}` 完成更正（保留其余食材克数，只替换被指出的食物），"
                            "不要只在文字里声称已更正，然后再给出简体中文确认。"
                        ),
                    })
                    force_retry_used = True
                    continue
                return (message.get("content") or "").strip() or summarize_actions(state.actions), model

            assistant_message: dict[str, Any] = {
                "role": "assistant",
                "content": message.get("content") or "",
                "tool_calls": tool_calls,
            }
            if message.get("reasoning_content") is not None:
                assistant_message["reasoning_content"] = message.get("reasoning_content")
            messages.append(assistant_message)
            for tool_call in tool_calls:
                fn = tool_call.get("function") or {}
                fn_name = str(fn.get("name") or "")
                raw_arguments = fn.get("arguments") or "{}"
                try:
                    fn_args = json.loads(raw_arguments) if isinstance(raw_arguments, str) else raw_arguments
                    if not isinstance(fn_args, dict):
                        raise ValueError("arguments must be an object")
                except Exception as exc:
                    state.record_tool(fn_name, {}, False, error=f"invalid_json: {exc}")
                    result: dict[str, Any] = {"ok": False, "error": f"工具参数不是合法 JSON 对象：{exc}"}
                else:
                    result = await self.executor.execute(state, fn_name, fn_args)
                messages.append({
                    "role": "tool",
                    "tool_call_id": tool_call.get("id", ""),
                    "content": json.dumps(result, ensure_ascii=False),
                })
        return summarize_actions(state.actions), model

    async def _ingest_image(self, state: TurnState, image: str, clean_message: str) -> str:
        vision = await self.image_analyzer(image, clean_message)
        state.record_tool(
            "vision_analyze_image",
            {"model": vision.get("model") or get_settings().effective_vision_model},
            bool(vision.get("ok")),
            error=None if vision.get("ok") else str(vision.get("error") or "vision failed"),
        )
        if not vision.get("ok"):
            error_text = str(vision.get("error") or "视觉服务异常")[:180]
            return (
                f"{clean_message}\n[系统提示：图片识别失败（{error_text}）。请如实告知用户当前无法读取这张图片，"
                "建议重新上传清晰的餐食照片；不要假装看到了图片内容，也不要编造图片内容。]"
            )

        dish = str(vision.get("dish") or "").strip()
        description = str(vision.get("description") or "").strip()
        items = vision.get("items") or []
        if not items:
            return (
                f"{clean_message}\n[系统已完成图片理解：{description or dish or '未识别到食物'}。"
                "未识别到可记录的食物，请基于图片内容回答用户并给出后续建议；不要调用 log_meal，不要编造食物记录。]"
            )

        meal_type = infer_meal_type(clean_message)
        tool_args = {
            "date": state.date_str,
            "meal_type": meal_type,
            "items": items,
            "note": f"{clean_message[:80]} | {dish}" if dish else clean_message[:120],
        }
        result = await self.executor.execute(
            state, "log_meal", tool_args, audit_name="vision_recognize_and_log_meal"
        )
        if not result.get("ok"):
            return (
                f"{clean_message}\n[系统已识别图片中的食物（{dish or '图片餐食'}："
                f"{', '.join(str(i['name']) + str(i['grams']) + 'g' for i in items)}），"
                f"但写入饮食记录失败（{result.get('error', '未知错误')}）。请告知用户识别结果并解释入库失败。]"
            )

        logged = result["logged"]
        if state.actions and state.actions[-1].get("type") == "MEAL_LOGGED":
            state.actions[-1]["dish"] = dish
            state.actions[-1]["description"] = description
        logged_text = " + ".join(str(i["name"]) + str(i["portion_g"]) + "g" for i in logged["addedItems"])
        return (
            f"{clean_message}\n[系统已完成餐食图片视觉识别并按本地食物库入库{meal_type}："
            f"菜品「{dish or logged_text}」，{logged_text}，合计 {logged['addedKcal']} kcal，蛋白 {logged['addedProtein']}g。"
            + (f"图片描述：{description}。" if description else "")
            + "请基于这些真实数据生成后续内容（不要重复调用 log_meal）：① 这道餐食的简短营养点评；"
            "② 结合今日剩余热量与蛋白质缺口给出下一餐建议（可调用 get_user_context）；"
            "③ 2~3 条接下来可执行的行动建议（饮食/饮水/训练等），并引用关键数字。]"
        )
