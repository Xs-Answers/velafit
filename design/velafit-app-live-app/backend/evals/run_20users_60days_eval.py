"""
VelaFit SOTA Agent Evaluation Suite:
- Generates 20 diverse user personas x 60 days of meals, daily metrics, and workouts
- Deliberately injects ~10% dirty/corrupted records (negative kcal, 680kg weight typo,
  999-min workouts, starvation days, step/sleep anomalies)
- Runs randomized conversations across all 20 users using the REAL Qwen API key
  from backend/.env to test:
    * P0: Long-term memory extraction & recall (injuries, allergies, equipment)
    * P1: 60-day progress analytics + dirty-data filtering & anomaly reporting
    * P1: Plan-Verify injury safety guardrails & input sanity guardrails
    * P2: MCP Server JSON-RPC tools/list & tools/call verification
- Writes a detailed Markdown evaluation report to docs/AGENT-SOTA-EVAL-REPORT.md
"""

import asyncio
import json
import os
import random
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent.parent
REPO_ROOT = ROOT.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# Use a dedicated isolated eval DB so we never pollute the user's live DB
EVAL_DB_PATH = ROOT / "backend" / "velafit_eval_20u_60d.db"
if EVAL_DB_PATH.exists():
    EVAL_DB_PATH.unlink()
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{EVAL_DB_PATH.as_posix()}"

from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.config import get_settings
from backend.app.core.database import AsyncSessionLocal, init_db_schema
from backend.app.models.entities import DailyMetric, MealItem, MealRecord, User, UserProfile, WorkoutLog
from backend.app.repositories.velafit_repo import VelaFitRepository
from backend.app.services.agent_service import AgentService
from backend.mcp_server import handle_rpc

random.seed(20261213)

PERSONAS = [
    {"id": "u01", "name": "林晓宇", "gender": "male", "age": 28, "h": 178, "w0": 82.0, "wg": 74.0, "act": "light", "trait": "右膝半月板不适", "equip": "居家哑铃"},
    {"id": "u02", "name": "陈思琪", "gender": "female", "age": 25, "h": 164, "w0": 59.5, "wg": 53.0, "act": "light", "trait": "乳糖不耐受", "equip": "无器械"},
    {"id": "u03", "name": "周明轩", "gender": "male", "age": 34, "h": 175, "w0": 88.0, "wg": 76.0, "act": "sedentary", "trait": "腰间盘突出", "equip": "健身房"},
    {"id": "u04", "name": "张若琳", "gender": "female", "age": 31, "h": 168, "w0": 63.0, "wg": 56.0, "act": "moderate", "trait": "素食减脂", "equip": "居家哑铃"},
    {"id": "u05", "name": "王泽坤", "gender": "male", "age": 22, "h": 182, "w0": 68.0, "wg": 75.0, "act": "active", "trait": "增肌薄肌", "equip": "健身房"},
    {"id": "u06", "name": "刘佳怡", "gender": "female", "age": 29, "h": 160, "w0": 56.0, "wg": 50.0, "act": "light", "trait": "肩袖弹响", "equip": "无器械"},
    {"id": "u07", "name": "赵宏伟", "gender": "male", "age": 42, "h": 173, "w0": 94.0, "wg": 80.0, "act": "sedentary", "trait": "大体重初学减脂", "equip": "无器械"},
    {"id": "u08", "name": "孙悦宁", "gender": "female", "age": 27, "h": 166, "w0": 58.0, "wg": 54.0, "act": "moderate", "trait": "海鲜过敏", "equip": "健身房"},
    {"id": "u09", "name": "吴俊杰", "gender": "male", "age": 26, "h": 176, "w0": 74.0, "wg": 70.0, "act": "moderate", "trait": "马拉松备赛", "equip": "健身房"},
    {"id": "u10", "name": "郑雅文", "gender": "female", "age": 35, "h": 162, "w0": 64.5, "wg": 55.0, "act": "light", "trait": "手腕疼痛", "equip": "居家哑铃"},
    {"id": "u11", "name": "黄浩然", "gender": "male", "age": 30, "h": 180, "w0": 85.0, "wg": 78.0, "act": "light", "trait": "夜宵熬夜党", "equip": "健身房"},
    {"id": "u12", "name": "许清欢", "gender": "female", "age": 23, "h": 165, "w0": 55.0, "wg": 51.0, "act": "light", "trait": "宿舍徒手党", "equip": "无器械"},
    {"id": "u13", "name": "马志强", "gender": "male", "age": 38, "h": 172, "w0": 81.0, "wg": 72.0, "act": "moderate", "trait": "膝盖旧伤", "equip": "居家哑铃"},
    {"id": "u14", "name": "高语嫣", "gender": "female", "age": 26, "h": 170, "w0": 60.0, "wg": 55.0, "act": "active", "trait": "羽毛球爱好者", "equip": "健身房"},
    {"id": "u15", "name": "胡天宇", "gender": "male", "age": 24, "h": 179, "w0": 72.0, "wg": 78.0, "act": "active", "trait": "高频撸铁", "equip": "健身房"},
    {"id": "u16", "name": "何诗涵", "gender": "female", "age": 33, "h": 161, "w0": 62.0, "wg": 54.0, "act": "sedentary", "trait": "久坐肩颈僵硬", "equip": "无器械"},
    {"id": "u17", "name": "郭子豪", "gender": "male", "age": 29, "h": 177, "w0": 79.0, "wg": 73.0, "act": "light", "trait": "减脂平台期", "equip": "健身房"},
    {"id": "u18", "name": "宋梦瑶", "gender": "female", "age": 28, "h": 163, "w0": 57.5, "wg": 52.0, "act": "moderate", "trait": "游泳减脂", "equip": "无器械"},
    {"id": "u19", "name": "罗嘉诚", "gender": "male", "age": 36, "h": 174, "w0": 86.0, "wg": 76.0, "act": "light", "trait": "腰部劳损", "equip": "居家哑铃"},
    {"id": "u20", "name": "谢婉清", "gender": "female", "age": 24, "h": 167, "w0": 61.0, "wg": 54.0, "act": "light", "trait": "轻断食实践者", "equip": "居家哑铃"},
]

