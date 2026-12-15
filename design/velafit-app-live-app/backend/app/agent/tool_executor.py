from __future__ import annotations

import copy
import json
from datetime import datetime
from typing import Any, Awaitable, Callable
import uuid

from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from ..repositories.velafit_repo import (
    VelaFitRepository,
    meal_record_to_group,
    plan_record_to_dict,
    workout_log_to_dict,
)
from ..services.exercise_service import build_workout_plan, search_exercises
from ..services.nutrition_service import resolve_food_nutrition
from .context import AgentContextBuilder, estimate_workout_kcal, infer_meal_type
from .contracts import ToolOutcome, TurnState
from .schemas import (
    GenerateWorkoutPlanArgs,
    GetUserContextArgs,
    LogDailyMetricsArgs,
    LogMealArgs,
    LogWorkoutArgs,
    ProgressAnalyticsArgs,
    SaveUserMemoryArgs,
    SearchExercisesArgs,
    SearchFoodArgs,
    TOOL_DEFINITIONS_BY_NAME,
    ToolArgs,
    UpdateDailyGoalsArgs,
    UpdateMealArgs,
)


INJURY_RISK_KEYWORDS: dict[str, list[str]] = {
    "膝": ["深蹲", "箭步蹲", "弓步", "跳跃", "波比", "跑", "腿举", "蛙跳", "squat", "lunge", "jump"],
    "腰": ["硬拉", "仰卧起坐", "早安式", "卷腹", "大重量", "deadlift", "sit-up", "good morning"],
    "肩": ["推举", "过头", "侧平举", "臂屈伸", "抓举", "overhead", "press", "dip", "upright"],
    "腕": ["俯卧撑", "平板支撑", "卧推", "倒立", "push-up", "bench", "plank"],
}

Handler = Callable[[TurnState, ToolArgs], Awaitable[ToolOutcome]]


