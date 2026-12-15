import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
import httpx
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import get_settings
from ..core.database import engine, get_db
from ..core.redis import cache
from ..models.entities import DailyMetric, MealRecord, User, WorkoutLog
from ..repositories.velafit_repo import (
    VelaFitRepository,
    external_provider_to_dict,
    goal_history_to_dict,
    meal_record_to_group,
    plan_record_to_dict,
    workout_log_to_dict,
)
from ..schemas.dto import (
    ExternalProviderUpsertRequest,
    GoalHistoryUpsertRequest,
    PlogUpsertPayload,
    RecognizeRequest,
    RoastRequest,
    StateSyncPayload,
)
from ..services.exercise_service import search_exercises
from ..services.nutrition_service import call_llm_roast, recognize_food_ai, search_foods
from .deps import rate_limit, resolve_user_id

router = APIRouter(tags=["Core Data & AI"])


@router.get("/api/health")
@router.get("/api/v1/health")
async def health(db: AsyncSession = Depends(get_db)):
    settings = get_settings()
    user_count = (await db.execute(select(func.count(User.id)))).scalar_one()
    meal_count = (await db.execute(select(func.count(MealRecord.id)))).scalar_one()
    redis_ok = await cache.ping()
    db_dialect = engine.dialect.name
    return {
        "ok": True,
        "service": "velafit-enterprise-fastapi",
        "version": settings.app_version,
        "database": db_dialect,
        "redisConnected": redis_ok,
        "accounts": user_count,
        "mealPlogs": meal_count,
        "requireAuth": settings.require_auth,
        "wechatMockEnabled": settings.wechat_mock_enabled,
        "aiConfigured": bool(settings.effective_openai_key or settings.gemini_api_key),
    }


@router.get("/api/foods")
@router.get("/api/v1/foods")
async def api_search_foods(q: str = Query(default=""), limit: int = Query(default=24, ge=1, le=100)):
    return {"ok": True, "items": search_foods(q, limit)}


@router.get("/api/exercises")
@router.get("/api/v1/exercises")
async def api_search_exercises(
    bodyPart: str = Query(default=""),
    equipment: str = Query(default=""),
    q: str = Query(default=""),
    limit: int = Query(default=20, ge=1, le=100),
):
    return {"ok": True, "items": search_exercises(bodyPart, equipment, q, limit)}


@router.get("/api/state")
@router.get("/api/v1/state")
async def get_state(uid: str = Depends(resolve_user_id), db: AsyncSession = Depends(get_db)):
    repo = VelaFitRepository(db)
    user = await repo.get_user_by_id(uid)
    if not user or not user.profile:
        return {"ok": True, "exists": False, "userId": uid, "state": None}

    prof = user.profile
    prefs = dict(prof.preferences or {})
    profile_dict = {
        **prefs,
        "name": prefs.get("name") or user.nickname,
        "avatarText": prefs.get("avatarText") or (user.nickname[:2].upper() if user.nickname else "OR"),
        "avatarPhotoUrl": user.avatar_url or prefs.get("avatarPhotoUrl"),
        "gender": prof.gender,
        "age": prof.age,
        "heightCm": prof.height_cm,
        "initialWeightKg": prof.initial_weight_kg,
        "currentWeightKg": prof.current_weight_kg,
        "goalWeightKg": prof.goal_weight_kg,
        "activityLevel": prof.activity_level,
        "goalType": prof.goal_type,
        "bodyFatPct": prof.body_fat_pct,
        "waistCm": prof.waist_cm,
        "customKcalLimit": prof.custom_kcal_limit,
        "customMacros": prof.custom_macros,
    }

    meals_rows = await repo.get_meals_by_date(uid)
    meals_by_date: Dict[str, List[Dict[str, Any]]] = {}
    for row in meals_rows:
        meals_by_date.setdefault(row.record_date, []).append(meal_record_to_group(row))

    metric_rows = (
        await db.execute(select(DailyMetric).where(DailyMetric.user_id == uid))
    ).scalars().all()
    metrics_by_date: Dict[str, Dict[str, Any]] = {
        m.record_date: {
            "steps": m.steps,
            "waterMl": m.water_ml,
            "sleepMin": m.sleep_min,
            "weightKg": m.weight_kg,
            "extraBurnKcal": m.extra_burn_kcal,
        }
        for m in metric_rows
    }

    plan_row = await repo.get_active_plan(uid)
    workout_rows = await repo.get_recent_workouts(uid, limit=100)

    merged_state: Dict[str, Any] = {
        **(prof.extra_state or {}),
        "profile": profile_dict,
        "mealsByDate": meals_by_date,
        "metricsByDate": metrics_by_date,
        "workoutLogs": [workout_log_to_dict(w) for w in workout_rows],
    }
    if plan_row:
        merged_state["plan"] = plan_record_to_dict(plan_row)

    return {
        "ok": True,
        "exists": True,
        "userId": uid,
        "updatedAt": prof.updated_at.isoformat() + "Z",
        "state": merged_state,
    }