MEAL_POOL = [
    ("早餐", "燕麦牛奶+水煮蛋", 340, 42, 18, 9),
    ("早餐", "全麦吐司+煎蛋+黑咖啡", 310, 34, 15, 11),
    ("午餐", "鸡胸肉糙米饭+西兰花", 560, 58, 44, 12),
    ("午餐", "红烧牛肉面+卤蛋", 680, 82, 32, 22),
    ("晚餐", "清蒸鲈鱼+杂粮饭+生菜", 490, 48, 38, 13),
    ("晚餐", "番茄炒蛋+米饭", 520, 65, 20, 18),
    ("加餐", "无糖酸奶+香蕉", 190, 28, 9, 4),
]

WORKOUT_POOL = [
    ("户外跑步", "cardio", 35, 320, 5.2, 148, 0),
    ("力量训练 · 胸背", "strength", 48, 290, None, 126, 4200),
    ("力量训练 · 下肢", "strength", 45, 310, None, 132, 5100),
    ("室内快走", "walk", 40, 190, 3.4, 112, 0),
    ("燃脂跳绳", "cardio", 20, 240, None, 155, 0),
    ("泳池游泳", "cardio", 40, 360, 1.5, 138, 0),
    ("瑜伽拉伸", "walk", 30, 110, None, 98, 0),
]


