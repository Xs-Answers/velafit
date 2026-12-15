from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from ..repositories.velafit_repo import VelaFitRepository, workout_log_to_dict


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


def normalize_date(value: str | None, *, fallback: datetime | None = None) -> str:
    """Accept only a valid calendar date; otherwise use the server's current day."""
    if value:
        try:
            return datetime.strptime(str(value)[:10], "%Y-%m-%d").strftime("%Y-%m-%d")
        except ValueError:
            pass
    return (fallback or datetime.now()).strftime("%Y-%m-%d")


def compute_targets(profile: Any) -> dict[str, Any]:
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


def infer_meal_type(text: str, *, now: datetime | None = None) -> str:
    if any(k in text for k in ("早餐", "早饭", "早上")):
        return "早餐"
    if any(k in text for k in ("午餐", "午饭", "中午")):
        return "午餐"
    if any(k in text for k in ("晚餐", "晚饭", "晚上")):
        return "晚餐"
    if any(k in text for k in ("加餐", "夜宵", "宵夜", "下午茶", "零食")):
        return "加餐"
    h = (now or datetime.now()).hour
    if h < 10:
        return "早餐"
    if h < 15:
        return "午餐"
    if h < 21:
        return "晚餐"
    return "加餐"


def estimate_workout_kcal(title: str, duration_min: int, weight_kg: float) -> tuple[str, int]:
    low = title.lower()
    for kw, kind, met in MET_TABLE:
        if kw in low:
            return kind, max(15, round(met * weight_kg * (duration_min / 60.0)))
    return "cardio", max(20, round(6.0 * weight_kg * (duration_min / 60.0)))


