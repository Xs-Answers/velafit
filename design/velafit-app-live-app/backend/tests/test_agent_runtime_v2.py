"""Architecture regression tests for the v2 Agent runtime."""

import json
import uuid

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select

from backend.app.agent.contracts import AgentTurnRequest, TurnState
from backend.app.agent.context import AgentContextBuilder
from backend.app.agent.fallback import LocalIntentEngine
from backend.app.agent.memory import extract_memory_candidates
from backend.app.agent.provider import LLMProviderError
from backend.app.agent.runtime import AgentRuntime
from backend.app.agent.schemas import OPENAI_TOOLS, _build_provider_tools
from backend.app.agent.tool_executor import ToolExecutor
from backend.app.core.database import AsyncSessionLocal, engine, init_db_schema
from backend.app.main import app
from backend.app.models.entities import AgentTurn, WorkoutPlan
from backend.app.repositories.velafit_repo import VelaFitRepository
from backend.app.services.agent_service import AgentService


def uid(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


@pytest_asyncio.fixture(scope="module")
async def client():
    await init_db_schema()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


def test_tool_definitions_are_single_source_and_strict_schema_is_complete():
    names = [t["function"]["name"] for t in OPENAI_TOOLS]
    assert len(names) == 11
    assert {"log_meal", "update_meal", "update_daily_goals", "get_progress_analytics"} <= set(names)
    strict = _build_provider_tools(strict_mode=True)
    assert all(tool["function"].get("strict") is True for tool in strict)
    meal = next(t for t in strict if t["function"]["name"] == "log_meal")
    params = meal["function"]["parameters"]
    assert params["additionalProperties"] is False
    assert set(params["required"]) == set(params["properties"].keys())


@pytest.mark.asyncio
async def test_invalid_tool_arguments_are_rejected_before_any_business_handler():
    user = uid("validation")
    async with AsyncSessionLocal() as db:
        repo = VelaFitRepository(db)
        await repo.ensure_user_exists(user)
        svc = AgentService(db)
        actions: list = []
        patch: dict = {}
        unknown = await svc._execute_tool(user, "2026-12-15", "drop_database", {}, actions, patch)
        assert unknown["ok"] is False and "Unknown tool" in unknown["error"]
        bad_weight = await svc._execute_tool(
            user,
            "2026-12-15",
            "log_daily_metrics",
            {"weight_kg": 999},
            actions,
            patch,
        )
        assert bad_weight["ok"] is False
        assert bad_weight.get("guardrailBlocked") is True
        assert actions == [] and patch == {}
        rows = await repo.get_metrics_in_range(user, "2026-12-15", "2026-12-15")
        assert rows == []


@pytest.mark.asyncio
async def test_duplicate_write_tool_call_is_deduplicated_within_one_turn():
    user = uid("dedupe")
    async with AsyncSessionLocal() as db:
        repo = VelaFitRepository(db)
        await repo.ensure_user_exists(user)
        context = AgentContextBuilder(repo)
        state = TurnState(user_id=user, date_str="2026-12-15")
        executor = ToolExecutor(db, repo, context)
        args = {"date": "2026-12-15", "meal_type": "午餐", "items": [{"name": "鸡胸肉", "grams": 100}]}
        first = await executor.execute(state, "log_meal", args)
        second = await executor.execute(state, "log_meal", args)
        assert first["ok"] is True and second["ok"] is True
        assert second.get("deduplicated") is True
        assert len(state.actions) == 1
        assert sum(1 for c in state.tool_calls if c["name"] == "log_meal") == 2
        assert state.tool_calls[-1].get("deduplicated") is True
        meals = await repo.get_meals_by_date(user, "2026-12-15")
        assert len(meals) == 1 and len(meals[0].items) == 1


@pytest.mark.asyncio
async def test_request_id_makes_http_retry_idempotent_and_conflicting_reuse_is_409(client: AsyncClient):
    username = uid("reqid")
    reg = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "password123", "nickname": username},
    )
    assert reg.status_code == 200, reg.text
    headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}
    request_id = f"req_{uuid.uuid4().hex[:20]}"
    body = {
        "message": "中午吃了100g鸡胸肉",
        "selectedDate": "2026-12-15",
        "requestId": request_id,
    }
    first = await client.post("/api/v1/agent/chat", headers=headers, json=body)
    assert first.status_code == 200, first.text
    first_data = first.json()
    assert first_data["replayed"] is False
    assert any(a["type"] == "MEAL_LOGGED" for a in first_data["actions"])

    retry = await client.post("/api/v1/agent/chat", headers=headers, json=body)
    assert retry.status_code == 200, retry.text
    second_data = retry.json()
    assert second_data["replayed"] is True
    assert second_data["sessionId"] == first_data["sessionId"]
    assert second_data["actions"] == first_data["actions"]
    plogs = (await client.get("/api/v1/plogs?date=2026-12-15", headers=headers)).json()["items"]
    assert sum(len(p["items"]) for p in plogs) == 1

    conflict = await client.post(
        "/api/v1/agent/chat",
        headers=headers,
        json={**body, "message": "中午吃了200g鸡胸肉"},
    )
    assert conflict.status_code == 409
    async with AsyncSessionLocal() as db:
        count = await db.scalar(select(func.count()).select_from(AgentTurn).where(AgentTurn.request_id == request_id))
        assert count == 1