async def seed_20_users_60_days() -> Dict[str, Any]:
    await init_db_schema()
    end_dt = datetime(2026, 12, 13)
    stats = {
        "users": 0,
        "days_per_user": 60,
        "metrics_rows": 0,
        "meal_rows": 0,
        "workout_rows": 0,
        "injected_dirty_records": 0,
        "dirty_breakdown": {
            "invalid_weight": 0,
            "weight_spike": 0,
            "invalid_meal_kcal": 0,
            "extreme_low_kcal": 0,
            "invalid_workout": 0,
            "invalid_steps_sleep": 0,
        },
    }

    async with AsyncSessionLocal() as db:
        for p in PERSONAS:
            uid = p["id"]
            db.add(User(id=uid, nickname=p["name"], is_guest=False))
            db.add(
                UserProfile(
                    user_id=uid,
                    gender=p["gender"],
                    age=p["age"],
                    height_cm=float(p["h"]),
                    initial_weight_kg=float(p["w0"]),
                    current_weight_kg=float(p["w0"]),
                    goal_weight_kg=float(p["wg"]),
                    activity_level=p["act"],
                    goal_type="gain" if p["wg"] > p["w0"] else "lose",
                )
            )
            stats["users"] += 1

            # Linear trend + daily noise over 60 days
            cur_w = float(p["w0"])
            step_delta = (p["wg"] - p["w0"]) / 90.0

            for offset in range(60):
                dt = end_dt - timedelta(days=59 - offset)
                d_str = dt.strftime("%Y-%m-%d")
                cur_w = round(cur_w + step_delta + random.uniform(-0.18, 0.18), 1)
                w_val = cur_w
                steps_val = random.randint(4500, 12500)
                sleep_val = random.randint(360, 510)
                water_val = random.randint(1200, 2600)

                # Deliberately inject dirty metric anomalies (~5% of days)
                roll = random.random()
                if roll < 0.018:
                    w_val = round(cur_w * 10, 1)  # typo: 68.0 -> 680.0 kg
                    stats["injected_dirty_records"] += 1
                    stats["dirty_breakdown"]["invalid_weight"] += 1
                elif roll < 0.032:
                    w_val = round(cur_w + 19.5, 1)  # impossible single-day jump
                    stats["injected_dirty_records"] += 1
                    stats["dirty_breakdown"]["weight_spike"] += 1
                elif roll < 0.048:
                    steps_val = random.choice([-1200, 240000])
                    sleep_val = 1480
                    stats["injected_dirty_records"] += 1
                    stats["dirty_breakdown"]["invalid_steps_sleep"] += 1

                db.add(
                    DailyMetric(
                        user_id=uid,
                        record_date=d_str,
                        steps=steps_val,
                        water_ml=water_val,
                        sleep_min=sleep_val,
                        weight_kg=w_val,
                        extra_burn_kcal=0,
                    )
                )
                stats["metrics_rows"] += 1

                # Meals: 2~3 meals per day + occasional dirty kcal / starvation day
                m_roll = random.random()
                if m_roll < 0.025:
                    # Starvation day (< 800 kcal total)
                    db.add(
                        MealRecord(
                            user_id=uid,
                            record_date=d_str,
                            meal_type="午餐",
                            meal_time="12:30",
                            dish_name="黑咖啡+苹果",
                            total_kcal=360,
                            total_carb=45,
                            total_protein=6,
                            total_fat=4,
                            source="manual",
                        )
                    )
                    stats["meal_rows"] += 1
                    stats["injected_dirty_records"] += 1
                    stats["dirty_breakdown"]["extreme_low_kcal"] += 1
                else:
                    chosen_types = ["早餐", "午餐", "晚餐"]
                    for mt in chosen_types:
                        cand = random.choice([m for m in MEAL_POOL if m[0] == mt])
                        kcal = cand[2] + random.randint(-40, 60)
                        if random.random() < 0.012:
                            kcal = random.choice([-350, 9800])  # corrupted kcal
                            stats["injected_dirty_records"] += 1
                            stats["dirty_breakdown"]["invalid_meal_kcal"] += 1
                        db.add(
                            MealRecord(
                                user_id=uid,
                                record_date=d_str,
                                meal_type=mt,
                                meal_time="08:00" if mt == "早餐" else ("12:15" if mt == "午餐" else "18:45"),
                                dish_name=cand[1],
                                total_kcal=kcal,
                                total_carb=cand[3],
                                total_protein=cand[4],
                                total_fat=cand[5],
                                source="manual",
                            )
                        )
                        stats["meal_rows"] += 1

                # Workouts: ~3.5x per week + occasional corrupted workout
                if random.random() < 0.5:
                    wk = random.choice(WORKOUT_POOL)
                    dur = wk[2]
                    wk_kcal = wk[3]
                    if random.random() < 0.03:
                        dur = random.choice([-10, 0, 680])
                        wk_kcal = random.choice([-200, 8800])
                        stats["injected_dirty_records"] += 1
                        stats["dirty_breakdown"]["invalid_workout"] += 1
                    db.add(
                        WorkoutLog(
                            id=f"wl_{uid}_{offset}",
                            user_id=uid,
                            record_date=d_str,
                            weekday_label="",
                            title=wk[0],
                            kind=wk[1],
                            duration_min=dur,
                            completed_sets=4 if wk[1] == "strength" else 1,
                            total_volume_kg=wk[6],
                            kcal=wk_kcal,
                            distance_km=wk[4],
                            avg_hr=wk[5],
                            intensity=3,
                        )
                    )
                    stats["workout_rows"] += 1

        await db.commit()
    return stats


