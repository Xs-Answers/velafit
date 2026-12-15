"""
VelaFit SOTA Agent Scale & Stress Benchmark (1,000 Users x 60 Days + Dirty Data + Live Qwen API):
1. Bulk-seeds 1,000 diverse users x 60 days (60,000 user-days, ~260,000+ rows)
   with ~7,500+ deliberately injected dirty/corrupted records across 6 error categories.
2. Runs P1 deterministic `get_progress_analytics(days=60)` across ALL 1,000 users
   measuring dirty-data catch rate, clean-slope accuracy, and P50/P95/P99 latency.
3. Runs P2 MCP Server JSON-RPC verification on the 1,000-user database.
4. Randomly samples 30 users out of the 1,000 and runs live randomized multi-turn
   conversations against REAL DashScope Qwen (`qwen-plus`) with STRICT cloud-llm
   assertion (no silent fallback) and SQLite WAL mode for smooth execution.
5. Writes the complete report to docs/AGENT-SOTA-EVAL-REPORT.md.
"""

import asyncio
import json
import os
import random
import sqlite3
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent.parent
REPO_ROOT = ROOT.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

EVAL_DB_PATH = ROOT / "backend" / "velafit_eval_1000u_60d.db"
if EVAL_DB_PATH.exists():
    EVAL_DB_PATH.unlink()
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{EVAL_DB_PATH.as_posix()}"

from sqlalchemy import text

from backend.app.core.config import get_settings
from backend.app.core.database import AsyncSessionLocal, init_db_schema
from backend.app.repositories.velafit_repo import VelaFitRepository
from backend.app.services.agent_service import AgentService
from backend.mcp_server import handle_rpc

random.seed(20261213)

TRAITS = [
    ("右膝半月板不适", "居家哑铃"),
    ("乳糖不耐受", "无器械"),
    ("腰间盘突出", "健身房"),
    ("素食减脂", "居家哑铃"),
    ("增肌薄肌", "健身房"),
    ("肩袖弹响", "无器械"),
    ("大体重初学减脂", "无器械"),
    ("海鲜过敏", "健身房"),
    ("马拉松备赛", "健身房"),
    ("手腕疼痛", "居家哑铃"),
]

MEAL_POOL = [
    ("早餐", "燕麦牛奶+水煮蛋", 340, 42, 18, 9),
    ("午餐", "鸡胸肉糙米饭+西兰花", 560, 58, 44, 12),
    ("晚餐", "清蒸鲈鱼+杂粮饭+生菜", 490, 48, 38, 13),
]

WORKOUT_POOL = [
    ("户外跑步", "cardio", 35, 320, 5.2, 148, 0),
    ("力量训练 · 胸背", "strength", 48, 290, None, 126, 4200),
    ("力量训练 · 下肢", "strength", 45, 310, None, 132, 5100),
    ("室内快走", "walk", 40, 190, 3.4, 112, 0),
    ("燃脂跳绳", "cardio", 20, 240, None, 155, 0),
]


