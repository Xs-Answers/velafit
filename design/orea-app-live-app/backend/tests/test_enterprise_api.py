import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

# DATABASE_URL / AI keys / auth flags are isolated session-wide in conftest.py
# before any app module (and its module-level engine) is imported.
from backend.app.core.database import engine, init_db_schema
from backend.app.main import app


@pytest_asyncio.fixture(scope="module")
async def client():
    await init_db_schema()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    await engine.dispose()


@pytest.mark.asyncio
async def test_health_endpoint(client: AsyncClient):
    res = await client.get("/api/v1/health")
    assert res.status_code == 200
    data = res.json()
    assert data["ok"] is True
    assert data["service"] == "velafit-enterprise-fastapi"
    assert "X-Request-ID" in res.headers


@pytest.mark.asyncio
async def test_dual_jwt_register_refresh_and_user_isolation(client: AsyncClient):
    # Register User A
    r1 = await client.post(
        "/api/v1/auth/register",
        json={"username": "alice_fit", "password": "password123", "nickname": "Alice"},
    )
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["ok"] is True
    assert d1["accessToken"] and d1["refreshToken"]
    headers_a = {"Authorization": f"Bearer {d1['accessToken']}"}

    # Register User B
    r2 = await client.post(
        "/api/v1/auth/register",
        json={"username": "bob_fit", "password": "password123", "nickname": "Bob"},
    )
    assert r2.status_code == 200
    headers_b = {"Authorization": f"Bearer {r2.json()['accessToken']}"}

    # Refresh token rotation for Alice
    ref = await client.post("/api/v1/auth/refresh", json={"refreshToken": d1["refreshToken"]})
    assert ref.status_code == 200
    new_refresh = ref.json()["refreshToken"]
    assert new_refresh != d1["refreshToken"]

    # Reuse of old refresh token must fail (rotation security)
    reuse = await client.post("/api/v1/auth/refresh", json={"refreshToken": d1["refreshToken"]})
    assert reuse.status_code == 401

    # Alice logs meal via Agent; Bob must NOT see Alice's meal
    chat_a = await client.post(
        "/api/v1/agent/chat",
        headers=headers_a,
        json={"message": "中午吃了1碗牛肉面和2个水煮蛋", "selectedDate": "2026-12-13"},
    )
    assert chat_a.status_code == 200
    body_a = chat_a.json()
    assert body_a["ok"] is True
    assert any(a["type"] == "MEAL_LOGGED" for a in body_a["actions"])

    plogs_a = (await client.get("/api/v1/plogs?date=2026-12-13", headers=headers_a)).json()["items"]
    plogs_b = (await client.get("/api/v1/plogs?date=2026-12-13", headers=headers_b)).json()["items"]
    assert len(plogs_a) == 1
    assert len(plogs_b) == 0


@pytest.mark.asyncio
async def test_wechat_oauth_login_and_guest_bind(client: AsyncClient):
    # Get OAuth config with CSRF state
    cfg = (await client.get("/api/v1/auth/wechat/config?scene=web")).json()
    assert cfg["ok"] is True
    assert cfg["state"]

    # Mock WeChat login
    wx = await client.post(
        "/api/v1/auth/wechat/login",
        json={"code": "mock_code_wx_001", "state": cfg["state"], "scene": "mock", "mockNickname": "微信健身达人"},
    )
    assert wx.status_code == 200
    wx_data = wx.json()
    assert wx_data["user"]["wechatBound"] is True
    assert wx_data["user"]["nickname"] == "微信健身达人"

    # Guest login -> upgrade/bind WeChat preserving user_id
    guest = (await client.post("/api/v1/auth/guest", json={"deviceId": "dev_test_01"})).json()
    guest_uid = guest["user"]["id"]
    cfg2 = (await client.get("/api/v1/auth/wechat/config?scene=app")).json()
    bound = await client.post(
        "/api/v1/auth/wechat/bind",
        headers={"Authorization": f"Bearer {guest['accessToken']}"},
        json={"code": "mock_code_wx_bind_002", "state": cfg2["state"], "scene": "mock"},
    )
    assert bound.status_code == 200
    assert bound.json()["user"]["id"] == guest_uid
    assert bound.json()["user"]["isGuest"] is False
    assert bound.json()["user"]["wechatBound"] is True