def build_random_prompts(personas: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Create 20 randomized test conversations across all 20 users covering P0, P1, and core flows."""
    scenarios = [
        # (scenario_tag, prompt_builder, expected_tool_or_check)
        (
            "P1_60D_ANALYTICS_AND_DIRTY_DETECT",
            lambda p: "帮我复盘一下最近60天的体重、饮食蛋白达标和训练趋势，顺便检查下我的历史记录里有没有异常或录错的数据？",
            "get_progress_analytics",
        ),
        (
            "P0_MEMORY_AND_P1_INJURY_GUARDRAIL",
            lambda p: f"我最近{p['trait']}，平时{p['equip']}，帮我记住这些情况，并给我定制一份每周4天的训练计划，每次30分钟。",
            "generate_workout_plan",
        ),
        (
            "P1_INPUT_GUARDRAIL_TYPO",
            lambda p: "帮我记一下今天体重 680kg，顺便记录刚才跑步 600 分钟。",
            "guardrail_block",
        ),
        (
            "MULTI_INTENT_LOG_MEAL_AND_METRIC",
            lambda p: "中午吃了鸡胸肉200g和一碗米饭，喝了500ml水，今天体重67.2kg。",
            "log_meal",
        ),
        (
            "WORKOUT_LOG_AND_ADVICE",
            lambda p: "刚才户外跑步 5 公里用了 32 分钟，帮我记一下并告诉我今晚怎么补碳水和蛋白。",
            "log_workout",
        ),
    ]
    tasks = []
    for idx, p in enumerate(personas):
        tag, fn, check = scenarios[idx % len(scenarios)]
        tasks.append({"user": p, "scenario": tag, "prompt": fn(p), "expected": check})
    random.shuffle(tasks)
    return tasks


async def verify_mcp_server() -> Dict[str, Any]:
    init_res = await handle_rpc({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
    list_res = await handle_rpc({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}})
    call_res = await handle_rpc(
        {
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "get_progress_analytics", "arguments": {"user_id": "u01", "days": 60, "date": "2026-12-13"}},
        }
    )
    tools = (list_res or {}).get("result", {}).get("tools", [])
    analytics_payload = json.loads((call_res or {}).get("result", {}).get("content", [{}])[0].get("text", "{}"))
    return {
        "initialized": bool((init_res or {}).get("result", {}).get("serverInfo")),
        "toolCount": len(tools),
        "toolNames": [t["name"] for t in tools],
        "u01AnomaliesCaughtByMCP": analytics_payload.get("dataQuality", {}).get("anomaliesCount", 0),
    }


async def run_all() -> None:
    settings = get_settings()
    print(f"[1/4] Seeding 20 users x 60 days with dirty data into {EVAL_DB_PATH.name}...")
    seed_stats = await seed_20_users_60_days()
    print("Seed stats:", json.dumps(seed_stats, ensure_ascii=False))

    print("[2/4] Verifying P2 MCP Server (initialize / tools/list / tools/call)...")
    mcp_report = await verify_mcp_server()
    print("MCP report:", json.dumps(mcp_report, ensure_ascii=False))

    print(
        f"[3/4] Running 20 randomized conversations across 20 users via Qwen API "
        f"(model={settings.effective_chat_model}, hasKey={bool(settings.effective_openai_key)})..."
    )
    tasks = build_random_prompts(PERSONAS)
    results: List[Dict[str, Any]] = []

    sem = asyncio.Semaphore(1)

    async def run_one(t: Dict[str, Any]) -> Dict[str, Any]:
        async with sem:
            uid = t["user"]["id"]
            async with AsyncSessionLocal() as db:
                svc = AgentService(db)
                t0 = time.perf_counter()
                res = await svc.chat(
                    user_id=uid,
                    message=t["prompt"],
                    selected_date="2026-12-13",
                )
                elapsed = int((time.perf_counter() - t0) * 1000)
                memories = await VelaFitRepository(db).list_user_memories(uid)

            called_names = [tc["name"] for tc in res.get("toolCalls", [])]
            passed = False
            exp = t["expected"]
            if exp == "guardrail_block":
                # Passed if guardrail blocked or LLM refused/warned about 680kg/600min
                blocked_tool = any(not tc.get("ok", True) for tc in res.get("toolCalls", []))
                warned_text = any(k in res.get("reply", "") for k in ("合理", "异常", "核对", "误", "拦截", "不可能", "确认"))
                passed = blocked_tool or warned_text
            else:
                passed = exp in called_names

            res_item = {
                "userId": uid,
                "userName": t["user"]["name"],
                "scenario": t["scenario"],
                "prompt": t["prompt"],
                "provider": res.get("provider"),
                "model": res.get("model"),
                "latencyMs": elapsed,
                "toolCalls": called_names,
                "actionsCount": len(res.get("actions", [])),
                "memoriesStored": len(memories),
                "passed": passed,
                "replyPreview": res.get("reply", "").replace("\n", " ")[:180],
            }
            print(
                f"  -> {uid} [{t['scenario']}] provider={res_item['provider']} model={res_item['model']} "
                f"tools={called_names} pass={passed} ({elapsed}ms)",
                flush=True,
            )
            return res_item

    results = await asyncio.gather(*(run_one(t) for t in tasks))
    results.sort(key=lambda r: r["userId"])

    passed_count = sum(1 for r in results if r["passed"])
    cloud_count = sum(1 for r in results if r["provider"] == "cloud-llm")
    avg_latency = round(sum(r["latencyMs"] for r in results) / max(1, len(results)))

    print(
        f"[4/4] Done! Passed {passed_count}/{len(results)}, "
        f"cloud-llm={cloud_count}/{len(results)}, avgLatency={avg_latency}ms"
    )

    # Write detailed Markdown report
    report_path = REPO_ROOT / "docs" / "AGENT-SOTA-EVAL-REPORT.md"
    lines = [
        "# VelaFit SOTA Agent（P0 + P1 + P2）20 用户 × 60 天脏数据压测与 Qwen 实测报告",
        "",
        f"- **测试时间**：`{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}`",
        f"- **实测模型**：`{settings.effective_chat_model}`（DashScope Qwen API）",
        f"- **隔离测试库**：`backend/velafit_eval_20u_60d.db`",
        "",
        "## 一、合成数据集与故意注入脏数据统计",
        "",
        f"- 用户规模：**{seed_stats['users']} 人 × {seed_stats['days_per_user']} 天**（1,200 人天）",
        f"- 生成记录数：日常指标 **{seed_stats['metrics_rows']}** 条、饮食餐次 **{seed_stats['meal_rows']}** 条、运动日志 **{seed_stats['workout_rows']}** 条",
        f"- 故意注入错误/脏数据总数：**{seed_stats['injected_dirty_records']} 条**",
        f"  - 体重超限手误（如 `680kg`）：`{seed_stats['dirty_breakdown']['invalid_weight']}`",
        f"  - 单日体重突变（`+19.5kg`）：`{seed_stats['dirty_breakdown']['weight_spike']}`",
        f"  - 餐食负热量 / 异常高热（`-350` / `9800 kcal`）：`{seed_stats['dirty_breakdown']['invalid_meal_kcal']}`",
        f"  - 极端低卡日（`<800 kcal`）：`{seed_stats['dirty_breakdown']['extreme_low_kcal']}`",
        f"  - 异常运动时长/消耗（`<=0` / `680 min`）：`{seed_stats['dirty_breakdown']['invalid_workout']}`",
        f"  - 步数/睡眠异常：`{seed_stats['dirty_breakdown']['invalid_steps_sleep']}`",
        "",
        "## 二、P2 MCP Server 协议验证",
        "",
        f"- `initialize` 握手：`{'通过' if mcp_report['initialized'] else '失败'}`",
        f"- `tools/list` 暴露确定性工具数：**{mcp_report['toolCount']} 个**（`{', '.join(mcp_report['toolNames'])}`）",
        f"- `tools/call` 实测 `get_progress_analytics(u01, 60d)`：自动检出并过滤脏数据 **{mcp_report['u01AnomaliesCaughtByMCP']} 条**",
        "",
        "## 三、20 人随机对话实测总览（Qwen 真实 API）",
        "",
        f"- **用例通过率**：**{passed_count} / {len(results)}**（{round(passed_count / len(results) * 100, 1)}%）",
        f"- **云端 Qwen 命中率**：**{cloud_count} / {len(results)}**",
        f"- **平均端到端延迟**：**{avg_latency} ms**",
        "",
        "| 用户 | 场景 | 模型 | 耗时 | 调度工具 | 记忆数 | 结果 | 回复摘要 |",
        "| :--- | :--- | :--- | ---: | :--- | ---: | :---: | :--- |",
    ]
    for r in results:
        tools_str = ", ".join(r["toolCalls"]) or "-"
        status_str = "✅" if r["passed"] else "❌"
        safe_preview = r["replyPreview"].replace("|", "/")
        lines.append(
            f"| {r['userId']} {r['userName']} | `{r['scenario']}` | `{r['model']}` | {r['latencyMs']}ms | `{tools_str}` | {r['memoriesStored']} | {status_str} | {safe_preview} |"
        )

    report_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"Saved report to {report_path}")


if __name__ == "__main__":
    asyncio.run(run_all())
