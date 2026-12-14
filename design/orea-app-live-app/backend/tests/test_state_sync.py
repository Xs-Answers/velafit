"""Regression test: client-generated workout ids must not collide across users."""

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from backend.app.core.database import engine, init_db_schema
from backend.app.main import app


@pytest_asyncio.fixture(scope="module")
async def client():
    await init_db_schema()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    await engine.dispose()


async def _headers(client: AsyncClient, username: str) -> dict:
    res = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "password123", "nickname": username},
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['accessToken']}"}


@pytest.mark.asyncio
async def test_same_workout_id_in_two_users_state_sync(client: AsyncClient):
    ha = await _headers(client, "sync_collision_a")
    hb = await _headers(client, "sync_collision_b")
    workout = {
        "id": "client_generated_same_id",
        "date": "2026-12-14",
        "title": "户外跑步",
        "kind": "cardio",
        "durationMin": 30,
        "completedSets": 1,
        "totalVolumeKg": 0,
        "kcal": 300,
        "intensity": 3,
    }
    state = {
        "profile": {"currentWeightKg": 70},
        "metricsByDate": {},
        "mealsByDate": {},
        "workoutLogs": [workout],
    }
    for headers in (ha, hb):
        res = await client.put("/api/v1/state", headers=headers, json={"state": state})
        assert res.status_code == 200, res.text
        logs = (await client.get("/api/v1/state", headers=headers)).json()["state"]["workoutLogs"]
        assert len(logs) == 1
        assert logs[0]["title"] == "户外跑步"
