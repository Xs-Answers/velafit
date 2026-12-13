import json
import re
import time
from datetime import datetime
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import get_settings
from ..repositories.orea_repo import (
    OreaRepository,
    meal_record_to_group,
    plan_record_to_dict,
    workout_log_to_dict,
)
from .exercise_service import build_workout_plan, search_exercises
from .nutrition_service import CN_NUM_MAP, UNIT_GRAMS_MAP, resolve_food_nutrition

MAX_TOOL_ROUNDS = 5

MET_TABLE = [
    ("跑步", "cardio", 9.8),
    ("慢跑", "cardio", 8.0),
    ("跑", "cardio", 9.2),
    ("跳绳", "cardio", 11.2),
    ("游泳", "cardio", 8.8),
    ("泳", "cardio", 8.8),
    ("骑行", "cardio", 7.5),
    ("骑车", "cardio", 7.5),
    ("羽毛球", "cardio", 7.8),
    ("篮球", "cardio", 8.2),
    ("爬坡", "walk", 6.8),
    ("快走", "walk", 4.8),
    ("散步", "walk", 3.5),
    ("步行", "walk", 3.8),
    ("瑜伽", "walk", 3.2),
    ("拉伸", "walk", 2.8),
    ("普拉提", "strength", 4.0),
    ("撸铁", "strength", 6.0),
    ("力量", "strength", 6.0),
    ("hiit", "cardio", 10.5),
]