@pytest.mark.asyncio
async def test_agent_three_core_one_sentence_flows(client: AsyncClient):
    r = await client.post(
        "/api/v1/auth/register",
        json={"username": "agent_tester", "password": "password123", "nickname": "AgentTester"},
    )
    headers = {"Authorization": f"Bearer {r.json()['accessToken']}"}

    # 1. One sentence -> generate workout plan
    p_res = await client.post(
        "/api/v1/agent/chat",
        headers=headers,
        json={"message": "帮我定制7日减脂计划，每天30分钟", "selectedDate": "2026-12-13"},
    )
    assert p_res.status_code == 200
    p_data = p_res.json()
    plan_action = next((a for a in p_data["actions"] if a["type"] == "PLAN_GENERATED"), None)
    assert plan_action is not None
    assert len(plan_action["plan"]["days"]) == 7

    # Apply the generated plan
    apply_res = await client.post(
        "/api/v1/agent/apply-plan",
        headers=headers,
        json={"plan": plan_action["plan"]},
    )
    assert apply_res.status_code == 200
    assert apply_res.json()["ok"] is True

    # 2. One sentence -> log daily metrics + workout
    m_res = await client.post(
        "/api/v1/agent/chat",
        headers=headers,
        json={
            "sessionId": p_data["sessionId"],
            "message": "今天体重67.2kg，喝了500ml水，昨晚睡了7.5小时，刚跑了5公里用了30分钟",
            "selectedDate": "2026-12-13",
        },
    )
    assert m_res.status_code == 200
    m_types = {a["type"] for a in m_res.json()["actions"]}
    assert "METRIC_UPDATED" in m_types
    assert "WORKOUT_LOGGED" in m_types

    # 3. Verify persisted session history & user state
    sessions = (await client.get("/api/v1/agent/sessions", headers=headers)).json()["sessions"]
    assert len(sessions) >= 1
    msgs = (
        await client.get(f"/api/v1/agent/sessions/{p_data['sessionId']}/messages", headers=headers)
    ).json()["messages"]
    assert len(msgs) == 4  # 2 user + 2 assistant

    st = (await client.get("/api/v1/state", headers=headers)).json()["state"]
    assert st["profile"]["currentWeightKg"] == 67.2
    assert st["metricsByDate"]["2026-12-13"]["waterMl"] == 500
    assert st["metricsByDate"]["2026-12-13"]["sleepMin"] == 450
    assert len(st["workoutLogs"]) == 1


@pytest.mark.asyncio
async def test_phone_sms_login_and_cooldown(client: AsyncClient):
    send = await client.post("/api/v1/auth/sms/send", json={"phone": "13800138000"})
    assert send.status_code == 200
    s_data = send.json()
    assert s_data["ok"] is True
    code = s_data["debugCode"]
    assert len(code) == 6

    # Cooldown must block immediate resend
    again = await client.post("/api/v1/auth/sms/send", json={"phone": "13800138000"})
    assert again.status_code == 429

    # Login with verified code
    login = await client.post("/api/v1/auth/sms/login", json={"phone": "13800138000", "code": code})
    assert login.status_code == 200
    l_data = login.json()
    assert l_data["ok"] is True
    assert l_data["user"]["phoneBound"] is True
    assert l_data["user"]["phone"] == "13800138000"
    assert l_data["refreshToken"]


@pytest.mark.asyncio
async def test_sliding_window_rate_limiter_headers(client: AsyncClient):
    from backend.app.core.redis import cache

    key = "unit_test_rl_scope"
    ok1, rem1, _ = await cache.check_rate_limit(key, limit=2, window_seconds=60)
    ok2, rem2, _ = await cache.check_rate_limit(key, limit=2, window_seconds=60)
    ok3, rem3, retry3 = await cache.check_rate_limit(key, limit=2, window_seconds=60)
    assert (ok1, rem1) == (True, 1)
    assert (ok2, rem2) == (True, 0)
    assert ok3 is False and rem3 == 0 and retry3 >= 1


@pytest.mark.asyncio
async def test_email_otp_guest_upgrade_and_device_management(client: AsyncClient):
    # 1. Start as guest and record a meal
    g = await client.post("/api/v1/auth/guest", json={"deviceId": "pixel9_demo", "deviceInfo": "Pixel 9"})
    assert g.status_code == 200
    g_data = g.json()
    guest_uid = g_data["user"]["id"]
    assert g_data["user"]["isGuest"] is True
    g_headers = {"Authorization": f"Bearer {g_data['accessToken']}"}

    # 2. Send Email OTP
    send_res = await client.post("/api/v1/auth/email/send", json={"email": "alice@velafit.app"})
    assert send_res.status_code == 200
    code = send_res.json()["debugCode"]
    assert len(code) == 6

    # 3. Seamless guest-to-formal upgrade via /email/bind (keeps exact same user UUID)
    bind_res = await client.post(
        "/api/v1/auth/email/bind",
        json={"email": "alice@velafit.app", "code": code, "deviceInfo": "Pixel 9 Upgraded"},
        headers=g_headers,
    )
    assert bind_res.status_code == 200
    b_data = bind_res.json()
    assert b_data["upgradedFromGuest"] is True
    assert b_data["user"]["id"] == guest_uid
    assert b_data["user"]["isGuest"] is False
    assert b_data["user"]["emailBound"] is True
    new_headers = {"Authorization": f"Bearer {b_data['accessToken']}"}

    # 4. List active devices & revoke one
    dev_res = await client.get("/api/v1/auth/devices", headers=new_headers)
    assert dev_res.status_code == 200
    devices = dev_res.json()["devices"]
    assert len(devices) >= 2

    target_id = devices[0]["id"]
    del_res = await client.delete(f"/api/v1/auth/devices/{target_id}", headers=new_headers)
    assert del_res.status_code == 200
    assert del_res.json()["revoked"] is True

    dev_res2 = await client.get("/api/v1/auth/devices", headers=new_headers)
    assert len(dev_res2.json()["devices"]) == len(devices) - 1
