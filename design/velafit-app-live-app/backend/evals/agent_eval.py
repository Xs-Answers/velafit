"""
VelaFit Coach Agent 自动化评测套件（30 条真实业务语料 · 6 大场景）。

运行方式：
  # 1) 本地确定性引擎全量 30 条评测
  python -m backend.evals.agent_eval --mode local

  # 2) 线上 Cloud Run (qwen-plus + PostgreSQL 16) 抽样/全量评测
  python -m backend.evals.agent_eval --mode live --base-url https://velafit-api-835458249533.asia-east1.run.app --sample 6
"""

import argparse
import asyncio
import json
import os
import statistics
import tempfile
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List

import httpx


@dataclass
class EvalCase:
    id: str
    category: str
    prompt: str
    expected_actions: List[str]
    forbid_actions: bool = False


EVAL_CASES: List[EvalCase] = [
    # --- 1. 一句话生成训练计划 (6) ---
    EvalCase("P01", "plan_generation", "帮我定制7日减脂计划，每天30分钟", ["PLAN_GENERATED"]),
    EvalCase("P02", "plan_generation", "久坐肩颈僵硬，想每天练10分钟", ["PLAN_GENERATED"]),
    EvalCase("P03", "plan_generation", "帮我制定一周的薄肌训练计划，每天45分钟", ["PLAN_GENERATED"]),
    EvalCase("P04", "plan_generation", "在家无器械，每周4练减脂课表", ["PLAN_GENERATED"]),
    EvalCase("P05", "plan_generation", "帮我安排一套哑铃三分化增肌计划，每次50分钟", ["PLAN_GENERATED"]),
    EvalCase("P06", "plan_generation", "宿舍徒手塑形，每周5练，每天20分钟", ["PLAN_GENERATED"]),
    # --- 2. 一句话记录吃了什么 (8) ---
    EvalCase("M01", "meal_logging", "中午吃了1碗牛肉面和2个水煮蛋", ["MEAL_LOGGED"]),
    EvalCase("M02", "meal_logging", "早餐吃了60g燕麦片和250ml纯牛奶", ["MEAL_LOGGED"]),
    EvalCase("M03", "meal_logging", "晚餐吃了200g鸡胸肉和150g西兰花", ["MEAL_LOGGED"]),
    EvalCase("M04", "meal_logging", "下午加餐吃了一个苹果和一把坚果", ["MEAL_LOGGED"]),
    EvalCase("M05", "meal_logging", "午饭吃了1份鸡胸肉谷物沙拉", ["MEAL_LOGGED"]),
    EvalCase("M06", "meal_logging", "晚饭吃了300g三文鱼和100g糙米饭", ["MEAL_LOGGED"]),
    EvalCase("M07", "meal_logging", "早饭喝了1杯无糖豆浆，吃了2片全麦面包", ["MEAL_LOGGED"]),
    EvalCase("M08", "meal_logging", "宵夜吃了一个牛肉汉堡", ["MEAL_LOGGED"]),
    # --- 3. 一句话记录身体与日常指标 (6) ---
    EvalCase("D01", "metric_logging", "今天体重67.5kg", ["METRIC_UPDATED"]),
    EvalCase("D02", "metric_logging", "刚喝了500ml水", ["METRIC_UPDATED"]),
    EvalCase("D03", "metric_logging", "昨晚睡了7.5小时，今天走了9200步", ["METRIC_UPDATED"]),
    EvalCase("D04", "metric_logging", "今早称了136斤，体脂率21.5%，腰围74cm", ["METRIC_UPDATED"]),
    EvalCase("D05", "metric_logging", "帮我把目标体重改成62kg", ["METRIC_UPDATED"]),
    EvalCase("D06", "metric_logging", "今天喝了2杯水，步数10500步", ["METRIC_UPDATED"]),
    # --- 4. 一句话记录运动打卡 (4) ---
    EvalCase("W01", "workout_logging", "刚跑了5公里用了30分钟", ["WORKOUT_LOGGED"]),
    EvalCase("W02", "workout_logging", "今天跳绳20分钟", ["WORKOUT_LOGGED"]),
    EvalCase("W03", "workout_logging", "刚才游泳45分钟", ["WORKOUT_LOGGED"]),
    EvalCase("W04", "workout_logging", "今天撸铁力量训练50分钟", ["WORKOUT_LOGGED"]),
    # --- 5. 复合多意图一句话 (4) ---
    EvalCase("C01", "multi_intent", "今天体重67.2kg，喝了500ml水，中午吃了200g鸡胸肉", ["METRIC_UPDATED", "MEAL_LOGGED"]),
    EvalCase("C02", "multi_intent", "昨晚睡了8小时，刚跑了6公里用了35分钟", ["METRIC_UPDATED", "WORKOUT_LOGGED"]),
    EvalCase("C03", "multi_intent", "今天称了66.8kg，走了8800步，晚餐吃了250g三文鱼", ["METRIC_UPDATED", "MEAL_LOGGED"]),
    EvalCase("C04", "multi_intent", "刚喝了300ml水，快走40分钟", ["METRIC_UPDATED", "WORKOUT_LOGGED"]),
    # --- 6. 纯问询/闲聊边界（不应误触发写库）(2) ---
    EvalCase("Q01", "general_qa", "我今天还能吃多少卡路里？", [], forbid_actions=True),
    EvalCase("Q02", "general_qa", "你好，你能帮我做什么？", [], forbid_actions=True),
]