class ToolExecutor:
    """Single write boundary for both the LLM loop, local fallback, REST and MCP."""

    def __init__(self, db: AsyncSession, repo: VelaFitRepository, context: AgentContextBuilder) -> None:
        self.db = db
        self.repo = repo
        self.context = context
        self._handlers: dict[str, Handler] = {
            "get_user_context": self._get_user_context,
            "search_food_nutrition": self._search_food_nutrition,
            "log_meal": self._log_meal,
            "update_meal": self._update_meal,
            "log_daily_metrics": self._log_daily_metrics,
            "log_workout": self._log_workout,
            "search_exercises": self._search_exercises,
            "generate_workout_plan": self._generate_workout_plan,
            "save_user_memory": self._save_user_memory,
            "get_progress_analytics": self._get_progress_analytics,
            "update_daily_goals": self._update_daily_goals,
        }

    async def execute(
        self,
        state: TurnState,
        name: str,
        raw_args: dict[str, Any] | None = None,
        *,
        audit_name: str | None = None,
    ) -> dict[str, Any]:
        """Validate -> dedupe -> execute -> project action/patch. Never raises for bad model args."""
        audit = audit_name or name
        args_in = dict(raw_args or {})
        definition = TOOL_DEFINITIONS_BY_NAME.get(name)
        if definition is None:
            error = f"Unknown tool: {name}"
            state.record_tool(audit, args_in, False, error=error)
            return {"ok": False, "error": error}
        if "date" in definition.input_model.model_fields and not args_in.get("date"):
            args_in["date"] = state.date_str
        try:
            parsed = definition.input_model.model_validate(args_in)
        except ValidationError as exc:
            details = [
                {"field": ".".join(str(p) for p in err["loc"]), "message": err["msg"]}
                for err in exc.errors()[:8]
            ]
            compact = "; ".join(f"{d['field']}: {d['message']}" for d in details)
            state.record_tool(audit, args_in, False, error="validation_failed")
            return {
                "ok": False,
                "guardrailBlocked": True,
                "error": f"工具参数校验失败：{compact}",
                "invalidArguments": details,
            }

        normalized = parsed.model_dump(mode="json", exclude_none=True)
        cache_key = name + "::" + json.dumps(normalized, ensure_ascii=False, sort_keys=True)
        if definition.mutating and cache_key in state.completed_writes:
            cached = copy.deepcopy(state.completed_writes[cache_key])
            cached["deduplicated"] = True
            state.record_tool(audit, normalized, True, deduplicated=True)
            return cached

        if definition.mutating:
            state.attempted_mutations += 1
        handler = self._handlers.get(name)
        if handler is None:
            error = f"Tool handler not registered: {name}"
            state.record_tool(audit, normalized, False, error=error)
            return {"ok": False, "error": error}

        # Do not convert DB/runtime failures into ordinary tool output here: if a
        # flush fails, the session may need a rollback and the turn must abort.
        outcome = await handler(state, parsed)
        data = copy.deepcopy(outcome.data)
        if outcome.action:
            state.actions.append(outcome.action)
        if outcome.patch:
            state.merge_patch(outcome.patch)
        if outcome.mutated:
            state.successful_mutations += 1
        ok = bool(data.get("ok", not data.get("error")))
        if definition.mutating and ok:
            state.completed_writes[cache_key] = copy.deepcopy(data)
        state.record_tool(audit, normalized, ok, error=None if ok else str(data.get("error") or "error"))
        return data

    async def _get_user_context(self, state: TurnState, args: GetUserContextArgs) -> ToolOutcome:
        date_str = args.date or state.date_str
        return ToolOutcome(data=await self.context.build(state.user_id, date_str))

    async def _search_food_nutrition(self, state: TurnState, args: SearchFoodArgs) -> ToolOutcome:
        return ToolOutcome(data=resolve_food_nutrition(args.query, args.grams))

    async def _search_exercises(self, state: TurnState, args: SearchExercisesArgs) -> ToolOutcome:
        found = search_exercises(
            body_part=args.body_part or "",
            equipment=args.equipment or "",
            keyword=args.keyword or "",
            limit=args.limit,
        )
        return ToolOutcome(data={"count": len(found), "exercises": found})

    async def _log_meal(self, state: TurnState, args: LogMealArgs) -> ToolOutcome:
        date_str = args.date or state.date_str
        resolved = [resolve_food_nutrition(it.name, it.grams) for it in args.items]
        meal_row = await self.repo.upsert_meal_record(
            user_id=state.user_id,
            date_str=date_str,
            meal_type=args.meal_type,
            items=resolved,
            meal_time=datetime.now().strftime("%H:%M"),
            note=args.note,
            source="agent",
            append_items=True,
        )
        group = meal_record_to_group(meal_row)
        added_kcal = sum(i["kcal"] for i in resolved)
        added_protein = round(sum(i["protein"] for i in resolved), 1)
        ctx = await self.context.build(state.user_id, date_str)
        action = {
            "type": "MEAL_LOGGED",
            "title": f"已记入{args.meal_type} · +{added_kcal} kcal",
            "date": date_str,
            "mealType": args.meal_type,
            "addedItems": resolved,
            "addedKcal": added_kcal,
            "addedProtein": added_protein,
            "remainingKcal": ctx["todayIntake"]["remainingKcal"],
            "mealGroup": group,
        }
        meals = await self.repo.get_meals_by_date(state.user_id, date_str)
        patch = {"mealsByDate": {date_str: [meal_record_to_group(r) for r in meals]}}
        return ToolOutcome(
            data={"ok": True, "logged": action, "todayIntake": ctx["todayIntake"]},
            action=action,
            patch=patch,
            mutated=True,
        )

    async def _update_meal(self, state: TurnState, args: UpdateMealArgs) -> ToolOutcome:
        date_str = args.date or state.date_str
        existing_rows = await self.repo.get_meals_by_date(state.user_id, date_str)
        available_types = [r.meal_type for r in existing_rows]
        previous = next((r for r in existing_rows if r.meal_type == args.meal_type), None)
        if previous is None:
            return ToolOutcome(data={
                "ok": False,
                "error": f"{date_str} 还没有{args.meal_type}记录，无法更正；如要新增请调用 log_meal。",
                "availableMeals": available_types,
            })
        resolved = [resolve_food_nutrition(it.name, it.grams) for it in args.items]
        previous_items = [
            {
                "name": it.name,
                "portion_g": it.portion_g,
                "kcal": it.kcal,
                "protein": round(it.protein, 1),
            }
            for it in (previous.items or [])
        ]
        dish = args.dish or " + ".join(str(it["name"]) for it in resolved[:3])
        meal_row = await self.repo.upsert_meal_record(
            user_id=state.user_id,
            date_str=date_str,
            meal_type=args.meal_type,
            items=resolved,
            meal_time=previous.meal_time or datetime.now().strftime("%H:%M"),
            dish=dish,
            note=args.note if args.note is not None else previous.note,
            source="agent-edit",
            append_items=False,
        )
        group = meal_record_to_group(meal_row)
        new_kcal = sum(i["kcal"] for i in resolved)
        new_pro = round(sum(i["protein"] for i in resolved), 1)
        ctx = await self.context.build(state.user_id, date_str)
        action = {
            "type": "MEAL_UPDATED",
            "title": f"已更正{args.meal_type} · {new_kcal} kcal",
            "date": date_str,
            "mealType": args.meal_type,
            "dish": dish,
            "addedItems": resolved,
            "previousItems": previous_items,
            "addedKcal": new_kcal,
            "addedProtein": new_pro,
            "remainingKcal": ctx["todayIntake"]["remainingKcal"],
            "mealGroup": group,
        }
        meals = await self.repo.get_meals_by_date(state.user_id, date_str)
        patch = {"mealsByDate": {date_str: [meal_record_to_group(r) for r in meals]}}
        return ToolOutcome(
            data={"ok": True, "updated": action, "todayIntake": ctx["todayIntake"]},
            action=action,
            patch=patch,
            mutated=True,
        )

    async def _log_daily_metrics(self, state: TurnState, args: LogDailyMetricsArgs) -> ToolOutcome:
        date_str = args.date or state.date_str
        profile = await self.repo.get_profile(state.user_id)
        if args.goal_weight_kg is not None:
            profile.goal_weight_kg = round(args.goal_weight_kg, 1)
        row = await self.repo.upsert_daily_metric(
            user_id=state.user_id,
            date_str=date_str,
            steps=args.steps,
            water_delta_ml=args.water_delta_ml,
            sleep_min=args.sleep_min,
            weight_kg=args.weight_kg,
            body_fat_pct=args.body_fat_pct,
            waist_cm=args.waist_cm,
        )
        metric_dict = {
            "steps": row.steps,
            "waterMl": row.water_ml,
            "sleepMin": row.sleep_min,
            "weightKg": row.weight_kg,
            "bodyFatPct": row.body_fat_pct,
            "waistCm": row.waist_cm,
            "extraBurnKcal": row.extra_burn_kcal,
        }
        summary_parts: list[str] = []
        if args.weight_kg is not None:
            summary_parts.append(f"体重 {row.weight_kg} kg")
        if args.water_delta_ml is not None:
            summary_parts.append(f"饮水 +{args.water_delta_ml} ml（今日 {row.water_ml} ml）")
        if args.steps is not None:
            summary_parts.append(f"步数 {row.steps} 步")
        if args.sleep_min is not None:
            summary_parts.append(f"睡眠 {round(row.sleep_min / 60, 1)} 小时")
        if args.body_fat_pct is not None:
            summary_parts.append(f"体脂 {row.body_fat_pct}%")
        if args.waist_cm is not None:
            summary_parts.append(f"腰围 {row.waist_cm} cm")
        if args.goal_weight_kg is not None:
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
        patch = {
            "metricsByDate": {date_str: metric_dict},
            "profile": action["profilePatch"],
        }
        return ToolOutcome(data={"ok": True, "updated": action}, action=action, patch=patch, mutated=True)

    async def _log_workout(self, state: TurnState, args: LogWorkoutArgs) -> ToolOutcome:
        date_str = args.date or state.date_str
        profile = await self.repo.get_profile(state.user_id)
        inferred_kind, est_kcal = estimate_workout_kcal(args.title, args.duration_min, profile.current_weight_kg)
        kind = args.kind or inferred_kind
        kcal = args.kcal if args.kcal is not None else est_kcal
        rec = await self.repo.add_workout_log(
            state.user_id,
            {
                "date": date_str,
                "weekdayLabel": "今天",
                "title": args.title,
                "kind": kind,
                "durationMin": args.duration_min,
                "completedSets": 1,
                "totalVolumeKg": 0,
                "kcal": kcal,
                "distanceKm": args.distance_km,
                "intensity": 3,
            },
        )
        log_dict = workout_log_to_dict(rec)
        action = {
            "type": "WORKOUT_LOGGED",
            "title": f"已记录 {args.title} · {args.duration_min} 分钟",
            "kcal": kcal,
            "distanceKm": args.distance_km,
            "workoutLog": log_dict,
        }
        return ToolOutcome(
            data={"ok": True, "logged": action},
            action=action,
            patch={"newWorkoutLogs": [log_dict]},
            mutated=True,
        )

    async def _generate_workout_plan(self, state: TurnState, args: GenerateWorkoutPlanArgs) -> ToolOutcome:
        profile = await self.repo.get_profile(state.user_id)
        memories = await self.repo.list_user_memories(state.user_id)
        injury_memories = [m for m in memories if m.category == "injury"]
        equipment_memories = [m for m in memories if m.category == "equipment"]

        effective_equipment = args.equipment or ""
        if not effective_equipment and equipment_memories:
            if any("无器械" in m.content or "徒手" in m.content for m in equipment_memories):
                effective_equipment = "无器械"
            elif any("哑铃" in m.content for m in equipment_memories):
                effective_equipment = "哑铃"

        plan = build_workout_plan(
            goal=args.goal,
            days_per_week=args.days_per_week,
            minutes_per_day=args.minutes_per_day,
            equipment=effective_equipment,
            focus_parts=list(args.focus_parts or []),
            gender=profile.gender,
            current_weight_kg=profile.current_weight_kg,
            goal_weight_kg=profile.goal_weight_kg,
        )
        plan["id"] = f"plan-ai-{uuid.uuid4().hex[:12]}"

        blocked_keywords: list[str] = []
        applied_guardrails: list[str] = []
        for memory in injury_memories:
            for body_kw, risk_words in INJURY_RISK_KEYWORDS.items():
                if body_kw in memory.content or body_kw in memory.memory_key:
                    blocked_keywords.extend(risk_words)
                    applied_guardrails.append(f"已触发「{body_kw}部保护护栏」：{memory.content}")
        blocked_keywords = list(dict.fromkeys(blocked_keywords))

        removed_exercises: list[str] = []
        if blocked_keywords:
            for day in plan.get("days", []):
                original = day.get("exercises", [])
                safe = []
                for ex in original:
                    ex_name = str(ex.get("name", "")) + " " + str(ex.get("en", ""))
                    if any(rk.lower() in ex_name.lower() for rk in blocked_keywords):
                        removed_exercises.append(str(ex.get("name", "")))
                    else:
                        safe.append(ex)
                day["exercises"] = safe
                if day.get("enabled") and original and not safe:
                    day["enabled"] = False
                    day["title"] = "恢复日（按伤病保护调整）"
                    day["level"] = "恢复"
                    day["estimatedMin"] = 0
            if removed_exercises:
                plan["note"] = str(plan.get("note") or "") + " 已按长期伤病记忆过滤高风险动作。"

        save_now = bool(args.save_immediately)
        if save_now:
            saved_row = await self.repo.save_workout_plan(
                state.user_id, plan, source="agent", activate=True
            )
            plan_out = plan_record_to_dict(saved_row)
        else:
            plan_out = copy.deepcopy(plan)
        action = {
            "type": "PLAN_GENERATED",
            "title": plan_out["name"],
            "applied": save_now,
            "plan": plan_out,
            "safetyGuardrails": applied_guardrails,
            "filteredRiskyExercises": removed_exercises[:6],
        }
        return ToolOutcome(
            data={
                "ok": True,
                "applied": save_now,
                "plan": plan_out,
                "safetyGuardrails": applied_guardrails,
                "filteredRiskyExercises": removed_exercises,
            },
            action=action,
            patch={"plan": plan_out} if save_now else None,
            mutated=save_now,
        )

    async def _save_user_memory(self, state: TurnState, args: SaveUserMemoryArgs) -> ToolOutcome:
        row = await self.repo.upsert_user_memory(
            state.user_id,
            category=args.category,
            memory_key=args.memory_key[:90],
            content=args.content.strip(),
            confidence=0.95,
            source="agent",
        )
        return ToolOutcome(
            data={"ok": True, "savedMemory": {"id": row.id, "category": row.category, "key": row.memory_key, "content": row.content}},
            mutated=True,
        )

    async def _get_progress_analytics(self, state: TurnState, args: ProgressAnalyticsArgs) -> ToolOutcome:
        date_str = args.date or state.date_str
        return ToolOutcome(data=await self.context.progress(state.user_id, date_str, args.days))

    async def _update_daily_goals(self, state: TurnState, args: UpdateDailyGoalsArgs) -> ToolOutcome:
        profile = await self.repo.get_profile(state.user_id)
        cur_macros = dict(profile.custom_macros or {})
        updated_parts: list[str] = []
        if args.kcal_limit is not None:
            profile.custom_kcal_limit = args.kcal_limit
            updated_parts.append(f"热量上限 {args.kcal_limit} kcal")
        if args.protein_g is not None:
            cur_macros["protein"] = args.protein_g
            updated_parts.append(f"蛋白质 {args.protein_g}g")
        if args.carb_g is not None:
            cur_macros["carb"] = args.carb_g
            updated_parts.append(f"碳水 {args.carb_g}g")
        if args.fat_g is not None:
            cur_macros["fat"] = args.fat_g
            updated_parts.append(f"脂肪 {args.fat_g}g")
        profile.custom_macros = cur_macros
        await self.db.flush()
        action = {
            "type": "METRIC_UPDATED",
            "title": "每日营养目标已更新",
            "summary": " · ".join(updated_parts) or "目标已刷新",
            "date": state.date_str,
            "profilePatch": {
                "customKcalLimit": profile.custom_kcal_limit,
                "customMacros": dict(profile.custom_macros or {}),
            },
        }
        return ToolOutcome(
            data={"ok": True, "updatedGoals": action},
            action=action,
            patch={"profile": action["profilePatch"]},
            mutated=True,
        )