@pytest.mark.asyncio
async def test_provider_failure_after_write_never_replays_local_fallback(monkeypatch):
    user = uid("recovery")
    async with AsyncSessionLocal() as db:
        await VelaFitRepository(db).ensure_user_exists(user)

        class FailingAfterWriteProvider:
            def __init__(self):
                self.calls = 0

            async def complete(self, messages, tools_payload):
                self.calls += 1
                if self.calls == 1:
                    tool_call = {
                        "id": "call_0",
                        "type": "function",
                        "function": {
                            "name": "log_meal",
                            "arguments": json.dumps(
                                {"date": "2026-12-15", "meal_type": "午餐", "items": [{"name": "鸡胸肉", "grams": 100}]},
                                ensure_ascii=False,
                            ),
                        },
                    }
                    return {"role": "assistant", "content": "", "tool_calls": [tool_call]}, "fake-model"
                raise LLMProviderError("upstream died after the write")

        async def forbidden_fallback(self, *args, **kwargs):
            raise AssertionError("local NLU fallback must not replay a write-capable turn")

        monkeypatch.setattr(LocalIntentEngine, "reply", forbidden_fallback)
        provider = FailingAfterWriteProvider()
        runtime = AgentRuntime(db, provider=provider)
        result = await runtime.run(AgentTurnRequest(
            user_id=user,
            message="中午吃了100g鸡胸肉",
            selected_date="2026-12-15",
            request_id=f"req_{uuid.uuid4().hex[:18]}",
        ))
        assert result["provider"] == "local-recovery"
        assert len(result["actions"]) == 1
        assert provider.calls == 2
        meals = await VelaFitRepository(db).get_meals_by_date(user, "2026-12-15")
        assert len(meals) == 1 and len(meals[0].items) == 1
        saved = await db.scalar(select(func.count()).select_from(AgentTurn).where(AgentTurn.user_id == user))
        assert saved == 1


@pytest.mark.asyncio
async def test_provider_failure_before_any_mutation_can_safely_use_local_fallback():
    user = uid("prefail")
    async with AsyncSessionLocal() as db:
        await VelaFitRepository(db).ensure_user_exists(user)

        class FailingEarlyProvider:
            async def complete(self, messages, tools_payload):
                raise LLMProviderError("provider unavailable")

        runtime = AgentRuntime(db, provider=FailingEarlyProvider())
        result = await runtime.run(AgentTurnRequest(
            user_id=user,
            message="中午吃了100g鸡胸肉",
            selected_date="2026-12-15",
            request_id=f"req_{uuid.uuid4().hex[:18]}",
        ))
        assert result["provider"] == "local-coach"
        assert any(a["type"] == "MEAL_LOGGED" for a in result["actions"])
        meals = await VelaFitRepository(db).get_meals_by_date(user, "2026-12-15")
        assert len(meals) == 1 and len(meals[0].items) == 1


