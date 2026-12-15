import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import delete, desc, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..core.security import utcnow
from ..models.entities import (
    AgentMessage,
    AgentSession,
    AgentTurn,
    DailyMetric,
    ExternalDataProvider,
    MealItem,
    MealRecord,
    RefreshToken,
    User,
    UserGoalHistory,
    UserMemory,
    UserOAuthIdentity,
    UserProfile,
    WorkoutLog,
    WorkoutPlan,
)


def summarize_items(items: List[Dict[str, Any]]) -> Dict[str, float]:
    kcal = sum(float(i.get("kcal", 0) or 0) for i in items)
    carb = sum(float(i.get("carb", 0) or 0) for i in items)
    protein = sum(float(i.get("protein", 0) or 0) for i in items)
    fat = sum(float(i.get("fat", 0) or 0) for i in items)
    return {
        "kcal": round(kcal),
        "carb": round(carb, 1),
        "protein": round(protein, 1),
        "fat": round(fat, 1),
    }


def meal_record_to_group(row: MealRecord) -> Dict[str, Any]:
    items = [
        {
            "id": it.client_item_id,
            "foodId": it.food_id,
            "name": it.name,
            "en": it.en_name,
            "portion_g": it.portion_g,
            "kcal": it.kcal,
            "carb": it.carb,
            "protein": it.protein,
            "fat": it.fat,
            "per100": it.per100_json or {"kcal": 0, "carb": 0, "protein": 0, "fat": 0},
            "img": it.img,
            "matched": it.matched,
            "confidence": it.confidence,
            "anchor": it.anchor_json,
        }
        for it in row.items
    ]
    return {
        "id": row.id,
        "mealType": row.meal_type,
        "time": row.meal_time,
        "dish": row.dish_name,
        "photoUrl": row.photo_url,
        "gcsUri": row.gcs_uri,
        "tintColor": row.tint_color,
        "note": row.note,
        "plogStyle": row.plog_style or "nosh",
        "plogTags": row.plog_tags or [],
        "items": items,
        "roast": row.roast_json,
    }


def plan_record_to_dict(row: WorkoutPlan) -> Dict[str, Any]:
    return {
        "id": row.id,
        "name": row.name,
        "mode": row.mode,
        "defaultRestSec": row.default_rest_sec,
        "note": row.note,
        "weekNumber": row.week_number,
        "totalWeeks": row.total_weeks,
        "completedSessions": row.completed_sessions,
        "totalSessions": row.total_sessions,
        "days": row.days_json or [],
    }


def workout_log_to_dict(row: WorkoutLog) -> Dict[str, Any]:
    base = dict(row.extra_json or {})
    base.update(
        {
            "id": row.id,
            "date": row.record_date,
            "weekdayLabel": row.weekday_label,
            "title": row.title,
            "kind": row.kind,
            "durationMin": row.duration_min,
            "completedSets": row.completed_sets,
            "totalVolumeKg": row.total_volume_kg,
            "kcal": row.kcal,
            "intensity": row.intensity,
        }
    )
    if row.distance_km is not None:
        base["distanceKm"] = row.distance_km
    if row.avg_hr is not None:
        base["avgHr"] = row.avg_hr
    return base


def goal_history_to_dict(row: UserGoalHistory) -> Dict[str, Any]:
    return {
        "id": row.id,
        "effectiveDate": row.effective_date,
        "kcalLimit": row.kcal_limit,
        "carbG": row.carb_g,
        "proteinG": row.protein_g,
        "fatG": row.fat_g,
        "stepsGoal": row.steps_goal,
        "waterMlGoal": row.water_ml_goal,
        "createdAt": row.created_at.isoformat() + "Z",
    }


def external_provider_to_dict(row: ExternalDataProvider) -> Dict[str, Any]:
    return {
        "id": row.id,
        "provider": row.provider,
        "isEnabled": row.is_enabled,
        "lastSyncedAt": (row.last_synced_at.isoformat() + "Z") if row.last_synced_at else None,
        "syncCursor": row.sync_cursor or {},
        "createdAt": row.created_at.isoformat() + "Z",
        "updatedAt": row.updated_at.isoformat() + "Z",
    }