class AgentContextBuilder:
    """构建模型可见的只读上下文与长周期分析；不写业务表。"""

    def __init__(self, repo: VelaFitRepository) -> None:
        self.repo = repo

    async def build(self, user_id: str, date_str: str) -> dict[str, Any]:
        profile = await self.repo.get_profile(user_id)
        targets = compute_targets(profile)
        meals = await self.repo.get_meals_by_date(user_id, date_str)
        intake_kcal = sum(m.total_kcal for m in meals)
        intake_carb = round(sum(m.total_carb for m in meals), 1)
        intake_pro = round(sum(m.total_protein for m in meals), 1)
        intake_fat = round(sum(m.total_fat for m in meals), 1)
        plan = await self.repo.get_active_plan(user_id)
        workouts = await self.repo.get_recent_workouts(user_id, limit=5)
        memories = await self.repo.list_user_memories(user_id)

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
            "todayMeals": [
                {
                    "mealType": m.meal_type,
                    "time": m.meal_time,
                    "dish": m.dish_name,
                    "totalKcal": m.total_kcal,
                    "totalProtein": round(m.total_protein, 1),
                    "note": m.note,
                    "items": [
                        {
                            "name": it.name,
                            "grams": it.portion_g,
                            "kcal": it.kcal,
                            "protein": round(it.protein, 1),
                        }
                        for it in (m.items or [])
                    ],
                }
                for m in meals
            ],
            "activePlanName": plan.name if plan else None,
            "recentWorkouts": [workout_log_to_dict(w) for w in workouts],
            "longTermMemories": [
                {"category": m.category, "key": m.memory_key, "content": m.content}
                for m in memories
            ],
        }

    async def progress(self, user_id: str, end_date: str, days: int = 14) -> dict[str, Any]:
        """Trend analysis + deterministic dirty-data filtering. Read-only."""
        days = max(7, min(60, int(days or 14)))
        end_date = normalize_date(end_date)
        end_dt = datetime.strptime(end_date, "%Y-%m-%d")
        start_date = (end_dt - timedelta(days=days - 1)).strftime("%Y-%m-%d")

        profile = await self.repo.get_profile(user_id)
        targets = compute_targets(profile)
        metrics = await self.repo.get_metrics_in_range(user_id, start_date, end_date)
        meals = await self.repo.get_meals_in_range(user_id, start_date, end_date)
        workouts = await self.repo.get_workouts_in_range(user_id, start_date, end_date)
        anomalies: list[dict[str, Any]] = []

        clean_weights: list[tuple[str, float]] = []
        clean_steps: list[int] = []
        clean_sleep: list[int] = []
        last_valid_w: float | None = None
        for metric in metrics:
            w = metric.weight_kg
            if w is not None:
                if w < 30.0 or w > 220.0:
                    anomalies.append({"date": metric.record_date, "type": "invalid_weight", "value": w, "reason": "体重超出合理生理范围(30~220kg)，已自动剔除"})
                elif last_valid_w is not None and abs(w - last_valid_w) > 8.0:
                    anomalies.append({"date": metric.record_date, "type": "weight_spike", "value": w, "reason": f"单日体重突变 {round(w - last_valid_w, 1)}kg，疑似录错已剔除"})
                else:
                    clean_weights.append((metric.record_date, w))
                    last_valid_w = w
            if metric.steps not in (None, 0):
                if metric.steps < 0 or metric.steps > 100000:
                    anomalies.append({"date": metric.record_date, "type": "invalid_steps", "value": metric.steps, "reason": "步数异常(<0或>10万)，已剔除"})
                else:
                    clean_steps.append(metric.steps)
            if metric.sleep_min not in (None, 0):
                if metric.sleep_min < 0 or metric.sleep_min > 1080:
                    anomalies.append({"date": metric.record_date, "type": "invalid_sleep", "value": metric.sleep_min, "reason": "睡眠时长异常，已剔除"})
                else:
                    clean_sleep.append(metric.sleep_min)

        daily_meal_map: dict[str, dict[str, float]] = {}
        for meal in meals:
            if meal.total_kcal < 0 or meal.total_kcal > 6000:
                anomalies.append({"date": meal.record_date, "type": "invalid_meal_kcal", "value": meal.total_kcal, "reason": f"{meal.meal_type}热量异常({meal.total_kcal}kcal)，已剔除"})
                continue
            bucket = daily_meal_map.setdefault(meal.record_date, {"kcal": 0.0, "protein": 0.0, "carb": 0.0, "fat": 0.0})
            bucket["kcal"] += meal.total_kcal
            bucket["protein"] += meal.total_protein
            bucket["carb"] += meal.total_carb
            bucket["fat"] += meal.total_fat

        clean_day_kcals: list[float] = []
        clean_day_pros: list[float] = []
        starvation_days = 0
        protein_hit_days = 0
        for d_str, agg in daily_meal_map.items():
            if agg["kcal"] > 8000:
                anomalies.append({"date": d_str, "type": "absurd_daily_kcal", "value": round(agg["kcal"]), "reason": "单日总热量 >8000kcal，疑似重复录入已剔除"})
                continue
            if 0 < agg["kcal"] < 800:
                starvation_days += 1
                anomalies.append({"date": d_str, "type": "extreme_low_kcal", "value": round(agg["kcal"]), "reason": "单日摄入 <800kcal，存在漏记或过度节食风险"})
            clean_day_kcals.append(agg["kcal"])
            clean_day_pros.append(agg["protein"])
            if agg["protein"] >= targets["proteinMax"] * 0.85:
                protein_hit_days += 1

        clean_workouts = []
        for wk in workouts:
            if wk.duration_min <= 0 or wk.duration_min > 360:
                anomalies.append({"date": wk.record_date, "type": "invalid_workout_duration", "value": wk.duration_min, "reason": f"运动「{wk.title}」时长异常({wk.duration_min}min)，已剔除"})
                continue
            if wk.kcal < 0 or wk.kcal > 4000:
                anomalies.append({"date": wk.record_date, "type": "invalid_workout_kcal", "value": wk.kcal, "reason": f"运动「{wk.title}」消耗异常({wk.kcal}kcal)，已剔除"})
                continue
            clean_workouts.append(wk)

        weight_delta = round(clean_weights[-1][1] - clean_weights[0][1], 2) if len(clean_weights) >= 2 else 0.0
        weeks_span = max(1.0, days / 7.0)
        weight_slope_per_week = round(weight_delta / weeks_span, 2)
        avg_kcal = round(sum(clean_day_kcals) / len(clean_day_kcals)) if clean_day_kcals else 0
        avg_pro = round(sum(clean_day_pros) / len(clean_day_pros), 1) if clean_day_pros else 0.0
        protein_adherence_pct = round((protein_hit_days / len(clean_day_kcals)) * 100) if clean_day_kcals else 0
        avg_burn_per_session = round(sum(w.kcal for w in clean_workouts) / len(clean_workouts)) if clean_workouts else 0

        return {
            "ok": True,
            "window": {"startDate": start_date, "endDate": end_date, "days": days},
            "weight": {
                "validPoints": len(clean_weights),
                "startKg": clean_weights[0][1] if clean_weights else profile.current_weight_kg,
                "endKg": clean_weights[-1][1] if clean_weights else profile.current_weight_kg,
                "deltaKg": weight_delta,
                "slopeKgPerWeek": weight_slope_per_week,
            },
            "nutrition": {
                "loggedDays": len(clean_day_kcals),
                "avgDailyKcal": avg_kcal,
                "targetKcal": targets["kcalLimit"],
                "avgDailyProteinG": avg_pro,
                "targetProteinG": targets["proteinMax"],
                "proteinAdherencePct": protein_adherence_pct,
                "starvationDays": starvation_days,
            },
            "training": {
                "validSessions": len(clean_workouts),
                "sessionsPerWeek": round(len(clean_workouts) / weeks_span, 1),
                "totalDurationMin": sum(w.duration_min for w in clean_workouts),
                "totalBurnKcal": sum(w.kcal for w in clean_workouts),
                "avgBurnPerSession": avg_burn_per_session,
                "totalVolumeKg": round(sum(w.total_volume_kg for w in clean_workouts), 1),
            },
            "lifestyle": {
                "avgSteps": round(sum(clean_steps) / len(clean_steps)) if clean_steps else 0,
                "avgSleepHours": round((sum(clean_sleep) / len(clean_sleep)) / 60.0, 1) if clean_sleep else 0.0,
            },
            "dataQuality": {
                "anomaliesCount": len(anomalies),
                "anomaliesSample": anomalies[:8],
            },
        }