@pytest.mark.asyncio
async def test_plan_preview_is_not_persisted_until_explicitly_saved():
    user = uid("planpreview")
    async with AsyncSessionLocal() as db:
        await VelaFitRepository(db).ensure_user_exists(user)
        svc = AgentService(db)
        actions: list = []
        patch: dict = {}
        preview = await svc._execute_tool(
            user,
            "2026-12-15",
            "generate_workout_plan",
            {"goal": "7日减脂", "days_per_week": 4, "minutes_per_day": 30, "save_immediately": False},
            actions,
            patch,
        )
        assert preview["ok"] is True and preview["applied"] is False
        count = await db.scalar(select(func.count()).select_from(WorkoutPlan).where(WorkoutPlan.user_id == user))
        assert count == 0
        assert "plan" not in patch
        apply = await svc._execute_tool(
            user,
            "2026-12-15",
            "generate_workout_plan",
            {"goal": "7日减脂", "days_per_week": 4, "minutes_per_day": 30, "save_immediately": True},
            actions,
            patch,
        )
        assert apply["applied"] is True and apply["plan"]["id"]
        count = await db.scalar(select(func.count()).select_from(WorkoutPlan).where(WorkoutPlan.user_id == user))
        assert count == 1
        plan = await VelaFitRepository(db).get_active_plan(user)
        assert plan is not None


def test_memory_heuristics_do_not_store_questions_negations_or_hypotheticals():
    assert extract_memory_candidates("我膝盖没有疼，也没有乳糖不耐吗？") == []
    assert extract_memory_candidates("如果我对鸡蛋过敏怎么办") == []
    explicit = extract_memory_candidates("我对海鲜过敏，也不吃香菜")
    keys = {(c["category"], c["key"]) for c in explicit}
    assert ("allergy", "seafood_allergy") in keys
    assert ("preference", "no_cilantro") in keys


@pytest.mark.asyncio
async def test_sse_adapter_uses_the_same_turn_engine_and_emits_final_result():
    user = uid("sse")
    async with AsyncSessionLocal() as db:
        await VelaFitRepository(db).ensure_user_exists(user)
        request_id = f"req_{uuid.uuid4().hex[:18]}"
        chunks = []
        async for chunk in AgentService(db).chat_stream(
            user_id=user,
            message="中午吃了100g鸡胸肉",
            selected_date="2026-12-15",
            request_id=request_id,
        ):
            chunks.append(chunk)
        assert all(c.startswith("event: ") for c in chunks)
        events = [c.split("\n", 1)[0].removeprefix("event: ") for c in chunks]
        assert "status" in events and "tool" in events and "done" in events
        done_raw = next(c for c in chunks if c.startswith("event: done"))
        done = json.loads(done_raw.split("data: ", 1)[1].strip())
        assert done["ok"] is True and done["requestId"] == request_id
        assert any(a["type"] == "MEAL_LOGGED" for a in done["actions"])
        meals = await VelaFitRepository(db).get_meals_by_date(user, "2026-12-15")
        assert len(meals) == 1 and len(meals[0].items) == 1


@pytest.mark.asyncio
async def test_stream_http_endpoint_returns_sse_done_end_to_end(client: AsyncClient):
    username = uid("ssehttp")
    reg = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "password123", "nickname": username},
    )
    assert reg.status_code == 200, reg.text
    headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}
    request_id = f"req_{uuid.uuid4().hex[:20]}"
    res = await client.post(
        "/api/v1/agent/chat/stream",
        headers=headers,
        json={"message": "中午吃了100g鸡胸肉", "selectedDate": "2026-12-15", "requestId": request_id},
    )
    assert res.status_code == 200, res.text
    assert res.headers["content-type"].startswith("text/event-stream")
    assert "event: status" in res.text
    assert "event: tool" in res.text
    assert "event: delta" in res.text
    assert "event: done" in res.text
    done_line = next(line for line in res.text.splitlines() if line.startswith("event: done"))
    idx = res.text.index(done_line) + len(done_line) + 1
    assert res.text[idx : idx + len("data: ")] == "data: "
    done = json.loads(res.text[idx + len("data: ") :].split("\n", 1)[0])
    assert done["requestId"] == request_id
    assert any(a["type"] == "MEAL_LOGGED" for a in done["actions"])