@router.put("/api/state")
@router.put("/api/v1/state")
async def put_state(
    payload: StateSyncPayload,
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    effective_uid = uid if uid != "default" else (payload.userId or "default")
    repo = VelaFitRepository(db)
    await repo.ensure_user_exists(effective_uid)
    st = payload.state

    profile_in = st.get("profile") or {}
    plan_in = st.get("plan")
    meals_by_date = st.get("mealsByDate") or {}
    metrics_by_date = st.get("metricsByDate") or {}
    workout_logs = st.get("workoutLogs") or []

    extra = {
        k: v
        for k, v in st.items()
        if k not in ("profile", "plan", "mealsByDate", "metricsByDate", "workoutLogs")
    }

    prof = await repo.get_profile(effective_uid)
    prof.gender = str(profile_in.get("gender") or prof.gender)
    prof.age = int(profile_in.get("age", prof.age) or prof.age)
    prof.height_cm = float(profile_in.get("heightCm", prof.height_cm) or prof.height_cm)
    prof.initial_weight_kg = float(profile_in.get("initialWeightKg", prof.initial_weight_kg) or prof.initial_weight_kg)
    prof.current_weight_kg = float(profile_in.get("currentWeightKg", prof.current_weight_kg) or prof.current_weight_kg)
    prof.goal_weight_kg = float(profile_in.get("goalWeightKg", prof.goal_weight_kg) or prof.goal_weight_kg)
    prof.activity_level = str(profile_in.get("activityLevel") or prof.activity_level)
    prof.goal_type = str(profile_in.get("goalType") or prof.goal_type)
    if profile_in.get("bodyFatPct") is not None:
        prof.body_fat_pct = float(profile_in["bodyFatPct"])
    if profile_in.get("waistCm") is not None:
        prof.waist_cm = float(profile_in["waistCm"])
    if profile_in.get("customKcalLimit") is not None:
        prof.custom_kcal_limit = int(profile_in["customKcalLimit"])
    if profile_in.get("customMacros") is not None:
        prof.custom_macros = profile_in["customMacros"]
    prof.preferences = profile_in
    prof.extra_state = extra

    if isinstance(plan_in, dict) and plan_in.get("days"):
        await repo.save_workout_plan(effective_uid, plan_in, source="sync", activate=True)

    # Incremental UPSERT for meal_records (no full-table DELETE+INSERT lock contention)
    incoming_meal_keys: set[tuple[str, str]] = set()
    for date_str, groups in meals_by_date.items():
        if not isinstance(groups, list):
            continue
        for g in groups:
            mtype = str(g.get("mealType", "午餐"))
            incoming_meal_keys.add((str(date_str), mtype))
            await repo.upsert_meal_record(
                user_id=effective_uid,
                date_str=str(date_str),
                meal_type=mtype,
                items=g.get("items") or [],
                meal_time=str(g.get("time", "12:00")),
                dish=g.get("dish"),
                photo_url=g.get("photoUrl"),
                gcs_uri=g.get("gcsUri"),
                tint_color=g.get("tintColor"),
                note=g.get("note"),
                plog_style=g.get("plogStyle") or "nosh",
                plog_tags=g.get("plogTags") or [],
                roast=g.get("roast"),
                source="sync",
                append_items=False,
            )
    existing_meals = (
        await db.execute(select(MealRecord).where(MealRecord.user_id == effective_uid))
    ).scalars().all()
    for em in existing_meals:
        if (em.record_date, em.meal_type) not in incoming_meal_keys:
            await db.delete(em)

    # Incremental UPSERT for daily_metrics (preserving existing PKs & avoiding write amplification)
    existing_metrics = {
        m.record_date: m
        for m in (
            await db.execute(select(DailyMetric).where(DailyMetric.user_id == effective_uid))
        ).scalars().all()
    }
    for date_str, m in metrics_by_date.items():
        if not isinstance(m, dict):
            continue
        ds = str(date_str)
        row = existing_metrics.get(ds)
        if not row:
            row = DailyMetric(user_id=effective_uid, record_date=ds)
            db.add(row)
        row.steps = int(m.get("steps", 0) or 0)
        row.water_ml = int(m.get("waterMl", 0) or 0)
        row.sleep_min = int(m.get("sleepMin", 0) or 0)
        row.weight_kg = float(m.get("weightKg", prof.current_weight_kg) or prof.current_weight_kg)
        row.extra_burn_kcal = int(m.get("extraBurnKcal", 0) or 0)

    # Incremental UPSERT for workout_logs
    existing_workouts = {
        w.id: w
        for w in (
            await db.execute(select(WorkoutLog).where(WorkoutLog.user_id == effective_uid))
        ).scalars().all()
    }
    incoming_wk_ids: set[str] = set()
    for w in workout_logs:
        if not isinstance(w, dict) or not w.get("id"):
            continue
        wid = str(w["id"])
        incoming_wk_ids.add(wid)
        existing_w = existing_workouts.get(wid)
        if existing_w:
            existing_w.record_date = str(w.get("date", existing_w.record_date))
            existing_w.title = str(w.get("title", existing_w.title))
            existing_w.duration_min = int(w.get("durationMin", existing_w.duration_min) or 0)
            existing_w.kcal = int(w.get("kcal", existing_w.kcal) or 0)
            existing_w.completed_sets = int(w.get("completedSets", existing_w.completed_sets) or 0)
            existing_w.total_volume_kg = float(w.get("totalVolumeKg", existing_w.total_volume_kg) or 0)
        else:
            await repo.add_workout_log(effective_uid, w)
    for wid, ew in existing_workouts.items():
        if wid not in incoming_wk_ids:
            await db.delete(ew)

    await db.commit()
    return {"ok": True, "userId": effective_uid, "savedAt": datetime.utcnow().isoformat() + "Z"}


@router.get("/api/plogs")
@router.get("/api/v1/plogs")
async def list_plogs(
    uid: str = Depends(resolve_user_id),
    date: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    rows = await VelaFitRepository(db).get_meals_by_date(uid, date)
    return {"ok": True, "items": [{"date": r.record_date, **meal_record_to_group(r)} for r in rows]}


@router.post("/api/plogs")
@router.post("/api/v1/plogs")
async def upsert_plog(
    payload: PlogUpsertPayload,
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    effective_uid = uid if uid != "default" else payload.userId
    row = await VelaFitRepository(db).upsert_meal_record(
        user_id=effective_uid,
        date_str=payload.date,
        meal_type=payload.mealType,
        items=payload.items,
        meal_time=payload.time,
        dish=payload.dish,
        photo_url=payload.photoUrl,
        gcs_uri=payload.gcsUri,
        tint_color=payload.tintColor,
        note=payload.note,
        plog_style=payload.plogStyle or "nosh",
        plog_tags=payload.plogTags,
        roast=payload.roast,
        source="plog",
    )
    await db.commit()
    return {"ok": True, "item": {"date": row.record_date, **meal_record_to_group(row)}}


@router.delete("/api/plogs/{plog_id}")
@router.delete("/api/v1/plogs/{plog_id}")
async def delete_plog(
    plog_id: int,
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    row = await db.get(MealRecord, plog_id)
    if not row or row.user_id != uid:
        raise HTTPException(status_code=404, detail="Plog not found")
    await db.delete(row)
    await db.commit()
    return {"ok": True}


@router.post("/api/roast")
@router.post("/api/v1/roast")
async def roast_meal(req: RoastRequest):
    llm_result = await call_llm_roast(
        dish=req.dish,
        meal_type=req.mealType,
        items=req.items,
        totals=req.totals,
        persona=req.persona,
        user_reply=req.userReply,
    )
    if llm_result:
        return {"ok": True, **llm_result}
    return {"ok": False, "provider": "local-fallback", "message": "未配置云端大模型 API Key，前端将使用本地锐评引擎"}


@router.post("/api/recognize", dependencies=[Depends(rate_limit("recognize", 15, 60))])
@router.post("/api/v1/recognize", dependencies=[Depends(rate_limit("recognize", 15, 60))])
async def recognize_food(req: RecognizeRequest):
    return await recognize_food_ai(image=req.image, note=req.note)


_GCS_TOKEN_CACHE: Dict[str, Any] = {"token": "", "exp": 0.0}


async def _get_gcp_metadata_token() -> Optional[str]:
    import time

    now = time.time()
    if _GCS_TOKEN_CACHE["token"] and _GCS_TOKEN_CACHE["exp"] > now + 60:
        return str(_GCS_TOKEN_CACHE["token"])
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            r = await client.get(
                "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
                headers={"Metadata-Flavor": "Google"},
            )
            if r.is_success:
                data = r.json()
                _GCS_TOKEN_CACHE["token"] = data["access_token"]
                _GCS_TOKEN_CACHE["exp"] = now + int(data.get("expires_in", 300))
                return str(data["access_token"])
    except Exception:
        return None
    return None


@router.get("/api/v1/media/{file_path:path}")
async def serve_gcs_media(file_path: str):
    """Securely proxy exercise images/GIFs from Private GCS bucket (bypasses public_access_prevention)."""
    import os
    from urllib.parse import quote

    clean = file_path.lstrip("/")
    if ".." in clean or not clean:
        raise HTTPException(status_code=400, detail="Invalid media path")
    bucket = os.getenv("USER_MEDIA_BUCKET", "velafit-fitness-velafit-uploads").strip()
    token = await _get_gcp_metadata_token()
    if not token:
        raise HTTPException(status_code=503, detail="GCS metadata token unavailable outside GCP")
    obj_name = quote(f"media/{clean}", safe="")
    url = f"https://storage.googleapis.com/storage/v1/b/{bucket}/o/{obj_name}?alt=media"
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(url, headers={"Authorization": f"Bearer {token}"})
        if not r.is_success:
            raise HTTPException(status_code=r.status_code, detail="Media object not found")
        ctype = r.headers.get("content-type") or (
            "image/gif" if clean.endswith(".gif") else "image/jpeg"
        )
        return Response(
            content=r.content,
            media_type=ctype,
            headers={"Cache-Control": "public, max-age=31536000, immutable"},
        )


# ===== SparkyFitness-derived tables: versioned goals & external providers =====


def _to_naive_utc(value: Optional[datetime]) -> Optional[datetime]:
    if value is None:
        return None
    if value.tzinfo is not None:
        return value.astimezone(timezone.utc).replace(tzinfo=None)
    return value


@router.get("/api/goal-history")
@router.get("/api/v1/goal-history")
async def list_goal_history(
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    rows = await VelaFitRepository(db).list_goal_history(uid)
    return {"ok": True, "items": [goal_history_to_dict(r) for r in rows]}


@router.put("/api/goal-history")
@router.put("/api/v1/goal-history")
async def upsert_goal_history(
    payload: GoalHistoryUpsertRequest,
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    row = await VelaFitRepository(db).upsert_goal_history(
        uid,
        payload.effectiveDate,
        kcal_limit=payload.kcalLimit,
        carb_g=payload.carbG,
        protein_g=payload.proteinG,
        fat_g=payload.fatG,
        steps_goal=payload.stepsGoal,
        water_ml_goal=payload.waterMlGoal,
    )
    await db.commit()
    return {"ok": True, "item": goal_history_to_dict(row)}


@router.get("/api/external-providers")
@router.get("/api/v1/external-providers")
async def list_external_providers(
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    rows = await VelaFitRepository(db).list_external_providers(uid)
    return {"ok": True, "items": [external_provider_to_dict(r) for r in rows]}


@router.put("/api/external-providers/{provider}")
@router.put("/api/v1/external-providers/{provider}")
async def upsert_external_provider(
    provider: str,
    payload: ExternalProviderUpsertRequest,
    uid: str = Depends(resolve_user_id),
    db: AsyncSession = Depends(get_db),
):
    clean = provider.strip().lower()
    if not re.fullmatch(r"[a-z0-9_]{1,32}", clean):
        raise HTTPException(status_code=400, detail="provider 仅支持小写字母、数字与下划线，长度 1~32")
    row = await VelaFitRepository(db).upsert_external_provider(
        uid,
        clean,
        is_enabled=payload.isEnabled,
        sync_cursor=payload.syncCursor,
        last_synced_at=_to_naive_utc(payload.lastSyncedAt),
    )
    await db.commit()
    return {"ok": True, "item": external_provider_to_dict(row)}