OPENAI_TOOLS: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "get_user_context",
            "description": "读取当前用户的身体档案、每日热量预算、今日已摄入饮食汇总、身体指标、当前训练计划与近期训练记录。",
            "parameters": {
                "type": "object",
                "properties": {"date": {"type": "string", "description": "日期 YYYY-MM-DD"}},
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_food_nutrition",
            "description": "从 Orea 1,780 条食物成分库精确查询指定克数食物的 kcal/碳水/蛋白/脂肪。严禁心算热量。",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "食物名，如 鸡胸肉、牛肉面、水煮蛋"},
                    "grams": {"type": "number", "description": "克数，默认 100"},
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "log_meal",
            "description": "一句话记录用户吃了什么：将解析出的食物和克数查库算精准热量，并持久化到数据库。",
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {"type": "string", "description": "日期 YYYY-MM-DD"},
                    "meal_type": {"type": "string", "enum": ["早餐", "午餐", "晚餐", "加餐"]},
                    "items": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "name": {"type": "string"},
                                "grams": {"type": "number"},
                            },
                            "required": ["name", "grams"],
                        },
                    },
                    "note": {"type": "string", "description": "可选备注"},
                },
                "required": ["meal_type", "items"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "log_daily_metrics",
            "description": "一句话记录用户当前的身体与日常数据：体重(kg)、饮水增量(ml)、步数、睡眠(分钟)、体脂(%)、腰围(cm)或目标体重(kg)。",
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {"type": "string", "description": "日期 YYYY-MM-DD"},
                    "weight_kg": {"type": "number", "description": "当前体重 kg"},
                    "goal_weight_kg": {"type": "number", "description": "目标体重 kg"},
                    "water_delta_ml": {"type": "integer", "description": "本次新增饮水量 ml"},
                    "steps": {"type": "integer", "description": "今日总步数"},
                    "sleep_min": {"type": "integer", "description": "昨晚睡眠总分钟数"},
                    "body_fat_pct": {"type": "number", "description": "体脂率 %"},
                    "waist_cm": {"type": "number", "description": "腰围 cm"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "log_workout",
            "description": "一句话记录用户刚完成的运动或训练（如跑步5公里30分钟、力量训练45分钟），自动按 MET 估算消耗并入库。",
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {"type": "string", "description": "日期 YYYY-MM-DD"},
                    "title": {"type": "string", "description": "运动名称，如 户外跑步、力量训练"},
                    "kind": {"type": "string", "enum": ["strength", "walk", "cardio"]},
                    "duration_min": {"type": "integer", "description": "运动时长（分钟）"},
                    "distance_km": {"type": "number", "description": "距离（公里，可选）"},
                    "kcal": {"type": "integer", "description": "消耗热量（可选，不填则自动估算）"},
                },
                "required": ["title", "duration_min"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_exercises",
            "description": "从 Orea 动作库检索合法的动作 ID、中文名、器械与目标肌群。",
            "parameters": {
                "type": "object",
                "properties": {
                    "body_part": {"type": "string"},
                    "equipment": {"type": "string"},
                    "keyword": {"type": "string"},
                    "limit": {"type": "integer"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "generate_workout_plan",
            "description": "一句话定制个性化一周训练计划（结合用户身体档案与动作库），可选择立即生效或生成预览卡。",
            "parameters": {
                "type": "object",
                "properties": {
                    "goal": {"type": "string", "description": "目标，如 7日减脂、久坐肩颈放松、薄肌训练、增肌塑形"},
                    "days_per_week": {"type": "integer", "description": "每周训练天数 2~7"},
                    "minutes_per_day": {"type": "integer", "description": "每次训练时长（分钟）"},
                    "equipment": {"type": "string", "description": "器械：无器械/哑铃/健身房"},
                    "focus_parts": {"type": "array", "items": {"type": "string"}},
                    "save_immediately": {"type": "boolean", "description": "是否直接写入激活计划，默认 false 供用户确认"},
                },
                "required": ["goal"],
            },
        },
    },
]


def _compute_targets(profile) -> Dict[str, Any]:
    s = 5 if profile.gender == "male" else -161
    bmr = 10 * profile.current_weight_kg + 6.25 * profile.height_cm - 5 * profile.age + s
    mult = {"sedentary": 1.2, "light": 1.375, "moderate": 1.55, "active": 1.725}.get(
        profile.activity_level, 1.375
    )
    tdee = round(bmr * mult)
    deficit = 300 if profile.goal_weight_kg < profile.current_weight_kg else (-250 if profile.goal_weight_kg > profile.current_weight_kg else 0)
    kcal_limit = profile.custom_kcal_limit or max(1200, round((tdee - deficit) / 10) * 10)
    macros = profile.custom_macros or {}
    return {
        "kcalLimit": kcal_limit,
        "carbMax": macros.get("carb", round((kcal_limit * 0.45) / 4)),
        "proteinMax": macros.get("protein", round((kcal_limit * 0.25) / 4)),
        "fatMax": macros.get("fat", round((kcal_limit * 0.30) / 9)),
        "bmr": round(bmr),
        "tdee": tdee,
    }


def _infer_meal_type(text: str) -> str:
    if any(k in text for k in ("早餐", "早饭", "早上")):
        return "早餐"
    if any(k in text for k in ("午餐", "午饭", "中午")):
        return "午餐"
    if any(k in text for k in ("晚餐", "晚饭", "晚上")):
        return "晚餐"
    if any(k in text for k in ("加餐", "夜宵", "宵夜", "下午茶", "零食")):
        return "加餐"
    h = datetime.now().hour
    if h < 10:
        return "早餐"
    if h < 15:
        return "午餐"
    if h < 21:
        return "晚餐"
    return "加餐"


def _estimate_workout_kcal(title: str, duration_min: int, weight_kg: float) -> tuple[str, int]:
    low = title.lower()
    for kw, kind, met in MET_TABLE:
        if kw in low:
            kcal = max(15, round(met * weight_kg * (duration_min / 60.0)))
            return kind, kcal
    return "cardio", max(20, round(6.0 * weight_kg * (duration_min / 60.0)))


class AgentService:
    """Orea Coach Agent: LLM Function-Calling loop + deterministic DB write tools + offline NLU fallback."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = OreaRepository(db)

    async def _build_user_context(self, user_id: str, date_str: str) -> Dict[str, Any]:
        profile = await self.repo.get_profile(user_id)
        targets = _compute_targets(profile)
        meals = await self.repo.get_meals_by_date(user_id, date_str)
        intake_kcal = sum(m.total_kcal for m in meals)
        intake_carb = round(sum(m.total_carb for m in meals), 1)
        intake_pro = round(sum(m.total_protein for m in meals), 1)
        intake_fat = round(sum(m.total_fat for m in meals), 1)
        plan = await self.repo.get_active_plan(user_id)
        workouts = await self.repo.get_recent_workouts(user_id, limit=5)

        return {
            "date": date_str,
            "profile": {
                "gender": profile.gender,
                "age": profile.age,
                "heightCm": profile.height_cm,
                "currentWeightKg": profile.current_weight_kg,
                "goalWeightKg": profile.goal_weight_kg,
                "activityLevel": profile.activity_level,
                "bodyFatPct": profile.body_fat_pct,
                "waistCm": profile.waist_cm,
            },
            "targets": targets,
            "todayIntake": {
                "kcal": intake_kcal,
                "carb": intake_carb,
                "protein": intake_pro,
                "fat": intake_fat,
                "remainingKcal": max(0, targets["kcalLimit"] - intake_kcal),
                "proteinGapG": round(max(0.0, targets["proteinMax"] - intake_pro), 1),
            },
            "activePlanName": plan.name if plan else None,
            "recentWorkouts": [workout_log_to_dict(w) for w in workouts],
        }

    async def _execute_tool(
        self,
        user_id: str,
        default_date: str,
        name: str,
        args: Dict[str, Any],
        actions_out: List[Dict[str, Any]],
        state_patch: Dict[str, Any],
    ) -> Dict[str, Any]:
        date_str = str(args.get("date") or default_date)

        if name == "get_user_context":
            return await self._build_user_context(user_id, date_str)

        if name == "search_food_nutrition":
            return resolve_food_nutrition(str(args.get("query") or ""), float(args.get("grams") or 100))

        if name == "search_exercises":
            ex_list = search_exercises(
                body_part=str(args.get("body_part") or ""),
                equipment=str(args.get("equipment") or ""),
                keyword=str(args.get("keyword") or ""),
                limit=int(args.get("limit") or 6),
            )
            return {"count": len(ex_list), "exercises": ex_list}

        if name == "log_meal":
            meal_type = str(args.get("meal_type") or "午餐")
            if meal_type not in ("早餐", "午餐", "晚餐", "加餐"):
                meal_type = "午餐"
            raw_items = args.get("items") or []
            resolved_items = [
                resolve_food_nutrition(str(it.get("name") or ""), float(it.get("grams") or 150))
                for it in raw_items
                if str(it.get("name") or "").strip()
            ]
            if not resolved_items:
                return {"ok": False, "error": "未提供有效食物项"}

            meal_row = await self.repo.upsert_meal_record(
                user_id=user_id,
                date_str=date_str,
                meal_type=meal_type,
                items=resolved_items,
                meal_time=datetime.now().strftime("%H:%M"),
                note=args.get("note"),
                source="agent",
                append_items=True,
            )
            group = meal_record_to_group(meal_row)
            added_kcal = sum(i["kcal"] for i in resolved_items)
            added_pro = round(sum(i["protein"] for i in resolved_items), 1)
            ctx = await self._build_user_context(user_id, date_str)

            action = {
                "type": "MEAL_LOGGED",
                "title": f"已记入{meal_type} · +{added_kcal} kcal",
                "date": date_str,
                "mealType": meal_type,
                "addedItems": resolved_items,
                "addedKcal": added_kcal,
                "addedProtein": added_pro,
                "remainingKcal": ctx["todayIntake"]["remainingKcal"],
                "mealGroup": group,
            }
            actions_out.append(action)
            state_patch.setdefault("mealsByDate", {})[date_str] = [
                meal_record_to_group(r) for r in await self.repo.get_meals_by_date(user_id, date_str)
            ]
            return {"ok": True, "logged": action, "todayIntake": ctx["todayIntake"]}

        if name == "log_daily_metrics":
            profile = await self.repo.get_profile(user_id)
            if args.get("goal_weight_kg") is not None:
                profile.goal_weight_kg = round(max(30.0, min(200.0, float(args["goal_weight_kg"]))), 1)
            row = await self.repo.upsert_daily_metric(
                user_id=user_id,
                date_str=date_str,
                steps=int(args["steps"]) if args.get("steps") is not None else None,
                water_delta_ml=int(args["water_delta_ml"]) if args.get("water_delta_ml") is not None else None,
                sleep_min=int(args["sleep_min"]) if args.get("sleep_min") is not None else None,
                weight_kg=float(args["weight_kg"]) if args.get("weight_kg") is not None else None,
                body_fat_pct=float(args["body_fat_pct"]) if args.get("body_fat_pct") is not None else None,
                waist_cm=float(args["waist_cm"]) if args.get("waist_cm") is not None else None,
            )
            metric_dict = {
                "steps": row.steps,
                "waterMl": row.water_ml,
                "sleepMin": row.sleep_min,
                "weightKg": row.weight_kg,
                "extraBurnKcal": row.extra_burn_kcal,
            }
            summary_parts = []
            if args.get("weight_kg") is not None:
                summary_parts.append(f"体重 {row.weight_kg} kg")
            if args.get("water_delta_ml") is not None:
                summary_parts.append(f"饮水 +{args['water_delta_ml']} ml（今日 {row.water_ml} ml）")
            if args.get("steps") is not None:
                summary_parts.append(f"步数 {row.steps} 步")
            if args.get("sleep_min") is not None:
                summary_parts.append(f"睡眠 {round(row.sleep_min / 60, 1)} 小时")
            if args.get("body_fat_pct") is not None:
                summary_parts.append(f"体脂 {row.body_fat_pct}%")
            if args.get("waist_cm") is not None:
                summary_parts.append(f"腰围 {row.waist_cm} cm")
            if args.get("goal_weight_kg") is not None:
                summary_parts.append(f"目标体重 {profile.goal_weight_kg} kg")

            action = {
                "type": "METRIC_UPDATED",
                "title": "身体与日常数据已同步",
                "summary": " · ".join(summary_parts) or "指标已更新",
                "date": date_str,
                "metric": metric_dict,
                "profilePatch": {
                    "currentWeightKg": profile.current_weight_kg,
                    "goalWeightKg": profile.goal_weight_kg,
                    "bodyFatPct": profile.body_fat_pct,
                    "waistCm": profile.waist_cm,
                },
            }
            actions_out.append(action)
            state_patch.setdefault("metricsByDate", {})[date_str] = metric_dict
            state_patch.setdefault("profile", {}).update(action["profilePatch"])
            return {"ok": True, "updated": action}

        if name == "log_workout":
            profile = await self.repo.get_profile(user_id)
            title = str(args.get("title") or "自由运动")
            duration_min = max(1, int(args.get("duration_min") or 30))
            inferred_kind, est_kcal = _estimate_workout_kcal(title, duration_min, profile.current_weight_kg)
            kind = str(args.get("kind") or inferred_kind)
            kcal = int(args.get("kcal") or est_kcal)
            dist = float(args["distance_km"]) if args.get("distance_km") is not None else None
            rec = await self.repo.add_workout_log(
                user_id,
                {
                    "date": date_str,
                    "weekdayLabel": "今天",
                    "title": title,
                    "kind": kind,
                    "durationMin": duration_min,
                    "completedSets": 1,
                    "totalVolumeKg": 0,
                    "kcal": kcal,
                    "distanceKm": dist,
                    "intensity": 3,
                },
            )
            log_dict = workout_log_to_dict(rec)
            action = {
                "type": "WORKOUT_LOGGED",
                "title": f"已记录 {title} · {duration_min} 分钟",
                "kcal": kcal,
                "distanceKm": dist,
                "workoutLog": log_dict,
            }
            actions_out.append(action)
            state_patch.setdefault("newWorkoutLogs", []).append(log_dict)
            return {"ok": True, "logged": action}

        if name == "generate_workout_plan":
            profile = await self.repo.get_profile(user_id)
            plan = build_workout_plan(
                goal=str(args.get("goal") or "减脂塑形"),
                days_per_week=int(args.get("days_per_week") or 4),
                minutes_per_day=int(args.get("minutes_per_day") or 30),
                equipment=str(args.get("equipment") or ""),
                focus_parts=list(args.get("focus_parts") or []),
                gender=profile.gender,
                current_weight_kg=profile.current_weight_kg,
                goal_weight_kg=profile.goal_weight_kg,
            )
            save_now = bool(args.get("save_immediately", False))
            saved_row = await self.repo.save_workout_plan(
                user_id, plan, source="agent", activate=save_now
            )
            plan_out = plan_record_to_dict(saved_row)
            action = {
                "type": "PLAN_GENERATED",
                "title": plan_out["name"],
                "applied": save_now,
                "plan": plan_out,
            }
            actions_out.append(action)
            if save_now:
                state_patch["plan"] = plan_out
            return {"ok": True, "applied": save_now, "plan": plan_out}

        return {"error": f"Unknown tool: {name}"}

    def _parse_local_foods(self, text: str) -> List[Dict[str, Any]]:
        """Extract food names and grams from natural Chinese sentences for zero-key fallback."""
        cleaned = re.sub(
            r"(?:今天|昨天|刚才|刚刚|我|早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|夜宵|吃了|喝了|吃过|喝过|吃|喝|还有|以及|搭配|配了|一个劲)",
            " ",
            text,
        )
        # Remove metric/workout clauses so they aren't mistaken for foods
        cleaned = re.sub(r"体重\s*\d+(?:\.\d+)?\s*(?:kg|公斤|斤)?", " ", cleaned, flags=re.I)
        cleaned = re.sub(r"\d+(?:\.\d+)?\s*(?:ml|毫升|升|步|公里|km|小时|分钟)", " ", cleaned, flags=re.I)
        parts = [p.strip("，。！？、；;+＋ ") for p in re.split(r"[，,、；;+＋和与跟\s]+", cleaned) if p.strip()]

        items: List[Dict[str, Any]] = []
        for seg in parts:
            if len(seg) < 2 or any(k in seg for k in ("计划", "定制", "训练", "睡", "体重", "体脂", "腰围", "步数", "喝水", "跑")):
                continue
            grams = None
            m_g = re.search(r"(\d+(?:\.\d+)?)\s*(?:g|克|ml|毫升)", seg, flags=re.I)
            if m_g:
                grams = float(m_g.group(1))
                name = re.sub(r"(\d+(?:\.\d+)?)\s*(?:g|克|ml|毫升)", "", seg, flags=re.I).strip()
            else:
                m_u = re.search(r"([半一二两三四五六\d]+(?:\.\d+)?)\s*([碗份盘杯瓶个颗根片勺把块盒袋])", seg)
                if m_u:
                    raw_num, unit = m_u.group(1), m_u.group(2)
                    qty = CN_NUM_MAP.get(raw_num) or float(raw_num)
                    grams = qty * UNIT_GRAMS_MAP.get(unit, 150)
                    name = seg.replace(m_u.group(0), "").strip()
                else:
                    name = seg
            name = re.sub(r"^[了的个只杯碗份]+", "", name).strip()
            if len(name) < 2:
                continue
            if grams is None:
                if any(k in name for k in ("面", "粉", "粥")):
                    grams = 380
                elif any(k in name for k in ("饭", "沙拉", "便当")):
                    grams = 220
                elif any(k in name for k in ("蛋",)):
                    grams = 55
                elif any(k in name for k in ("奶", "咖啡", "拿铁", "豆浆")):
                    grams = 250
                else:
                    grams = 150
            items.append({"name": name, "grams": round(grams)})
            if len(items) >= 6:
                break
        return items

    async def _run_local_fallback(
        self,
        user_id: str,
        date_str: str,
        message: str,
        mode: str,
        tool_calls_log: List[Dict[str, Any]],
        actions_out: List[Dict[str, Any]],
        state_patch: Dict[str, Any],
    ) -> str:
        text = message.strip()
        replies: List[str] = []

        async def invoke(tname: str, targs: Dict[str, Any]) -> Dict[str, Any]:
            res = await self._execute_tool(user_id, date_str, tname, targs, actions_out, state_patch)
            tool_calls_log.append({"name": tname, "args": targs, "ok": bool(res.get("ok", True))})
            return res

        # 1. Daily body & lifestyle metrics extraction
        metric_args: Dict[str, Any] = {"date": date_str}
        m_w = re.search(r"(?:体重|称了|重)\s*(\d{2,3}(?:\.\d+)?)\s*(kg|公斤|斤)?", text, flags=re.I)
        if m_w:
            val = float(m_w.group(1))
            if m_w.group(2) == "斤" or val > 105:
                val = round(val / 2.0, 1)
            metric_args["weight_kg"] = val

        m_gw = re.search(r"目标(?:体重)?(?:改成|设为|调成|定为|为|是)?\s*(\d{2,3}(?:\.\d+)?)\s*(kg|公斤|斤)?", text, flags=re.I)
        if m_gw:
            val = float(m_gw.group(1))
            if m_gw.group(2) == "斤" or val > 105:
                val = round(val / 2.0, 1)
            metric_args["goal_weight_kg"] = val

        m_water = re.search(r"(?:喝了?|饮水|补水)\s*(\d+(?:\.\d+)?)\s*(ml|毫升|l|升|杯)?(?:水)?", text, flags=re.I)
        if m_water and ("水" in text or (m_water.group(2) and m_water.group(2).lower() in ("ml", "毫升", "l", "升"))):
            val = float(m_water.group(1))
            unit = (m_water.group(2) or "ml").lower()
            if unit in ("l", "升"):
                val *= 1000
            elif unit == "杯":
                val *= 250
            metric_args["water_delta_ml"] = int(round(val))

        m_steps = re.search(r"(?:走了?|步数)\s*(\d{3,6})\s*步?", text)
        if m_steps:
            metric_args["steps"] = int(m_steps.group(1))

        m_sleep = re.search(r"(?:睡了?|睡眠)\s*(\d+(?:\.\d+)?)\s*(?:小时|h|个钟)", text, flags=re.I)
        if m_sleep:
            metric_args["sleep_min"] = int(round(float(m_sleep.group(1)) * 60))

        m_bf = re.search(r"体脂(?:率)?\s*(\d{1,2}(?:\.\d+)?)\s*%?", text)
        if m_bf:
            metric_args["body_fat_pct"] = float(m_bf.group(1))

        m_waist = re.search(r"腰围\s*(\d{2,3}(?:\.\d+)?)\s*(?:cm|厘米)?", text, flags=re.I)
        if m_waist:
            metric_args["waist_cm"] = float(m_waist.group(1))

        if len(metric_args) > 1:
            res = await invoke("log_daily_metrics", metric_args)
            replies.append(f"已帮你记录今日数据：{res['updated']['summary']}。")

        # 2. Workout logging extraction
        m_wk = re.search(r"(?:刚|今天|刚才)?(?:跑了?|慢跑|骑行|骑车|游泳|跳绳|快走|散步|瑜伽|撸铁|力量训练|打羽毛球|打篮球)", text)
        if m_wk and not any(k in text for k in ("计划", "定制", "帮我")):
            title = m_wk.group(0).lstrip("刚今天刚才")
            if title.startswith("跑"):
                title = "户外跑步"
            m_min = re.search(r"(\d+)\s*(?:分钟|min)", text, flags=re.I)
            m_km = re.search(r"(\d+(?:\.\d+)?)\s*(?:公里|km)", text, flags=re.I)
            duration = int(m_min.group(1)) if m_min else (int(float(m_km.group(1)) * 6) if m_km else 30)
            wk_args: Dict[str, Any] = {"date": date_str, "title": title, "duration_min": duration}
            if m_km:
                wk_args["distance_km"] = float(m_km.group(1))
            res = await invoke("log_workout", wk_args)
            replies.append(
                f"已记入运动日志「{title}」{duration} 分钟，按你的体重估算消耗约 {res['logged']['kcal']} kcal。"
            )

        # 3. Meal logging extraction
        is_meal_intent = any(k in text for k in ("吃了", "喝了", "早餐", "早饭", "午餐", "午饭", "晚餐", "晚饭", "加餐", "夜宵", "宵夜")) and not (
            len(metric_args) > 1 and "喝" in text and "水" in text and "吃" not in text
        )
        if is_meal_intent:
            parsed_foods = self._parse_local_foods(text)
            if parsed_foods:
                meal_type = _infer_meal_type(text)
                res = await invoke(
                    "log_meal",
                    {"date": date_str, "meal_type": meal_type, "items": parsed_foods, "note": text[:120]},
                )
                if res.get("ok"):
                    lg = res["logged"]
                    names = " + ".join(f"{i['name']}{i['portion_g']}g" for i in lg["addedItems"])
                    replies.append(
                        f"已从 Orea 食物库精准核算并记入{meal_type}：{names}，合计 {lg['addedKcal']} kcal（蛋白 {lg['addedProtein']}g）。"
                        f"今日剩余预算 {lg['remainingKcal']} kcal。"
                    )

        # 4. Workout plan generation intent
        is_plan_intent = mode == "generate_plan" or any(
            k in text for k in ("计划", "定制", "课表", "想练", "肩颈", "薄肌", "减脂", "增肌", "分化", "每天练", "每周", "塑形")
        )
        if is_plan_intent and not replies:
            m_days = re.search(r"([2-7一二三四五六七])\s*[日天练次]", text)
            cn_days = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7}
            days_pw = 5 if ("7日" in text or "七日" in text or "一周" in text) else 4
            if m_days:
                raw_d = m_days.group(1)
                days_pw = cn_days.get(raw_d, int(raw_d) if raw_d.isdigit() else 4)
                if days_pw == 7 and "每天" not in text:
                    days_pw = 5
            if "每天" in text:
                days_pw = 7 if any(k in text for k in ("肩颈", "拉伸", "10分钟", "15分钟")) else 5
            m_mins = re.search(r"(\d{1,2})\s*分钟", text)
            mins_pd = int(m_mins.group(1)) if m_mins else 30
            eq = "无器械" if any(k in text for k in ("无器械", "徒手", "在家", "居家", "宿舍", "肩颈")) else ("哑铃" if "哑铃" in text else "")
            res = await invoke(
                "generate_workout_plan",
                {
                    "goal": text[:40],
                    "days_per_week": days_pw,
                    "minutes_per_day": mins_pd,
                    "equipment": eq,
                    "save_immediately": False,
                },
            )
            plan = res["plan"]
            active_days = [d for d in plan["days"] if d["enabled"]]
            preview = "；".join(f"周{d['weekday']}「{d['title']}」" for d in active_days[:4])
            replies.append(
                f"已为你定制《{plan['name']}》（每周 {len(active_days)} 练，每次约 {mins_pd} 分钟）：{preview}。"
                f"你可以直接点击下方卡片的「一键应用到课表」立即生效，或告诉我需要微调的部位与器械。"
            )

        if replies:
            return "\n".join(replies)

        # Default contextual advice
        ctx = await invoke("get_user_context", {"date": date_str})
        ti = ctx["todayIntake"]
        return (
            f"我随时在线！你今日已摄入 {ti['kcal']} kcal（还剩 {ti['remainingKcal']} kcal 预算，蛋白差额 {ti['proteinGapG']}g）。"
            f"你可以直接对我说：\n"
            f"• 「帮我定制7日减脂计划，每天30分钟」\n"
            f"• 「中午吃了一碗牛肉面和一个水煮蛋」\n"
            f"• 「今天体重67.8kg，喝了500ml水，昨晚睡了7小时」"
        )

    async def _run_openai_loop(
        self,
        user_id: str,
        date_str: str,
        system_prompt: str,
        history_messages: List[Dict[str, str]],
        user_message: str,
        tool_calls_log: List[Dict[str, Any]],
        actions_out: List[Dict[str, Any]],
        state_patch: Dict[str, Any],
    ) -> tuple[str, str]:
        settings = get_settings()
        model = settings.effective_chat_model
        messages: List[Dict[str, Any]] = [{"role": "system", "content": system_prompt}]
        messages.extend(history_messages[-8:])
        messages.append({"role": "user", "content": user_message})

        async with httpx.AsyncClient(timeout=28.0) as client:
            for _ in range(MAX_TOOL_ROUNDS):
                resp = await client.post(
                    f"{settings.effective_openai_base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {settings.effective_openai_key}"},
                    json={
                        "model": model,
                        "temperature": 0.35,
                        "messages": messages,
                        "tools": OPENAI_TOOLS,
                        "tool_choice": "auto",
                    },
                )
                if not resp.is_success:
                    raise RuntimeError(f"LLM HTTP {resp.status_code}: {resp.text[:200]}")
                msg = resp.json()["choices"][0]["message"]
                tool_calls = msg.get("tool_calls") or []
                if not tool_calls:
                    return (msg.get("content") or "").strip() or "已处理完成，请查看上方卡片。", model

                messages.append(msg)
                for tc in tool_calls:
                    fn_name = tc.get("function", {}).get("name", "")
                    try:
                        fn_args = json.loads(tc.get("function", {}).get("arguments") or "{}")
                    except Exception:
                        fn_args = {}
                    result = await self._execute_tool(
                        user_id, date_str, fn_name, fn_args, actions_out, state_patch
                    )
                    tool_calls_log.append({"name": fn_name, "args": fn_args, "ok": bool(result.get("ok", True))})
                    messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": tc.get("id", ""),
                            "content": json.dumps(result, ensure_ascii=False),
                        }
                    )
        return "已完成全部数据记录与计划编排，请查看下方确认卡片。", model

    async def chat(
        self,
        user_id: str,
        message: str,
        *,
        session_id: Optional[str] = None,
        selected_date: Optional[str] = None,
        mode: str = "chat",
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        date_str = selected_date or datetime.now().strftime("%Y-%m-%d")
        clean_msg = message.strip() or "帮我看看今天的饮食和训练安排"

        session = await self.repo.get_or_create_agent_session(user_id, session_id, clean_msg)
        prior_rows = await self.repo.get_session_messages(user_id, session.id, limit=12)
        history = [{"role": m.role, "content": m.content} for m in prior_rows]

        await self.repo.append_agent_message(session.id, user_id, "user", clean_msg)

        ctx = await self._build_user_context(user_id, date_str)
        system_prompt = (
            "你是 Orea（吃 + 练）App 的首席 AI 营养与训练教练 Agent。\n"
            "你深度了解用户档案、1,780 条食物库与 1,324 条动作库，拥有直接读写数据库的确定性工具。\n"
            "铁律：\n"
            "1. 当用户说自己吃了什么，必须调用 `log_meal` 工具落库（严禁自己心算热量）。\n"
            "2. 当用户报体重、喝水、步数、睡眠、体脂、腰围或目标体重，必须调用 `log_daily_metrics` 工具落库。\n"
            "3. 当用户说自己刚跑了步/做了运动，必须调用 `log_workout` 工具落库。\n"
            "4. 当用户要定制训练计划（如7日减脂、肩颈放松、薄肌训练），必须调用 `generate_workout_plan` 工具。\n"
            "5. 一句话里包含多个意图时，可以并行调用多个工具一次性完成。\n"
            "6. 回复温暖、专业、精炼（120~220字），绝不提付费或会员。\n"
            f"当前用户实时上下文：{json.dumps(ctx, ensure_ascii=False)}"
        )

        tool_calls_log: List[Dict[str, Any]] = []
        actions_out: List[Dict[str, Any]] = []
        state_patch: Dict[str, Any] = {}
        provider = "local-coach"
        model = "orea-deterministic-agent"

        settings = get_settings()
        if settings.effective_openai_key:
            try:
                reply, model = await self._run_openai_loop(
                    user_id, date_str, system_prompt, history, clean_msg, tool_calls_log, actions_out, state_patch
                )
                provider = "cloud-llm"
            except Exception:
                reply = await self._run_local_fallback(
                    user_id, date_str, clean_msg, mode, tool_calls_log, actions_out, state_patch
                )
        else:
            reply = await self._run_local_fallback(
                user_id, date_str, clean_msg, mode, tool_calls_log, actions_out, state_patch
            )

        latency_ms = int((time.perf_counter() - t0) * 1000)
        await self.repo.append_agent_message(
            session.id,
            user_id,
            "assistant",
            reply,
            tool_calls=tool_calls_log,
            actions=actions_out,
            provider=provider,
            model=model,
            latency_ms=latency_ms,
        )
        await self.db.commit()

        suggested_plan = next((a["plan"] for a in actions_out if a["type"] == "PLAN_GENERATED"), None)
        return {
            "ok": True,
            "sessionId": session.id,
            "reply": reply,
            "actions": actions_out,
            "statePatch": state_patch,
            "suggestedPlan": suggested_plan,
            "toolCalls": tool_calls_log,
            "provider": provider,
            "model": model,
            "latencyMs": latency_ms,
        }

    async def chat_stream(
        self,
        user_id: str,
        message: str,
        *,
        session_id: Optional[str] = None,
        selected_date: Optional[str] = None,
        mode: str = "chat",
    ):
        """Async generator emitting real-time SSE events (status -> tool -> delta -> done)."""
        import asyncio

        def _sse(event: str, data: Dict[str, Any]) -> str:
            return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

        t0 = time.perf_counter()
        yield _sse("status", {"stage": "context", "text": "正在读取你的档案、今日热量缺口与课表…"})

        date_str = selected_date or datetime.now().strftime("%Y-%m-%d")
        clean_msg = message.strip() or "帮我看看今天的饮食和训练安排"
        session = await self.repo.get_or_create_agent_session(user_id, session_id, clean_msg)
        prior_rows = await self.repo.get_session_messages(user_id, session.id, limit=12)
        history = [{"role": m.role, "content": m.content} for m in prior_rows]
        await self.repo.append_agent_message(session.id, user_id, "user", clean_msg)

        ctx = await self._build_user_context(user_id, date_str)
        yield _sse("status", {"stage": "reasoning", "text": "正在分析意图并调度 Orea 确定性工具…"})

        system_prompt = (
            "你是 Orea（吃 + 练）App 的首席 AI 营养与训练教练 Agent。\n"
            "你深度了解用户档案、1,780 条食物库与 1,324 条动作库，拥有直接读写数据库的确定性工具。\n"
            "铁律：\n"
            "1. 当用户说自己吃了什么，必须调用 `log_meal` 工具落库（严禁自己心算热量）。\n"
            "2. 当用户报体重、喝水、步数、睡眠、体脂、腰围或目标体重，必须调用 `log_daily_metrics` 工具落库。\n"
            "3. 当用户说自己刚跑了步/做了运动，必须调用 `log_workout` 工具落库。\n"
            "4. 当用户要定制训练计划（如7日减脂、肩颈放松、薄肌训练），必须调用 `generate_workout_plan` 工具。\n"
            "5. 一句话里包含多个意图时，可以并行调用多个工具一次性完成。\n"
            "6. 回复温暖、专业、精炼（120~220字），绝不提付费或会员。\n"
            f"当前用户实时上下文：{json.dumps(ctx, ensure_ascii=False)}"
        )

        tool_calls_log: List[Dict[str, Any]] = []
        actions_out: List[Dict[str, Any]] = []
        state_patch: Dict[str, Any] = {}
        provider = "local-coach"
        model = "orea-deterministic-agent"
        reply = ""

        settings = get_settings()
        if settings.effective_openai_key:
            try:
                reply, model = await self._run_openai_loop(
                    user_id, date_str, system_prompt, history, clean_msg, tool_calls_log, actions_out, state_patch
                )
                provider = "cloud-llm"
            except Exception:
                reply = await self._run_local_fallback(
                    user_id, date_str, clean_msg, mode, tool_calls_log, actions_out, state_patch
                )
        else:
            reply = await self._run_local_fallback(
                user_id, date_str, clean_msg, mode, tool_calls_log, actions_out, state_patch
            )

        for tc in tool_calls_log:
            yield _sse("tool", {"name": tc["name"], "ok": tc["ok"]})

        # Stream reply text in smooth chunks for immediate visual cadence
        chunk_size = 12
        for i in range(0, len(reply), chunk_size):
            yield _sse("delta", {"text": reply[i : i + chunk_size]})
            await asyncio.sleep(0.015)

        latency_ms = int((time.perf_counter() - t0) * 1000)
        await self.repo.append_agent_message(
            session.id,
            user_id,
            "assistant",
            reply,
            tool_calls=tool_calls_log,
            actions=actions_out,
            provider=provider,
            model=model,
            latency_ms=latency_ms,
        )
        await self.db.commit()

        suggested_plan = next((a["plan"] for a in actions_out if a["type"] == "PLAN_GENERATED"), None)
        yield _sse(
            "done",
            {
                "ok": True,
                "sessionId": session.id,
                "reply": reply,
                "actions": actions_out,
                "statePatch": state_patch,
                "suggestedPlan": suggested_plan,
                "toolCalls": tool_calls_log,
                "provider": provider,
                "model": model,
                "latencyMs": latency_ms,
            },
        )
