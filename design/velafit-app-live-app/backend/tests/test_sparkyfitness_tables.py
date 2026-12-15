"""Tests for SparkyFitness-derived tables (goal history + external providers)."""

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


async def _register(client: AsyncClient, username: str) -> dict:
    res = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "password123", "nickname": username},
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['accessToken']}"}


@pytest.mark.asyncio
async def test_goal_history_upsert_list_and_user_isolation(client: AsyncClient):
    ha = await _register(client, "sparky_goals_a")
    hb = await _register(client, "sparky_goals_b")

    body = {
        "effectiveDate": "2026-12-01",
        "kcalLimit": 1850,
        "carbG": 180,
        "proteinG": 130,
        "fatG": 55,
        "stepsGoal": 9000,
        "waterMlGoal": 2200,
    }
    res = await client.put("/api/v1/goal-history", headers=ha, json=body)
    assert res.status_code == 200, res.text
    item = res.json()["item"]
    assert item["effectiveDate"] == "2026-12-01"
    assert item["kcalLimit"] == 1850
    assert item["stepsGoal"] == 9000

    # Same date upserts instead of duplicating
    res = await client.put(
        "/api/v1/goal-history",
        headers=ha,
        json={**body, "kcalLimit": 1900, "proteinG": 140},
    )
    assert res.status_code == 200, res.text
    assert res.json()["item"]["kcalLimit"] == 1900

    items_a = (await client.get("/api/v1/goal-history", headers=ha)).json()["items"]
    assert len(items_a) == 1
    assert items_a[0]["kcalLimit"] == 1900
    assert items_a[0]["proteinG"] == 140

    assert (await client.get("/api/v1/goal-history", headers=hb)).json()["items"] == []


@pytest.mark.asyncio
async def test_external_provider_upsert_list_and_user_isolation(client: AsyncClient):
    ha = await _register(client, "sparky_provider_a")
    hb = await _register(client, "sparky_provider_b")

    res = await client.put(
        "/api/v1/external-providers/Garmin",
        headers=ha,
        json={
            "isEnabled": True,
            "syncCursor": {"cursor": "sync-0001", "page": 2},
            "lastSyncedAt": "2026-12-14T08:00:00Z",
        },
    )
    assert res.status_code == 200, res.text
    item = res.json()["item"]
    assert item["provider"] == "garmin"
    assert item["isEnabled"] is True
    assert item["syncCursor"] == {"cursor": "sync-0001", "page": 2}
    assert item["lastSyncedAt"].startswith("2026-12-14T08:00:00")

    # Same provider upserts (update cursor & disable)
    res = await client.put(
        "/api/v1/external-providers/garmin",
        headers=ha,
        json={"isEnabled": False, "syncCursor": {"cursor": "sync-0002"}},
    )
    assert res.status_code == 200, res.text
    items_a = (await client.get("/api/v1/external-providers", headers=ha)).json()["items"]
    assert len(items_a) == 1
    assert items_a[0]["isEnabled"] is False
    assert items_a[0]["syncCursor"] == {"cursor": "sync-0002"}

    assert (await client.get("/api/v1/external-providers", headers=hb)).json()["items"] == []

    bad = await client.put(
        "/api/v1/external-providers/invalid provider",
        headers=ha,
        json={"isEnabled": True, "syncCursor": {}},
    )
    assert bad.status_code in (400, 404)