def _check_calorie_zero_hallucination(actions: List[Dict[str, Any]]) -> tuple[int, int]:
    """Verify every logged meal item matches its deterministic per100 formula (0% hallucination)."""
    checked = 0
    passed = 0
    for act in actions:
        if act.get("type") != "MEAL_LOGGED":
            continue
        items = act.get("addedItems") or []
        if not items:
            continue
        checked += 1
        sum_kcal = sum(int(i.get("kcal", 0)) for i in items)
        items_ok = True
        for it in items:
            per100 = it.get("per100") or {}
            p100_kcal = float(per100.get("kcal", 0))
            grams = float(it.get("portion_g", 0))
            if p100_kcal > 0 and grams > 0:
                expected = round(p100_kcal * grams / 100.0)
                if abs(int(it.get("kcal", 0)) - expected) > 2:
                    items_ok = False
        if items_ok and abs(sum_kcal - int(act.get("addedKcal", 0))) <= 1:
            passed += 1
    return checked, passed


NON_FOOD_TOKENS = {
    "今天", "昨天", "今早", "今晚", "刚才", "刚刚",
    "早上", "上午", "中午", "下午", "傍晚", "晚上", "凌晨", "半夜", "夜里",
    "早餐", "早饭", "午餐", "午饭", "晚餐", "晚饭", "加餐", "夜宵", "宵夜",
}


def _check_meal_item_names(actions: List[Dict[str, Any]]) -> tuple[int, int]:
    """Verify parsed meal items are real foods, not leaked meal-time words."""
    checked = 0
    passed = 0
    for act in actions:
        if act.get("type") != "MEAL_LOGGED":
            continue
        items = act.get("addedItems") or []
        if not items:
            continue
        checked += 1
        names = [str(i.get("name", "")).strip() for i in items]
        if names and all(n and n not in NON_FOOD_TOKENS for n in names):
            passed += 1
    return checked, passed


def _percentile(values: List[int], p: float) -> int:
    if not values:
        return 0
    s = sorted(values)
    idx = min(len(s) - 1, max(0, int(round((p / 100.0) * (len(s) - 1)))))
    return s[idx]


