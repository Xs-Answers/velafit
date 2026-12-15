"""Tests for Agent session memory, history enrichment and meal correction."""

from types import SimpleNamespace

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from backend.app.core.database import AsyncSessionLocal, engine, init_db_schema
from backend.app.main import app
from backend.app.repositories.velafit_repo import VelaFitRepository
from backend.app.services.agent_service import AgentService, OPENAI_TOOLS


@pytest_asyncio.fixture(scope="module")
async def client():
    await init_db_schema()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    await engine.dispose()


async def _register(client: AsyncClient, username: str) -> tuple[str, dict]:
    res = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "password123", "nickname": username},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    return body["user"]["id"], {"Authorization": f"Bearer {body['accessToken']}"}


def test_update_meal_tool_is_registered():
    names = [t["function"]["name"] for t in OPENAI_TOOLS]
    assert "update_meal" in names
    assert len(names) == 11


@pytest.mark.asyncio
async def test_session_messages_returns_latest_window_in_chronological_order():
    await init_db_schema()
    async with AsyncSessionLocal() as db:
        repo = VelaFitRepository(db)
        uid = "memory_history_user"
        await repo.ensure_user_exists(uid)
        session = await repo.get_or_create_agent_session(uid, None, "memory test")
        for i in range(1, 26):
            role = "user" if i % 2 else "assistant"
            await repo.append_agent_message(session.id, uid, role, f"message-{i:02d}")
        await db.commit()

    async with AsyncSessionLocal() as db:
        rows = await VelaFitRepository(db).get_session_messages(uid, session.id, limit=10)
        assert len(rows) == 10
        assert [r.content for r in rows] == [f"message-{i:02d}" for i in range(16, 26)]


def test_history_enrichment_includes_previous_meal_actions():
    rows = [
        SimpleNamespace(role="user", content="帮我识别这张餐食图片并记入饮食", actions_json=[]),
        SimpleNamespace(
            role="assistant",
            content="已经帮你记入晚餐。",
            actions_json=[
                {
                    "type": "MEAL_LOGGED",
                    "mealType": "晚餐",
                    "dish": "红烧肉盖饭配煎蛋",
                    "addedItems": [
                        {"name": "红烧肉", "portion_g": 180, "kcal": 648},
                        {"name": "杂粮米饭", "portion_g": 120, "kcal": 150},
                    ],
                    "addedKcal": 896,
                }
            ],
        ),
    ]
    history = AgentService.__new__(AgentService)._build_history_messages(rows)
    assert history[0]["role"] == "user"
    assert history[1]["role"] == "assistant"
    assert "[历史操作摘要" in history[1]["content"]
    assert "红烧肉 180g/648kcal" in history[1]["content"]
    assert "红烧肉盖饭配煎蛋" in history[1]["content"]


@pytest.mark.asyncio
async def test_update_meal_replaces_previous_items(client: AsyncClient):
    uid, headers = await _register(client, "memory_update_user")
    log_res = await client.post(
        "/api/v1/plogs",
        headers=headers,
        json={
            "date": "2026-12-14",
            "mealType": "晚餐",
            "dish": "红烧肉盖饭配煎蛋",
            "items": [
                {"name": "红烧肉", "portion_g": 180, "kcal": 648, "carb": 10, "protein": 25, "fat": 60},
                {"name": "杂粮米饭", "portion_g": 120, "kcal": 150, "carb": 30, "protein": 4, "fat": 1},
                {"name": "煎蛋", "portion_g": 50, "kcal": 98, "carb": 1, "protein": 7, "fat": 7},
            ],
        },
    )
    assert log_res.status_code == 200, log_res.text

    async with AsyncSessionLocal() as db:
        svc = AgentService(db)
        actions: list = []
        patch: dict = {}
        result = await svc._execute_tool(
            uid,
            "2026-12-14",
            "update_meal",
            {
                "meal_type": "晚餐",
                "dish": "牛肉盖饭配煎蛋",
                "items": [
                    {"name": "牛肉", "grams": 180},
                    {"name": "杂粮米饭", "grams": 120},
                    {"name": "煎蛋", "grams": 50},
                ],
            },
            actions,
            patch,
        )
        assert result["ok"] is True
        updated = result["updated"]
        assert updated["type"] == "MEAL_UPDATED"
        assert updated["dish"] == "牛肉盖饭配煎蛋"
        assert "红烧肉" in [i["name"] for i in updated["previousItems"]]
        assert [i["name"] for i in updated["addedItems"]] == ["牛肉", "杂粮米饭", "煎蛋"]
        await db.commit()

    plogs = (await client.get("/api/v1/plogs?date=2026-12-14", headers=headers)).json()["items"]
    assert len(plogs) == 1
    names = [i["name"] for i in plogs[0]["items"]]
    assert names == ["牛肉", "杂粮米饭", "煎蛋"]
    assert "红烧肉" not in names
