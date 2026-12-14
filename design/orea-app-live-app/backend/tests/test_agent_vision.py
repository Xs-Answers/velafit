"""Vision pipeline tests: image parsing, config and Agent image -> meal flow."""

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from backend.app.core.config import get_settings
from backend.app.core.database import engine, init_db_schema
from backend.app.main import app
from backend.app.services.agent_service import AgentService, _parse_vision_analysis


@pytest_asyncio.fixture(scope="module")
async def client():
    await init_db_schema()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    await engine.dispose()


def test_effective_vision_model_property():
    settings = get_settings()
    assert settings.effective_vision_model
    assert settings.effective_vision_model == settings.openai_vision_model


def test_parse_vision_analysis_handles_code_fence_and_non_food():
    raw = """```json
    {
      "is_food": true,
      "dish": "日式便当",
      "description": "橙色分格便当盒，含米饭、西兰花、煎肉饼",
      "items": [
        {"name": "米饭", "grams": 100},
        {"name": "西兰花", "grams": 30},
        {"name": "煎肉饼", "grams": "50"}
      ],
      "confidence": 0.93
    }
    ```"""
    parsed = _parse_vision_analysis(raw)
    assert parsed is not None
    assert parsed["is_food"] is True
    assert parsed["dish"] == "日式便当"
    assert parsed["items"] == [
        {"name": "米饭", "grams": 100.0},
        {"name": "西兰花", "grams": 30.0},
        {"name": "煎肉饼", "grams": 50.0},
    ]

    non_food = _parse_vision_analysis('{"is_food": false, "dish": "", "description": "一张风景照", "items": []}')
    assert non_food is not None
    assert non_food["is_food"] is False
    assert non_food["items"] == []
    assert non_food["description"] == "一张风景照"


@pytest.mark.asyncio
async def test_agent_image_analysis_logs_meal_and_followup_context(client: AsyncClient, monkeypatch):
    async def fake_analyze(self, image_data_url: str, user_note: str):
        assert image_data_url.startswith("data:image/png;base64,")
        return {
            "ok": True,
            "model": "qwen3-vl-plus",
            "is_food": True,
            "dish": "日式便当",
            "description": "含米饭、西兰花与煎肉饼的便当",
            "items": [{"name": "米饭", "grams": 100}, {"name": "鸡胸肉", "grams": 100}],
            "confidence": 0.92,
        }

    monkeypatch.setattr(AgentService, "_analyze_image_for_agent", fake_analyze)

    reg = await client.post(
        "/api/v1/auth/register",
        json={"username": "vision_tester", "password": "password123", "nickname": "VisionTester"},
    )
    assert reg.status_code == 200, reg.text
    headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}

    res = await client.post(
        "/api/v1/agent/chat",
        headers=headers,
        json={
            "message": "帮我看看这张图片",
            "image": "data:image/png;base64,iVBORw0KGgo=",
            "selectedDate": "2026-12-14",
        },
    )
    assert res.status_code == 200, res.text
    data = res.json()
    tool_names = [t["name"] for t in data["toolCalls"]]
    assert "vision_analyze_image" in tool_names
    assert "vision_recognize_and_log_meal" in tool_names
    meal_actions = [a for a in data["actions"] if a["type"] == "MEAL_LOGGED"]
    assert len(meal_actions) == 1
    action = meal_actions[0]
    assert action["dish"] == "日式便当"
    assert {i["name"] for i in action["addedItems"]} == {"米饭", "鸡胸肉"}
    assert action["addedKcal"] > 0

    plogs = (await client.get("/api/v1/plogs?date=2026-12-14", headers=headers)).json()["items"]
    assert len(plogs) == 1