async def run_eval(mode: str, base_url: str, sample: int) -> Dict[str, Any]:
    cases = EVAL_CASES
    if sample > 0 and sample < len(EVAL_CASES):
        # Pick balanced representative subset across all 6 categories
        by_cat: Dict[str, List[EvalCase]] = {}
        for c in EVAL_CASES:
            by_cat.setdefault(c.category, []).append(c)
        picked: List[EvalCase] = []
        idx = 0
        while len(picked) < sample:
            added = False
            for cat_list in by_cat.values():
                if idx < len(cat_list) and len(picked) < sample:
                    picked.append(cat_list[idx])
                    added = True
            if not added:
                break
            idx += 1
        cases = picked

    results = []
    latencies: List[int] = []
    cal_checked_total = 0
    cal_passed_total = 0
    name_checked_total = 0
    name_passed_total = 0

    if mode == "local":
        tmp_db = Path(tempfile.gettempdir()) / f"velafit_eval_{os.getpid()}_{uuid.uuid4().hex[:8]}.db"
        os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{tmp_db.as_posix()}"
        os.environ["OPENAI_API_KEY"] = ""
        os.environ["AI_API_KEY"] = ""
        os.environ["GEMINI_API_KEY"] = ""
        os.environ["REQUIRE_AUTH"] = "false"

        from backend.app.core.config import get_settings
        get_settings.cache_clear()
        s = get_settings()
        s.openai_api_key = ""
        s.ai_api_key = ""
        s.gemini_api_key = ""

        from backend.app.core.database import engine, init_db_schema
        from backend.app.main import app

        await init_db_schema()
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://eval") as client:
            reg = await client.post(
                "/api/v1/auth/register",
                json={"username": f"eval_local_{os.getpid()}", "password": "Password123!", "nickname": "EvalBot"},
            )
            headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}
            for idx_c, case in enumerate(cases):
                # Bypass rate limiter in local bulk eval by using distinct test user per 15 cases
                if idx_c == 15:
                    reg2 = await client.post(
                        "/api/v1/auth/register",
                        json={"username": f"eval_local2_{os.getpid()}", "password": "Password123!", "nickname": "EvalBot2"},
                    )
                    headers = {"Authorization": f"Bearer {reg2.json()['accessToken']}"}
                t0 = time.perf_counter()
                r = await client.post(
                    "/api/v1/agent/chat",
                    headers=headers,
                    json={"message": case.prompt, "selectedDate": "2026-12-13"},
                )
                ms = int((time.perf_counter() - t0) * 1000)
                data = r.json() if r.status_code == 200 else {}
                actual_types = [a.get("type") for a in (data.get("actions") or [])]
                if case.forbid_actions:
                    ok = r.status_code == 200 and len(actual_types) == 0
                else:
                    ok = r.status_code == 200 and all(exp in actual_types for exp in case.expected_actions)
                cc, cp = _check_calorie_zero_hallucination(data.get("actions") or [])
                cal_checked_total += cc
                cal_passed_total += cp
                nc, np = _check_meal_item_names(data.get("actions") or [])
                name_checked_total += nc
                name_passed_total += np
                if nc != np:
                    ok = False
                latencies.append(ms)
                results.append(
                    {
                        "id": case.id,
                        "category": case.category,
                        "prompt": case.prompt,
                        "expected": case.expected_actions,
                        "actual": actual_types,
                        "pass": ok,
                        "mealItemNamesOk": nc == np,
                        "latencyMs": ms,
                        "model": data.get("model", "error"),
                    }
                )
        await engine.dispose()
        for suffix in ("", "-wal", "-shm", "-journal"):
            Path(str(tmp_db) + suffix).unlink(missing_ok=True)
    else:
        async with httpx.AsyncClient(base_url=base_url.rstrip("/"), timeout=40.0) as client:
            uname = f"eval_live_{int(time.time())}"
            reg = await client.post(
                "/api/v1/auth/register",
                json={"username": uname, "password": "Password123!", "nickname": "LiveEval"},
            )
            headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}
            for case in cases:
                t0 = time.perf_counter()
                r = await client.post(
                    "/api/v1/agent/chat",
                    headers=headers,
                    json={"message": case.prompt, "selectedDate": "2026-12-13"},
                )
                ms = int((time.perf_counter() - t0) * 1000)
                data = r.json() if r.status_code == 200 else {}
                actual_types = [a.get("type") for a in (data.get("actions") or [])]
                if case.forbid_actions:
                    ok = r.status_code == 200 and len(actual_types) == 0
                else:
                    ok = r.status_code == 200 and all(exp in actual_types for exp in case.expected_actions)
                cc, cp = _check_calorie_zero_hallucination(data.get("actions") or [])
                cal_checked_total += cc
                cal_passed_total += cp
                nc, np = _check_meal_item_names(data.get("actions") or [])
                name_checked_total += nc
                name_passed_total += np
                if nc != np:
                    ok = False
                latencies.append(ms)
                results.append(
                    {
                        "id": case.id,
                        "category": case.category,
                        "prompt": case.prompt,
                        "expected": case.expected_actions,
                        "actual": actual_types,
                        "pass": ok,
                        "mealItemNamesOk": nc == np,
                        "latencyMs": ms,
                        "model": data.get("model", "error"),
                    }
                )

    passed_count = sum(1 for r in results if r["pass"])
    total_count = len(results)
    summary = {
        "mode": mode,
        "total": total_count,
        "passed": passed_count,
        "accuracyPct": round((passed_count / max(1, total_count)) * 100, 1),
        "calorieChecks": cal_checked_total,
        "calorieZeroHallucinationPct": round((cal_passed_total / max(1, cal_checked_total)) * 100, 1)
        if cal_checked_total > 0
        else 100.0,
        "mealItemNameChecks": name_checked_total,
        "mealItemNamePct": round((name_passed_total / max(1, name_checked_total)) * 100, 1)
        if name_checked_total > 0
        else 100.0,
        "avgLatencyMs": round(statistics.mean(latencies)) if latencies else 0,
        "p50LatencyMs": _percentile(latencies, 50),
        "p95LatencyMs": _percentile(latencies, 95),
        "results": results,
    }
    return summary


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["local", "live"], default="local")
    parser.add_argument("--base-url", default="https://velafit-api-835458249533.asia-east1.run.app")
    parser.add_argument("--sample", type=int, default=0)
    parser.add_argument("--out-json", default="")
    args = parser.parse_args()

    summary = asyncio.run(run_eval(args.mode, args.base_url, args.sample))
    print(
        f"[{summary['mode'].upper()}] {summary['passed']}/{summary['total']} passed "
        f"({summary['accuracyPct']}%) | Zero-Hallucination={summary['calorieZeroHallucinationPct']}% "
        f"| ItemNames={summary['mealItemNamePct']}% "
        f"| Avg={summary['avgLatencyMs']}ms P50={summary['p50LatencyMs']}ms P95={summary['p95LatencyMs']}ms"
    )
    for r in summary["results"]:
        mark = "PASS" if r["pass"] else "FAIL"
        print(f"  {mark} {r['id']} ({r['category']}) {r['latencyMs']}ms [{r['model']}] exp={r['expected']} act={r['actual']}")
    if args.out_json:
        Path(args.out_json).write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