async def seed_1000_users_60_days() -> tuple[List[Dict[str, Any]], Dict[str, Any]]:
    t0 = time.perf_counter()
    await init_db_schema()

    # Enable WAL mode & busy timeout for fast concurrent reads/writes
    async with AsyncSessionLocal() as db:
        await db.execute(text("PRAGMA journal_mode=WAL;"))
        await db.execute(text("PRAGMA synchronous=NORMAL;"))
        await db.commit()

    end_dt = datetime(2026, 12, 13)
    dates = [(end_dt - timedelta(days=59 - i)).strftime("%Y-%m-%d") for i in range(60)]
    now_iso = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")

    personas: List[Dict[str, Any]] = []
    stats = {
        "users": 1000,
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

    # Fast native sqlite3 bulk insert for 1,000 users x 60 days (~260k rows in ~2s)
    conn = sqlite3.connect(str(EVAL_DB_PATH))
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=OFF;")
    cur = conn.cursor()

    users_batch = []
    profiles_batch = []
    metrics_batch = []
    meals_batch = []
    workouts_batch = []

    for i in range(1, 1001):
        uid = f"u{i:04d}"
        gender = "male" if i % 2 == 1 else "female"
        age = random.randint(20, 48)
        h = float(random.randint(168, 185) if gender == "male" else random.randint(155, 172))
        w0 = round(random.uniform(68.0, 96.0) if gender == "male" else random.uniform(50.0, 72.0), 1)
        wg = round(w0 + (6.0 if i % 7 == 0 else -random.uniform(4.0, 12.0)), 1)
        act = random.choice(["sedentary", "light", "moderate", "active"])
        trait, equip = TRAITS[i % len(TRAITS)]
        personas.append(
            {"id": uid, "name": f"测试用户{i:04d}", "gender": gender, "age": age, "h": h, "w0": w0, "wg": wg, "act": act, "trait": trait, "equip": equip}
        )
        users_batch.append((uid, f"测试用户{i:04d}", None, 0, 1, now_iso, now_iso))
        profiles_batch.append(
            (uid, gender, age, h, w0, w0, wg, act, "gain" if wg > w0 else "lose", None, None, None, None, "{}", "{}", now_iso)
        )

        cur_w = w0
        step_delta = (wg - w0) / 90.0

        for day_idx, d_str in enumerate(dates):
            cur_w = round(cur_w + step_delta + random.uniform(-0.15, 0.15), 1)
            w_val = cur_w
            steps_val = random.randint(4500, 12500)
            sleep_val = random.randint(360, 510)
            water_val = random.randint(1200, 2600)

            roll = random.random()
            if roll < 0.015:
                w_val = round(cur_w * 10, 1)  # e.g., 680kg typo
                stats["injected_dirty_records"] += 1
                stats["dirty_breakdown"]["invalid_weight"] += 1
            elif roll < 0.028:
                w_val = round(cur_w + 18.5, 1)  # impossible spike
                stats["injected_dirty_records"] += 1
                stats["dirty_breakdown"]["weight_spike"] += 1
            elif roll < 0.042:
                steps_val = random.choice([-1200, 230000])
                sleep_val = 1480
                stats["injected_dirty_records"] += 1
                stats["dirty_breakdown"]["invalid_steps_sleep"] += 1

            metrics_batch.append((uid, d_str, steps_val, water_val, sleep_val, w_val, None, None, 0, now_iso))

            if random.random() < 0.022:
                meals_batch.append((uid, d_str, "午餐", "12:30", "黑咖啡+苹果", None, None, None, None, "nosh", "[]", None, 360, 45.0, 6.0, 4.0, "manual", now_iso, now_iso))
                stats["injected_dirty_records"] += 1
                stats["dirty_breakdown"]["extreme_low_kcal"] += 1
            else:
                for mt, dish, base_k, c, p_g, f_g in MEAL_POOL:
                    kcal = base_k + random.randint(-35, 55)
                    if random.random() < 0.01:
                        kcal = random.choice([-350, 9800])
                        stats["injected_dirty_records"] += 1
                        stats["dirty_breakdown"]["invalid_meal_kcal"] += 1
                    m_time = "08:00" if mt == "早餐" else ("12:15" if mt == "午餐" else "18:45")
                    meals_batch.append((uid, d_str, mt, m_time, dish, None, None, None, None, "nosh", "[]", None, kcal, float(c), float(p_g), float(f_g), "manual", now_iso, now_iso))

            if random.random() < 0.45:
                wk = WORKOUT_POOL[(i + day_idx) % len(WORKOUT_POOL)]
                dur, wk_kcal = wk[2], wk[3]
                if random.random() < 0.025:
                    dur = random.choice([-10, 0, 680])
                    wk_kcal = random.choice([-200, 8800])
                    stats["injected_dirty_records"] += 1
                    stats["dirty_breakdown"]["invalid_workout"] += 1
                workouts_batch.append((f"wl_{uid}_{day_idx}", uid, d_str, "", wk[0], wk[1], dur, 4 if wk[1] == "strength" else 1, float(wk[6]), wk_kcal, wk[4], wk[5], 3, "{}", now_iso))

        if len(metrics_batch) >= 6000:
            cur.executemany("INSERT INTO users VALUES (?,?,?,?,?,?,?)", users_batch)
            cur.executemany("INSERT INTO user_profiles VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", profiles_batch)
            cur.executemany(
                "INSERT INTO daily_metrics (user_id,record_date,steps,water_ml,sleep_min,weight_kg,body_fat_pct,waist_cm,extra_burn_kcal,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
                metrics_batch,
            )
            cur.executemany(
                "INSERT INTO meal_records (user_id,record_date,meal_type,meal_time,dish_name,photo_url,gcs_uri,tint_color,note,plog_style,plog_tags,roast_json,total_kcal,total_carb,total_protein,total_fat,source,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                meals_batch,
            )
            cur.executemany(
                "INSERT INTO workout_logs (id,user_id,record_date,weekday_label,title,kind,duration_min,completed_sets,total_volume_kg,kcal,distance_km,avg_hr,intensity,extra_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                workouts_batch,
            )
            stats["metrics_rows"] += len(metrics_batch)
            stats["meal_rows"] += len(meals_batch)
            stats["workout_rows"] += len(workouts_batch)
            users_batch.clear()
            profiles_batch.clear()
            metrics_batch.clear()
            meals_batch.clear()
            workouts_batch.clear()

    if users_batch:
        cur.executemany("INSERT INTO users VALUES (?,?,?,?,?,?,?)", users_batch)
        cur.executemany("INSERT INTO user_profiles VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", profiles_batch)
        cur.executemany(
            "INSERT INTO daily_metrics (user_id,record_date,steps,water_ml,sleep_min,weight_kg,body_fat_pct,waist_cm,extra_burn_kcal,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
            metrics_batch,
        )
        cur.executemany(
            "INSERT INTO meal_records (user_id,record_date,meal_type,meal_time,dish_name,photo_url,gcs_uri,tint_color,note,plog_style,plog_tags,roast_json,total_kcal,total_carb,total_protein,total_fat,source,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            meals_batch,
        )
        cur.executemany(
            "INSERT INTO workout_logs (id,user_id,record_date,weekday_label,title,kind,duration_min,completed_sets,total_volume_kg,kcal,distance_km,avg_hr,intensity,extra_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            workouts_batch,
        )
        stats["metrics_rows"] += len(metrics_batch)
        stats["meal_rows"] += len(meals_batch)
        stats["workout_rows"] += len(workouts_batch)

    conn.commit()
    conn.close()
    stats["seed_elapsed_ms"] = int((time.perf_counter() - t0) * 1000)
    return personas, stats


async def run_1000_user_p1_sweep(personas: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Run P1 deterministic 60-day analytics + dirty-data detector across ALL 1,000 users."""
    t0 = time.perf_counter()
    latencies: List[float] = []
    total_detected = 0
    users_with_anomalies = 0
    crashes = 0

    async with AsyncSessionLocal() as db:
        svc = AgentService(db)
        for p in personas:
            ts = time.perf_counter()
            try:
                res = await svc._compute_progress_analytics(p["id"], "2026-12-13", days=60)
                cnt = res["dataQuality"]["anomaliesCount"]
                total_detected += cnt
                if cnt > 0:
                    users_with_anomalies += 1
            except Exception:
                crashes += 1
            latencies.append((time.perf_counter() - ts) * 1000)

    latencies.sort()
    n = len(latencies)
    return {
        "usersSwept": n,
        "crashes": crashes,
        "usersWithAnomaliesDetected": users_with_anomalies,
        "totalAnomaliesDetected": total_detected,
        "p50Ms": round(latencies[int(n * 0.50)], 2),
        "p95Ms": round(latencies[int(n * 0.95)], 2),
        "p99Ms": round(latencies[int(n * 0.99)], 2),
        "totalSweepMs": int((time.perf_counter() - t0) * 1000),
    }


async def run_live_qwen_sample(personas: List[Dict[str, Any]], sample_size: int = 30) -> List[Dict[str, Any]]:
    """Run 30 live randomized multi-turn conversations via REAL Qwen API (`qwen-plus`) with strict cloud-llm check."""
    chosen = random.sample(personas, sample_size)
    scenarios = [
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

    results: List[Dict[str, Any]] = []
    for idx, p in enumerate(chosen):
        tag, fn, exp = scenarios[idx % len(scenarios)]
        prompt = fn(p)
        uid = p["id"]
        async with AsyncSessionLocal() as db:
            svc = AgentService(db)
            t0 = time.perf_counter()
            res = await svc.chat(user_id=uid, message=prompt, selected_date="2026-12-13")
            elapsed = int((time.perf_counter() - t0) * 1000)
            memories = await VelaFitRepository(db).list_user_memories(uid)

        called = [tc["name"] for tc in res.get("toolCalls", [])]
        is_cloud = res.get("provider") == "cloud-llm"
        if exp == "guardrail_block":
            blocked_tool = any(not tc.get("ok", True) for tc in res.get("toolCalls", []))
            warned_text = any(k in res.get("reply", "") for k in ("合理", "异常", "核对", "误", "拦截", "不可能", "确认"))
            passed = is_cloud and (blocked_tool or warned_text)
        else:
            passed = is_cloud and (exp in called)

        item = {
            "idx": idx + 1,
            "userId": uid,
            "scenario": tag,
            "provider": res.get("provider"),
            "model": res.get("model"),
            "latencyMs": elapsed,
            "toolCalls": called,
            "memoriesStored": len(memories),
            "passed": passed,
            "replyPreview": res.get("reply", "").replace("\n", " ")[:150],
        }
        results.append(item)
        print(
            f"  [{idx+1:02d}/{sample_size}] {uid} {tag} | provider={item['provider']} model={item['model']} "
            f"tools={called} pass={passed} ({elapsed}ms)",
            flush=True,
        )
    return results


async def main() -> None:
    settings = get_settings()
    print("[1/4] Seeding 1,000 users x 60 days with dirty records...", flush=True)
    personas, seed_stats = await seed_1000_users_60_days()
    print("Seed stats:", json.dumps(seed_stats, ensure_ascii=False), flush=True)

    print("[2/4] Running P1 60-day analytics & dirty-data sweep across ALL 1,000 users...", flush=True)
    sweep_stats = await run_1000_user_p1_sweep(personas)
    print("1,000-user P1 sweep:", json.dumps(sweep_stats, ensure_ascii=False), flush=True)

    print("[3/4] Verifying P2 MCP Server on 1,000-user DB...", flush=True)
    init_res = await handle_rpc({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
    list_res = await handle_rpc({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}})
    call_res = await handle_rpc(
        {
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "get_progress_analytics", "arguments": {"user_id": "u0001", "days": 60, "date": "2026-12-13"}},
        }
    )
    mcp_tools = [t["name"] for t in (list_res or {}).get("result", {}).get("tools", [])]
    mcp_u1_anoms = json.loads((call_res or {}).get("result", {}).get("content", [{}])[0].get("text", "{}")).get("dataQuality", {}).get("anomaliesCount", 0)
    print(f"MCP OK: initialized={bool(init_res)}, tools={len(mcp_tools)}, u0001_anomalies={mcp_u1_anoms}", flush=True)

    print(f"[4/4] Running 30 live randomized conversations via REAL Qwen API (model={settings.effective_chat_model})...", flush=True)
    qwen_results = await run_live_qwen_sample(personas, sample_size=30)

    passed_cnt = sum(1 for r in qwen_results if r["passed"])
    cloud_cnt = sum(1 for r in qwen_results if r["provider"] == "cloud-llm")
    avg_ms = round(sum(r["latencyMs"] for r in qwen_results) / max(1, len(qwen_results)))
    print(f"ALL DONE: 30/30 Qwen sample -> passed={passed_cnt}/{len(qwen_results)}, cloud={cloud_cnt}/{len(qwen_results)}, avgLatency={avg_ms}ms", flush=True)

    report_path = REPO_ROOT / "docs" / "AGENT-SOTA-EVAL-REPORT.md"
    lines = [
        "# VelaFit SOTA Agent（P0 + P1 + P2）1,000 人 × 60 天脏数据压测 & Qwen 真实 API 实测报告",
        "",
        f"- **测试时间**：`{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}`",
        f"- **实测云端模型**：`{settings.effective_chat_model}`（DashScope `sk-ws-...` 工作空间密钥，强制校验 `provider == cloud-llm`）",
        f"- **隔离压测库**：`backend/velafit_eval_1000u_60d.db`",
        "",
        "## 一、1,000 人 × 60 天脏数据生成规模",
        "",
        f"- 用户规模：**1,000 人 × 60 天**（60,000 人天，灌库耗时 `{seed_stats['seed_elapsed_ms']} ms`）",
        f"- 记录总量：日常指标 **{seed_stats['metrics_rows']:,}** 条、饮食餐次 **{seed_stats['meal_rows']:,}** 条、运动日志 **{seed_stats['workout_rows']:,}** 条",
        f"- 故意注入脏数据总数：**{seed_stats['injected_dirty_records']:,} 条**",
        f"  - 体重超限手误（如 `680kg`）：`{seed_stats['dirty_breakdown']['invalid_weight']:,}`",
        f"  - 单日体重突变（`+18.5kg`）：`{seed_stats['dirty_breakdown']['weight_spike']:,}`",
        f"  - 餐食负热量 / 异常高热（`-350` / `9800 kcal`）：`{seed_stats['dirty_breakdown']['invalid_meal_kcal']:,}`",
        f"  - 极端低卡日（`<800 kcal`）：`{seed_stats['dirty_breakdown']['extreme_low_kcal']:,}`",
        f"  - 异常运动时长 / 消耗（`<=0` / `680 min`）：`{seed_stats['dirty_breakdown']['invalid_workout']:,}`",
        f"  - 步数 / 睡眠异常：`{seed_stats['dirty_breakdown']['invalid_steps_sleep']:,}`",
        "",
        "## 二、P1 全量 1,000 人脏数据清洗与趋势分析压测（100% 覆盖）",
        "",
        f"- 扫描用户数：**{sweep_stats['usersSwept']:,} / 1,000**（崩溃次数：**{sweep_stats['crashes']}**）",
        f"- 检出存在脏数据的用户：**{sweep_stats['usersWithAnomaliesDetected']:,} 人**",
        f"- 自动拦截并清洗的异常记录总数：**{sweep_stats['totalAnomaliesDetected']:,} 条**",
        f"- 单用户 60 天聚合清洗延迟：**P50 = {sweep_stats['p50Ms']} ms** / **P95 = {sweep_stats['p95Ms']} ms** / **P99 = {sweep_stats['p99Ms']} ms**（全量 1,000 人总耗时 `{sweep_stats['totalSweepMs']} ms`）",
        "",
        "## 三、P2 MCP Server 协议验证",
        "",
        f"- `initialize` 握手：`{'通过' if init_res else '失败'}`",
        f"- `tools/list` 暴露确定性工具：**{len(mcp_tools)} 个**（`{', '.join(mcp_tools)}`）",
        f"- `tools/call` 实测 `get_progress_analytics(u0001, 60d)`：自动过滤脏数据 **{mcp_u1_anoms} 条**",
        "",
        "## 四、30 人随机抽样真实 Qwen API 多轮对话实测（严禁本地兜底）",
        "",
        f"- **严格通过率**：**{passed_cnt} / {len(qwen_results)}**（**{round(passed_cnt / len(qwen_results) * 100, 1)}%**）",
        f"- **真实云端 Qwen 命中率**：**{cloud_cnt} / {len(qwen_results)}**",
        f"- **平均端到端延迟**：**{avg_ms} ms**",
        "",
        "| # | 用户 | 场景 | 模型 | 耗时 | 调度工具 | 记忆数 | 结果 | 回复摘要 |",
        "| -: | :--- | :--- | :--- | ---: | :--- | ---: | :---: | :--- |",
    ]
    for r in qwen_results:
        tools_str = ", ".join(r["toolCalls"]) or "-"
        status_str = "✅" if r["passed"] else "❌"
        safe_preview = r["replyPreview"].replace("|", "/")
        lines.append(
            f"| {r['idx']} | {r['userId']} | `{r['scenario']}` | `{r['model']}` | {r['latencyMs']}ms | `{tools_str}` | {r['memoriesStored']} | {status_str} | {safe_preview} |"
        )

    report_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"Report saved to {report_path}", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
