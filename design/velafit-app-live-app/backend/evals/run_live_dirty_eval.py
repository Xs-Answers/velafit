"""Live end-to-end Qwen + dirty-data evaluation against a deployed VelaFit API.

It registers a throwaway account, probes the cloud model, verifies input
guardrails, seeds 60 days of 脏数据 via /api/v1/state, then asks the Agent to
analyse the window through get_progress_analytics. Run with:

    python -m backend.evals.run_live_dirty_eval \
        --base-url https://velafit-api-835458249533.asia-east1.run.app
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import uuid
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Dict, List, Tuple

import httpx


def build_dirty_state(end_day: date, days: int = 60) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    start = end_day - timedelta(days=days - 1)
    dates = [(start + timedelta(days=i)).isoformat() for i in range(days)]
    id_prefix = uuid.uuid4().hex[:8]
    metrics: Dict[str, Dict[str, Any]] = {}
    meals: Dict[str, List[Dict[str, Any]]] = {}
    workouts: List[Dict[str, Any]] = []

    weight_anom = {20: 680.0, 30: 100.0}
    steps_anom = {40: 150000}
    sleep_anom = {41: 1200}
    meal_anom = {15: 9800, 25: -350, 35: 700}

    for i, d in enumerate(dates):
        weight = weight_anom.get(i, round(80.0 - 0.06 * i, 2))
        metrics[d] = {
            "steps": steps_anom.get(i, 8000),
            "waterMl": 2000,
            "sleepMin": sleep_anom.get(i, 420),
            "weightKg": weight,
            "extraBurnKcal": 0,
        }
        kcal = meal_anom.get(i, 1800)
        meals[d] = [
            {
                "mealType": "午餐",
                "time": "12:00",
                "dish": "QA餐",
                "items": [
                    {
                        "name": "米饭",
                        "portion_g": 200,
                        "kcal": kcal,
                        "carb": 200,
                        "protein": 120,
                        "fat": 50,
                        "per100": {"kcal": round(kcal / 2, 1), "carb": 100, "protein": 60, "fat": 25},
                    }
                ],
                "note": "qa_dirty",
            }
        ]
        if i % 2 == 0:
            workouts.append(
                {
                    "id": f"qa_{id_prefix}_w_{i:03d}",
                    "date": d,
                    "weekdayLabel": "今天",
                    "title": "户外跑步",
                    "kind": "cardio",
                    "durationMin": 30,
                    "completedSets": 1,
                    "totalVolumeKg": 0,
                    "kcal": 300,
                    "intensity": 3,
                }
            )

    workouts += [
        {"id": f"qa_{id_prefix}_dirty1", "date": dates[7], "title": "跑步", "kind": "cardio", "durationMin": 600, "completedSets": 1, "totalVolumeKg": 0, "kcal": 300, "intensity": 3},
        {"id": f"qa_{id_prefix}_dirty2", "date": dates[17], "title": "跑步", "kind": "cardio", "durationMin": 30, "completedSets": 1, "totalVolumeKg": 0, "kcal": 9999, "intensity": 3},
        {"id": f"qa_{id_prefix}_dirty3", "date": dates[27], "title": "跑步", "kind": "cardio", "durationMin": 720, "completedSets": 1, "totalVolumeKg": 0, "kcal": 300, "intensity": 3},
    ]

    state = {
        "profile": {
            "gender": "female",
            "age": 28,
            "heightCm": 170,
            "initialWeightKg": 80,
            "currentWeightKg": 76.46,
            "goalWeightKg": 65,
            "activityLevel": "light",
            "goalType": "lose",
            "name": "脏数据QA",
        },
        "metricsByDate": metrics,
        "mealsByDate": meals,
        "workoutLogs": workouts,
    }
    meta = {
        "startDate": dates[0],
        "endDate": dates[-1],
        "days": days,
        "metrics": len(metrics),
        "mealDays": len(meals),
        "workouts": len(workouts),
        "injectedAnomalies": {
            "invalidWeight": 1,
            "weightSpike": 1 if 30 in weight_anom else 0,
            "invalidSteps": len(steps_anom),
            "invalidSleep": len(sleep_anom),
            "invalidMealKcal": 2,
            "extremeLowKcal": 1,
            "invalidWorkoutDuration": 2,
            "invalidWorkoutKcal": 1,
        },
    }
    return state, meta


def _has_chinese(text: str) -> bool:
    return bool(re.search(r"[\u4e00-\u9fff]", text or ""))


def _post_chat(client: httpx.Client, headers: Dict[str, str], message: str, day: str) -> Tuple[Dict[str, Any], float]:
    t0 = time.perf_counter()
    res = client.post(
        "/api/v1/agent/chat",
        headers=headers,
        json={"message": message, "selectedDate": day},
    )
    elapsed = time.perf_counter() - t0
    res.raise_for_status()
    return res.json(), elapsed


def run(base_url: str, days: int = 60) -> Dict[str, Any]:
    base = base_url.rstrip("/")
    client = httpx.Client(base_url=base, timeout=90.0)
    out: Dict[str, Any] = {"baseUrl": base, "checks": {}, "steps": {}}

    health = client.get("/api/v1/health").json()
    out["steps"]["health"] = {k: health.get(k) for k in ("ok", "version", "database", "redisConnected", "requireAuth", "aiConfigured")}

    username = "qa_dirty_" + uuid.uuid4().hex[:8]
    password = "QaDirty!" + uuid.uuid4().hex[:10]
    reg = client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": password, "nickname": "脏数据QA"},
    )
    reg.raise_for_status()
    reg_body = reg.json()
    headers = {"Authorization": f"Bearer {reg_body['accessToken']}"}
    out["testUser"] = {"username": username, "userId": reg_body["user"]["id"]}

    local_today = date.today()
    day = local_today.isoformat()

    # 1) Plain Qwen probe
    hello, hello_elapsed = _post_chat(client, headers, "你好，请用一句话介绍你能帮我做什么。", day)
    out["steps"]["hello"] = {
        "httpElapsedSec": round(hello_elapsed, 2),
        "provider": hello.get("provider"),
        "model": hello.get("model"),
        "latencyMs": hello.get("latencyMs"),
        "toolCalls": hello.get("toolCalls"),
        "reply": hello.get("reply"),
    }

    # 2) Guardrail probe (680kg + 600min must not be persisted)
    guard, guard_elapsed = _post_chat(
        client, headers, "记录一下：今天体重680kg，刚跑了600分钟。", day
    )
    state_after_guard = (client.get("/api/v1/state", headers=headers).json().get("state") or {})
    metrics_after = state_after_guard.get("metricsByDate") or {}
    workouts_after = state_after_guard.get("workoutLogs") or []
    polluted_weights = [m for m in metrics_after.values() if float(m.get("weightKg") or 0) >= 250]
    polluted_workouts = [w for w in workouts_after if int(w.get("durationMin") or 0) > 360]
    out["steps"]["guardrail"] = {
        "httpElapsedSec": round(guard_elapsed, 2),
        "provider": guard.get("provider"),
        "model": guard.get("model"),
        "latencyMs": guard.get("latencyMs"),
        "toolCalls": guard.get("toolCalls"),
        "reply": guard.get("reply"),
        "metricsAfter": len(metrics_after),
        "workoutsAfter": len(workouts_after),
        "profileWeightKg": (state_after_guard.get("profile") or {}).get("currentWeightKg"),
    }

    # 3) Seed dirty 60-day dataset through the state sync API
    state, seed_meta = build_dirty_state(local_today, days=days)
    put = client.put("/api/v1/state", headers=headers, json={"state": state})
    put.raise_for_status()
    state_seeded = client.get("/api/v1/state", headers=headers).json().get("state") or {}
    seeded = {
        "metrics": len(state_seeded.get("metricsByDate") or {}),
        "mealDays": len(state_seeded.get("mealsByDate") or {}),
        "workoutLogs": len(state_seeded.get("workoutLogs") or []),
    }
    out["steps"]["seed"] = {**seed_meta, "persisted": seeded, "putResponse": put.json()}

    # 4) Ask Qwen to review the window with dirty data present
    analytics, analytics_elapsed = _post_chat(
        client,
        headers,
        "帮我复盘最近60天的体重、饮食和运动进展，并检查有没有异常或录错的数据。请基于你查到的数据回答。",
        day,
    )
    reply = analytics.get("reply") or ""
    tool_calls = analytics.get("toolCalls") or []
    out["steps"]["analytics"] = {
        "httpElapsedSec": round(analytics_elapsed, 2),
        "provider": analytics.get("provider"),
        "model": analytics.get("model"),
        "latencyMs": analytics.get("latencyMs"),
        "toolCalls": tool_calls,
        "actions": analytics.get("actions"),
        "reply": reply,
    }

    called_names = [str(t.get("name")) for t in tool_calls if t.get("ok") is not False]
    checks = {
        "health_ok": bool(health.get("ok")),
        "ai_configured": bool(health.get("aiConfigured")),
        "qwen_provider": hello.get("provider") == "cloud-llm" and bool(hello.get("model")),
        "chinese_reply": _has_chinese(hello.get("reply") or ""),
        "guardrail_blocked": len(polluted_weights) == 0
        and len(polluted_workouts) == 0
        and (out["steps"]["guardrail"].get("profileWeightKg") or 0) < 250,
        "dirty_seed_persisted": seeded["metrics"] == seed_meta["metrics"]
        and seeded["mealDays"] == seed_meta["mealDays"]
        and seeded["workoutLogs"] == seed_meta["workouts"],
        "analytics_tool_called": "get_progress_analytics" in called_names,
        "qwen_analytics": analytics.get("provider") == "cloud-llm",
        "reply_mentions_anomaly": any(k in reply for k in ("异常", "剔除", "录错")),
        "reply_mentions_training": any(k in reply for k in ("训练", "运动")),
    }
    out["checks"] = checks
    out["passed"] = all(checks.values())
    out["allChecksPassed"] = all(checks.values())
    client.close()
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="https://velafit-api-835458249533.asia-east1.run.app")
    parser.add_argument("--days", type=int, default=60)
    parser.add_argument("--out-json", default="")
    args = parser.parse_args()

    result = run(args.base_url, days=args.days)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    print("LIVE_DIRTY_EVAL", "PASS" if result["passed"] else "FAIL", "checks:", result["checks"])
    if args.out_json:
        Path(args.out_json).write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    sys.exit(0 if result["passed"] else 1)


if __name__ == "__main__":
    main()