class VelaFitRepository:
    """Enterprise async repository enforcing strict per-user isolation."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def ensure_user_exists(self, user_id: str, nickname: str = "VelaFit 用户", is_guest: bool = True) -> User:
        user = await self.db.get(User, user_id)
        if not user:
            user = User(id=user_id, nickname=nickname, is_guest=is_guest)
            self.db.add(user)
            await self.db.flush()
        profile = await self.db.get(UserProfile, user_id)
        if not profile:
            profile = UserProfile(user_id=user_id)
            self.db.add(profile)
            await self.db.flush()
        return user

    async def get_user_by_id(self, user_id: str) -> Optional[User]:
        stmt = (
            select(User)
            .options(selectinload(User.identities), selectinload(User.profile))
            .where(User.id == user_id)
            .execution_options(populate_existing=True)
        )
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def find_identity(self, provider: str, identifier: str) -> Optional[UserOAuthIdentity]:
        stmt = (
            select(UserOAuthIdentity)
            .options(selectinload(UserOAuthIdentity.user).selectinload(User.identities))
            .where(UserOAuthIdentity.provider == provider, UserOAuthIdentity.identifier == identifier)
        )
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def find_identity_by_union_id(self, union_id: str) -> Optional[UserOAuthIdentity]:
        stmt = (
            select(UserOAuthIdentity)
            .options(selectinload(UserOAuthIdentity.user).selectinload(User.identities))
            .where(UserOAuthIdentity.union_id == union_id)
        )
        res = await self.db.execute(stmt)
        return res.scalars().first()

    async def save_refresh_token(
        self, user_id: str, token_hash: str, expires_at: datetime, device_info: Optional[str] = None
    ) -> RefreshToken:
        rec = RefreshToken(
            id=f"rtk_{uuid.uuid4().hex[:16]}",
            user_id=user_id,
            token_hash=token_hash,
            device_info=device_info,
            expires_at=expires_at,
        )
        self.db.add(rec)
        await self.db.flush()
        return rec

    async def get_refresh_token(self, token_hash: str) -> Optional[RefreshToken]:
        stmt = select(RefreshToken).where(RefreshToken.token_hash == token_hash)
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def revoke_all_user_tokens(self, user_id: str) -> None:
        await self.db.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=utcnow())
        )

    async def list_active_refresh_tokens(self, user_id: str) -> List[RefreshToken]:
        now = utcnow()
        stmt = (
            select(RefreshToken)
            .where(
                RefreshToken.user_id == user_id,
                RefreshToken.revoked_at.is_(None),
                RefreshToken.expires_at > now,
            )
            .order_by(desc(RefreshToken.created_at))
            .limit(20)
        )
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def revoke_refresh_token_by_id(self, user_id: str, token_id: str) -> bool:
        stmt = (
            update(RefreshToken)
            .where(
                RefreshToken.user_id == user_id,
                RefreshToken.id == token_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=utcnow())
        )
        res = await self.db.execute(stmt)
        return (res.rowcount or 0) > 0

    async def get_profile(self, user_id: str) -> UserProfile:
        await self.ensure_user_exists(user_id)
        prof = await self.db.get(UserProfile, user_id)
        assert prof is not None
        return prof

    async def get_active_plan(self, user_id: str) -> Optional[WorkoutPlan]:
        stmt = (
            select(WorkoutPlan)
            .where(WorkoutPlan.user_id == user_id, WorkoutPlan.is_active.is_(True))
            .order_by(desc(WorkoutPlan.updated_at))
            .limit(1)
        )
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def save_workout_plan(
        self, user_id: str, plan_dict: Dict[str, Any], source: str = "manual", activate: bool = True
    ) -> WorkoutPlan:
        await self.ensure_user_exists(user_id)
        if activate:
            await self.db.execute(
                update(WorkoutPlan)
                .where(WorkoutPlan.user_id == user_id, WorkoutPlan.is_active.is_(True))
                .values(is_active=False)
            )
        plan_id = str(plan_dict.get("id") or f"plan_{uuid.uuid4().hex[:12]}")
        existing = await self.db.get(WorkoutPlan, plan_id)
        if existing and existing.user_id != user_id:
            plan_id = f"plan_{uuid.uuid4().hex[:12]}"
            existing = None
        if not existing:
            existing = WorkoutPlan(id=plan_id, user_id=user_id, name=str(plan_dict.get("name") or "定制计划"))
            self.db.add(existing)
        existing.name = str(plan_dict.get("name") or "定制计划")
        existing.mode = str(plan_dict.get("mode") or "fixed")
        existing.default_rest_sec = int(plan_dict.get("defaultRestSec", 90) or 90)
        existing.note = str(plan_dict.get("note") or "")
        existing.week_number = int(plan_dict.get("weekNumber", 1) or 1)
        existing.total_weeks = int(plan_dict.get("totalWeeks", 8) or 8)
        existing.completed_sessions = int(plan_dict.get("completedSessions", 0) or 0)
        existing.total_sessions = int(plan_dict.get("totalSessions", 24) or 24)
        existing.is_active = activate
        existing.source = source
        existing.days_json = list(plan_dict.get("days") or [])
        existing.updated_at = utcnow()
        await self.db.flush()
        return existing

    async def upsert_meal_record(
        self,
        user_id: str,
        date_str: str,
        meal_type: str,
        items: List[Dict[str, Any]],
        *,
        meal_time: str = "12:00",
        dish: Optional[str] = None,
        photo_url: Optional[str] = None,
        gcs_uri: Optional[str] = None,
        tint_color: Optional[str] = None,
        note: Optional[str] = None,
        plog_style: str = "nosh",
        plog_tags: Optional[List[str]] = None,
        roast: Optional[Dict[str, Any]] = None,
        source: str = "manual",
        append_items: bool = False,
    ) -> MealRecord:
        await self.ensure_user_exists(user_id)
        stmt = (
            select(MealRecord)
            .options(selectinload(MealRecord.items))
            .where(
                MealRecord.user_id == user_id,
                MealRecord.record_date == date_str,
                MealRecord.meal_type == meal_type,
            )
        )
        res = await self.db.execute(stmt)
        row = res.scalar_one_or_none()
        if not row:
            row = MealRecord(
                user_id=user_id,
                record_date=date_str,
                meal_type=meal_type,
                meal_time=meal_time,
                source=source,
            )
            self.db.add(row)
            await self.db.flush()
            existing_items_dicts: List[Dict[str, Any]] = []
        else:
            existing_items_dicts = meal_record_to_group(row)["items"] if append_items else []

        final_items = existing_items_dicts + list(items)
        sums = summarize_items(final_items)

        row.meal_time = meal_time or row.meal_time
        if dish is not None:
            row.dish_name = dish
        elif not row.dish_name and final_items:
            row.dish_name = " + ".join(str(i.get("name", "")) for i in final_items[:3])
        if photo_url is not None:
            row.photo_url = photo_url
        if gcs_uri is not None:
            row.gcs_uri = gcs_uri
        if tint_color is not None:
            row.tint_color = tint_color
        if note is not None:
            row.note = note
        if plog_style:
            row.plog_style = plog_style
        if plog_tags is not None:
            row.plog_tags = plog_tags
        if roast is not None:
            row.roast_json = roast
        row.total_kcal = int(sums["kcal"])
        row.total_carb = float(sums["carb"])
        row.total_protein = float(sums["protein"])
        row.total_fat = float(sums["fat"])
        row.source = source
        row.updated_at = utcnow()

        await self.db.execute(delete(MealItem).where(MealItem.meal_record_id == row.id))
        for raw in final_items:
            portion = float(raw.get("portion_g", 100) or 100)
            kcal = int(round(float(raw.get("kcal", 0) or 0)))
            carb = round(float(raw.get("carb", 0) or 0), 1)
            protein = round(float(raw.get("protein", 0) or 0), 1)
            fat = round(float(raw.get("fat", 0) or 0), 1)
            per100 = raw.get("per100") or {
                "kcal": round(kcal * 100 / max(1.0, portion), 1),
                "carb": round(carb * 100 / max(1.0, portion), 1),
                "protein": round(protein * 100 / max(1.0, portion), 1),
                "fat": round(fat * 100 / max(1.0, portion), 1),
            }
            self.db.add(
                MealItem(
                    meal_record_id=row.id,
                    client_item_id=str(raw.get("id") or f"mi_{uuid.uuid4().hex[:8]}"),
                    food_id=raw.get("foodId"),
                    name=str(raw.get("name") or "未命名食物"),
                    en_name=raw.get("en"),
                    portion_g=portion,
                    kcal=kcal,
                    carb=carb,
                    protein=protein,
                    fat=fat,
                    per100_json=per100,
                    img=str(raw.get("img") or "/assets/food-hero.png"),
                    matched=bool(raw.get("matched", True)),
                    confidence=raw.get("confidence"),
                    anchor_json=raw.get("anchor"),
                )
            )
        await self.db.flush()
        stmt_reload = select(MealRecord).options(selectinload(MealRecord.items)).where(MealRecord.id == row.id)
        return (await self.db.execute(stmt_reload)).scalar_one()

    async def get_meals_by_date(self, user_id: str, date_str: Optional[str] = None) -> List[MealRecord]:
        stmt = (
            select(MealRecord)
            .options(selectinload(MealRecord.items))
            .where(MealRecord.user_id == user_id)
        )
        if date_str:
            stmt = stmt.where(MealRecord.record_date == date_str)
        stmt = stmt.order_by(MealRecord.record_date.asc(), MealRecord.id.asc())
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def upsert_daily_metric(
        self,
        user_id: str,
        date_str: str,
        *,
        steps: Optional[int] = None,
        steps_delta: Optional[int] = None,
        water_ml: Optional[int] = None,
        water_delta_ml: Optional[int] = None,
        sleep_min: Optional[int] = None,
        weight_kg: Optional[float] = None,
        body_fat_pct: Optional[float] = None,
        waist_cm: Optional[float] = None,
        extra_burn_kcal: Optional[int] = None,
    ) -> DailyMetric:
        await self.ensure_user_exists(user_id)
        profile = await self.get_profile(user_id)
        stmt = select(DailyMetric).where(
            DailyMetric.user_id == user_id, DailyMetric.record_date == date_str
        )
        row = (await self.db.execute(stmt)).scalar_one_or_none()
        if not row:
            row = DailyMetric(
                user_id=user_id,
                record_date=date_str,
                steps=0,
                water_ml=0,
                sleep_min=0,
                weight_kg=profile.current_weight_kg,
                extra_burn_kcal=0,
            )
            self.db.add(row)
        if steps is not None:
            row.steps = max(0, int(steps))
        elif steps_delta is not None:
            row.steps = max(0, (row.steps or 0) + int(steps_delta))
        if water_ml is not None:
            row.water_ml = max(0, int(water_ml))
        elif water_delta_ml is not None:
            row.water_ml = max(0, (row.water_ml or 0) + int(water_delta_ml))
        if sleep_min is not None:
            row.sleep_min = max(0, int(sleep_min))
        if weight_kg is not None:
            w = round(max(25.0, min(250.0, float(weight_kg))), 1)
            row.weight_kg = w
            profile.current_weight_kg = w
        if body_fat_pct is not None:
            bf = round(max(3.0, min(65.0, float(body_fat_pct))), 1)
            row.body_fat_pct = bf
            profile.body_fat_pct = bf
        if waist_cm is not None:
            wc = round(max(40.0, min(180.0, float(waist_cm))), 1)
            row.waist_cm = wc
            profile.waist_cm = wc
        if extra_burn_kcal is not None:
            row.extra_burn_kcal = max(0, int(extra_burn_kcal))
        row.updated_at = utcnow()
        profile.updated_at = utcnow()
        await self.db.flush()
        return row

    async def add_workout_log(self, user_id: str, payload: Dict[str, Any]) -> WorkoutLog:
        await self.ensure_user_exists(user_id)
        log_id = str(payload.get("id") or f"wl_{uuid.uuid4().hex[:10]}")
        extra = {
            k: v
            for k, v in payload.items()
            if k
            not in (
                "id",
                "date",
                "weekdayLabel",
                "title",
                "kind",
                "durationMin",
                "completedSets",
                "totalVolumeKg",
                "kcal",
                "distanceKm",
                "avgHr",
                "intensity",
            )
        }
        # Client-generated workout ids are stored in a global primary key. If
        # another user already owns the same id, allocate a fresh one instead
        # of failing the whole state sync with a primary-key collision.
        rec = await self.db.get(WorkoutLog, log_id)
        if rec is not None and rec.user_id != user_id:
            log_id = f"wl_{uuid.uuid4().hex[:10]}"
            rec = None
        if rec is not None:
            rec.record_date = str(payload.get("date") or datetime.utcnow().strftime("%Y-%m-%d"))
            rec.weekday_label = str(payload.get("weekdayLabel") or "")
            rec.title = str(payload.get("title") or "自由训练")
            rec.kind = str(payload.get("kind") or "cardio")
            rec.duration_min = int(payload.get("durationMin", 30) or 30)
            rec.completed_sets = int(payload.get("completedSets", 1) or 1)
            rec.total_volume_kg = float(payload.get("totalVolumeKg", 0) or 0)
            rec.kcal = int(payload.get("kcal", 0) or 0)
            rec.distance_km = float(payload["distanceKm"]) if payload.get("distanceKm") is not None else None
            rec.avg_hr = int(payload["avgHr"]) if payload.get("avgHr") is not None else None
            rec.intensity = int(payload.get("intensity", 3) or 3)
            rec.extra_json = extra
            await self.db.flush()
            return rec
        rec = WorkoutLog(
            id=log_id,
            user_id=user_id,
            record_date=str(payload.get("date") or datetime.utcnow().strftime("%Y-%m-%d")),
            weekday_label=str(payload.get("weekdayLabel") or ""),
            title=str(payload.get("title") or "自由训练"),
            kind=str(payload.get("kind") or "cardio"),
            duration_min=int(payload.get("durationMin", 30) or 30),
            completed_sets=int(payload.get("completedSets", 1) or 1),
            total_volume_kg=float(payload.get("totalVolumeKg", 0) or 0),
            kcal=int(payload.get("kcal", 0) or 0),
            distance_km=float(payload["distanceKm"]) if payload.get("distanceKm") is not None else None,
            avg_hr=int(payload["avgHr"]) if payload.get("avgHr") is not None else None,
            intensity=int(payload.get("intensity", 3) or 3),
            extra_json=extra,
        )
        self.db.add(rec)
        await self.db.flush()
        return rec

    async def get_recent_workouts(self, user_id: str, limit: int = 15) -> List[WorkoutLog]:
        stmt = (
            select(WorkoutLog)
            .where(WorkoutLog.user_id == user_id)
            .order_by(desc(WorkoutLog.record_date), desc(WorkoutLog.created_at))
            .limit(limit)
        )
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def get_or_create_agent_session(
        self, user_id: str, session_id: Optional[str], title_hint: str
    ) -> AgentSession:
        await self.ensure_user_exists(user_id)
        if session_id:
            row = await self.db.get(AgentSession, session_id)
            # 只复用属于当前用户的会话；外部/他人的 id 一律视为无效输入，
            # 新建服务端会话 id，避免主键冲突或会话归属混乱。
            if row and row.user_id == user_id:
                row.updated_at = utcnow()
                return row
        sid = f"as_{uuid.uuid4().hex[:14]}"
        short_title = (title_hint.strip()[:28] + ("…" if len(title_hint.strip()) > 28 else "")) or "新对话"
        row = AgentSession(id=sid, user_id=user_id, title=short_title)
        self.db.add(row)
        await self.db.flush()
        return row

    async def list_agent_sessions(self, user_id: str, limit: int = 30) -> List[AgentSession]:
        stmt = (
            select(AgentSession)
            .where(AgentSession.user_id == user_id)
            .order_by(desc(AgentSession.updated_at))
            .limit(limit)
        )
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def get_session_messages(self, user_id: str, session_id: str, limit: int = 40) -> List[AgentMessage]:
        stmt = (
            select(AgentMessage)
            .where(AgentMessage.session_id == session_id, AgentMessage.user_id == user_id)
            .order_by(desc(AgentMessage.id))
            .limit(limit)
        )
        res = await self.db.execute(stmt)
        rows = list(res.scalars().all())
        rows.reverse()
        return rows

    async def append_agent_message(
        self,
        session_id: str,
        user_id: str,
        role: str,
        content: str,
        *,
        tool_calls: Optional[List[Dict[str, Any]]] = None,
        actions: Optional[List[Dict[str, Any]]] = None,
        provider: Optional[str] = None,
        model: Optional[str] = None,
        latency_ms: int = 0,
    ) -> AgentMessage:
        msg = AgentMessage(
            session_id=session_id,
            user_id=user_id,
            role=role,
            content=content,
            tool_calls_json=tool_calls or [],
            actions_json=actions or [],
            provider=provider,
            model=model,
            latency_ms=latency_ms,
        )
        self.db.add(msg)
        await self.db.flush()
        return msg

    # ===== Agent 幂等回执 =====

    async def get_agent_turn(self, user_id: str, request_id: str) -> Optional[AgentTurn]:
        stmt = select(AgentTurn).where(
            AgentTurn.user_id == user_id, AgentTurn.request_id == request_id
        )
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def create_agent_turn(
        self, user_id: str, session_id: str, request_id: str, request_hash: str
    ) -> AgentTurn:
        row = AgentTurn(
            user_id=user_id,
            session_id=session_id,
            request_id=request_id,
            request_hash=request_hash,
        )
        self.db.add(row)
        await self.db.flush()
        return row

    # ===== P0: 持久化用户长期记忆 =====

    async def list_user_memories(self, user_id: str, active_only: bool = True) -> List[UserMemory]:
        stmt = select(UserMemory).where(UserMemory.user_id == user_id)
        if active_only:
            stmt = stmt.where(UserMemory.is_active.is_(True))
        stmt = stmt.order_by(desc(UserMemory.updated_at))
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def upsert_user_memory(
        self,
        user_id: str,
        *,
        category: str,
        memory_key: str,
        content: str,
        confidence: float = 0.9,
        source: str = "agent",
    ) -> UserMemory:
        await self.ensure_user_exists(user_id)
        stmt = select(UserMemory).where(
            UserMemory.user_id == user_id,
            UserMemory.category == category,
            UserMemory.memory_key == memory_key,
        )
        row = (await self.db.execute(stmt)).scalar_one_or_none()
        if row:
            row.content = content
            row.confidence = confidence
            row.source = source
            row.is_active = True
            row.updated_at = utcnow()
        else:
            row = UserMemory(
                user_id=user_id,
                category=category,
                memory_key=memory_key,
                content=content,
                confidence=confidence,
                source=source,
                is_active=True,
            )
            self.db.add(row)
        await self.db.flush()
        return row

    async def delete_user_memory(self, user_id: str, memory_id: int) -> bool:
        stmt = (
            delete(UserMemory)
            .where(UserMemory.user_id == user_id, UserMemory.id == memory_id)
        )
        res = await self.db.execute(stmt)
        return (res.rowcount or 0) > 0

    # ===== P1: 长周期趋势分析查询 =====

    async def get_metrics_in_range(self, user_id: str, start_date: str, end_date: str) -> List[DailyMetric]:
        stmt = (
            select(DailyMetric)
            .where(
                DailyMetric.user_id == user_id,
                DailyMetric.record_date >= start_date,
                DailyMetric.record_date <= end_date,
            )
            .order_by(DailyMetric.record_date.asc())
        )
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def get_meals_in_range(self, user_id: str, start_date: str, end_date: str) -> List[MealRecord]:
        stmt = (
            select(MealRecord)
            .where(
                MealRecord.user_id == user_id,
                MealRecord.record_date >= start_date,
                MealRecord.record_date <= end_date,
            )
            .order_by(MealRecord.record_date.asc(), MealRecord.id.asc())
        )
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def get_workouts_in_range(self, user_id: str, start_date: str, end_date: str) -> List[WorkoutLog]:
        stmt = (
            select(WorkoutLog)
            .where(
                WorkoutLog.user_id == user_id,
                WorkoutLog.record_date >= start_date,
                WorkoutLog.record_date <= end_date,
            )
            .order_by(WorkoutLog.record_date.asc())
        )
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    # ===== SparkyFitness-style tables: goal history & external providers =====

    async def list_goal_history(self, user_id: str, limit: int = 60) -> List[UserGoalHistory]:
        stmt = (
            select(UserGoalHistory)
            .where(UserGoalHistory.user_id == user_id)
            .order_by(desc(UserGoalHistory.effective_date))
            .limit(limit)
        )
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def upsert_goal_history(
        self,
        user_id: str,
        effective_date: str,
        *,
        kcal_limit: int,
        carb_g: int,
        protein_g: int,
        fat_g: int,
        steps_goal: int = 8000,
        water_ml_goal: int = 2000,
    ) -> UserGoalHistory:
        await self.ensure_user_exists(user_id)
        stmt = select(UserGoalHistory).where(
            UserGoalHistory.user_id == user_id,
            UserGoalHistory.effective_date == effective_date,
        )
        row = (await self.db.execute(stmt)).scalar_one_or_none()
        if row is None:
            row = UserGoalHistory(user_id=user_id, effective_date=effective_date)
            self.db.add(row)
        row.kcal_limit = int(kcal_limit)
        row.carb_g = int(carb_g)
        row.protein_g = int(protein_g)
        row.fat_g = int(fat_g)
        row.steps_goal = int(steps_goal)
        row.water_ml_goal = int(water_ml_goal)
        await self.db.flush()
        return row

    async def list_external_providers(self, user_id: str) -> List[ExternalDataProvider]:
        stmt = (
            select(ExternalDataProvider)
            .where(ExternalDataProvider.user_id == user_id)
            .order_by(ExternalDataProvider.provider.asc())
        )
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def upsert_external_provider(
        self,
        user_id: str,
        provider: str,
        *,
        is_enabled: bool = True,
        sync_cursor: Optional[Dict[str, Any]] = None,
        last_synced_at: Optional[datetime] = None,
    ) -> ExternalDataProvider:
        await self.ensure_user_exists(user_id)
        stmt = select(ExternalDataProvider).where(
            ExternalDataProvider.user_id == user_id,
            ExternalDataProvider.provider == provider,
        )
        row = (await self.db.execute(stmt)).scalar_one_or_none()
        if row is None:
            row = ExternalDataProvider(user_id=user_id, provider=provider, sync_cursor={})
            self.db.add(row)
        row.is_enabled = bool(is_enabled)
        row.sync_cursor = dict(sync_cursor or {})
        row.last_synced_at = last_synced_at
        row.updated_at = utcnow()
        await self.db.flush()
        return row
