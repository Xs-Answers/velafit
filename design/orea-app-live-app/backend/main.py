import json
import os
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .auth import (
    REQUIRE_AUTH,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from .database import Base, engine, get_db
from .models import (
    DailyMetricRecord,
    MealPlogRecord,
    UserAccountRecord,
    UserStateRecord,
    WorkoutLogRecord,
)

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Orea FastAPI Database & AI Roast API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

PROJECT_ROOT = Path(__file__).resolve().parent.parent
FOODS_JSON_PATH = PROJECT_ROOT / "public" / "data" / "foods.json"
_FOODS_CACHE: Optional[List[Dict[str, Any]]] = None


def load_foods() -> List[Dict[str, Any]]:
    global _FOODS_CACHE
    if _FOODS_CACHE is not None:
        return _FOODS_CACHE
    if FOODS_JSON_PATH.exists():
        _FOODS_CACHE = json.loads(FOODS_JSON_PATH.read_text(encoding="utf-8"))
    else:
        _FOODS_CACHE = []
    return _FOODS_CACHE


class RegisterPayload(BaseModel):
    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=4, max_length=128)
    nickname: Optional[str] = Field(default=None, max_length=64)


class LoginPayload(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class GuestLoginPayload(BaseModel):
    deviceId: Optional[str] = Field(default=None, max_length=64)
    nickname: Optional[str] = Field(default="访客", max_length=64)


class StateSyncPayload(BaseModel):
    userId: Optional[str] = Field(default=None)
    state: Dict[str, Any]


class PlogUpsertPayload(BaseModel):
    userId: str = Field(default="default")
    date: str
    mealType: str
    time: str = "12:00"
    dish: Optional[str] = None
    photoUrl: Optional[str] = None
    gcsUri: Optional[str] = None
    tintColor: Optional[str] = None
    note: Optional[str] = None
    plogStyle: Optional[str] = "nosh"
    plogTags: List[str] = Field(default_factory=list)
    items: List[Dict[str, Any]] = Field(default_factory=list)
    roast: Optional[Dict[str, Any]] = None


class RoastRequest(BaseModel):
    dish: str = ""
    mealType: str = "午餐"
    items: List[Dict[str, Any]] = Field(default_factory=list)
    totals: Dict[str, float] = Field(default_factory=dict)
    persona: str = "spicy"
    variant: int = 0
    userReply: Optional[str] = None


class RecognizeRequest(BaseModel):
    image: Optional[str] = None
    gcsUri: Optional[str] = None
    note: Optional[str] = ""
    meal: Optional[str] = "午餐"


def _summarize_items(items: List[Dict[str, Any]]) -> Dict[str, float]:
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


def _plog_row_to_group(row: MealPlogRecord) -> Dict[str, Any]:
    return {
        "id": row.id,
        "mealType": row.meal_type,
        "time": row.time,
        "dish": row.dish,
        "photoUrl": row.photo_url,
        "gcsUri": row.gcs_uri,
        "tintColor": row.tint_color,
        "note": row.note,
        "plogStyle": row.plog_style or "nosh",
        "plogTags": json.loads(row.plog_tags_json or "[]"),
        "items": json.loads(row.items_json or "[]"),
        "roast": json.loads(row.roast_json) if row.roast_json else None,
    }


def _serialize_user(u: UserAccountRecord) -> Dict[str, Any]:
    joined_days = max(1, (datetime.utcnow() - u.created_at).days + 1)
    return {
        "id": u.id,
        "username": u.username,
        "nickname": u.nickname,
        "isGuest": u.is_guest,
        "joinedDays": joined_days,
        "createdAt": u.created_at.isoformat() + "Z",
    }


def resolve_user_id(
    authorization: Optional[str] = Header(default=None),
    userId: Optional[str] = Query(default=None),
) -> str:
    """优先从 Authorization: Bearer <jwt> 解析 user_id；未携带时按 REQUIRE_AUTH 决定是否降级"""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        payload = decode_access_token(token)
        if not payload or not payload.get("sub"):
            raise HTTPException(status_code=401, detail="登录已失效，请重新登录")
        return str(payload["sub"])
    if REQUIRE_AUTH:
        raise HTTPException(status_code=401, detail="请先登录后再访问")
    return userId or "default"


def require_auth_payload(authorization: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="缺少 Authorization Bearer Token")
    payload = decode_access_token(authorization[7:].strip())
    if not payload or not payload.get("sub"):
        raise HTTPException(status_code=401, detail="Token 无效或已过期")
    return payload


@app.post("/api/auth/register")
def auth_register(payload: RegisterPayload, db: Session = Depends(get_db)):
    uname = payload.username.strip().lower()
    if db.query(UserAccountRecord).filter(UserAccountRecord.username == uname).first():
        raise HTTPException(status_code=409, detail="该账号已注册，请直接登录")
    user = UserAccountRecord(
        id=f"u_{uuid.uuid4().hex[:16]}",
        username=uname,
        nickname=(payload.nickname or "").strip() or uname,
        password_hash=hash_password(payload.password),
        is_guest=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.username, is_guest=False)
    return {"ok": True, "token": token, "user": _serialize_user(user)}


@app.post("/api/auth/login")
def auth_login(payload: LoginPayload, db: Session = Depends(get_db)):
    uname = payload.username.strip().lower()
    user = db.query(UserAccountRecord).filter(UserAccountRecord.username == uname).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="账号或密码不正确")
    token = create_access_token(user.id, user.username, is_guest=user.is_guest)
    return {"ok": True, "token": token, "user": _serialize_user(user)}


@app.post("/api/auth/guest")
def auth_guest(payload: GuestLoginPayload, db: Session = Depends(get_db)):
    device_key = (payload.deviceId or uuid.uuid4().hex[:12]).strip().lower()
    uname = f"guest_{device_key}"
    user = db.query(UserAccountRecord).filter(UserAccountRecord.username == uname).first()
    if not user:
        user = UserAccountRecord(
            id=f"g_{uuid.uuid4().hex[:16]}",
            username=uname,
            nickname=(payload.nickname or "访客").strip() or "访客",
            password_hash=hash_password(uuid.uuid4().hex),
            is_guest=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    token = create_access_token(user.id, user.username, is_guest=True)
    return {"ok": True, "token": token, "user": _serialize_user(user)}


@app.get("/api/auth/me")
def auth_me(token_payload: Dict[str, Any] = Depends(require_auth_payload), db: Session = Depends(get_db)):
    user = db.query(UserAccountRecord).filter(UserAccountRecord.id == str(token_payload["sub"])).first()
    if not user:
        raise HTTPException(status_code=401, detail="用户不存在")
    return {"ok": True, "user": _serialize_user(user)}


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    plog_count = db.query(MealPlogRecord).count()
    user_count = db.query(UserAccountRecord).count()
    return {
        "ok": True,
        "service": "orea-fastapi",
        "database": str(engine.url),
        "accounts": user_count,
        "mealPlogs": plog_count,
        "requireAuth": REQUIRE_AUTH,
        "aiConfigured": bool(os.getenv("OPENAI_API_KEY") or os.getenv("GEMINI_API_KEY")),
    }


@app.get("/api/foods")
def search_foods(q: str = Query(default=""), limit: int = Query(default=24, ge=1, le=100)):
    foods = load_foods()
    query = q.strip().lower()
    if not query:
        return {"ok": True, "items": foods[:limit]}
    scored = []
    for f in foods:
        name_l = str(f.get("name", "")).lower()
        aliases = [str(a).lower() for a in (f.get("aliases") or [])]
        score = 0
        if name_l == query:
            score = 200
        elif name_l.startswith(query):
            score = 140 - len(name_l)
        elif query in name_l:
            score = 100 - len(name_l)
        elif any(a == query for a in aliases):
            score = 130
        elif any(query in a for a in aliases):
            score = 70
        if score > 0:
            scored.append((score, f))
    scored.sort(key=lambda x: x[0], reverse=True)
    return {"ok": True, "items": [f for _, f in scored[:limit]]}


@app.get("/api/state")
def get_state(uid: str = Depends(resolve_user_id), db: Session = Depends(get_db)):
    user_row = db.query(UserStateRecord).filter(UserStateRecord.user_id == uid).first()
    if not user_row:
        return {"ok": True, "exists": False, "userId": uid, "state": None}

    extra = json.loads(user_row.extra_state_json or "{}")
    profile = json.loads(user_row.profile_json or "{}")
    plan = json.loads(user_row.plan_json or "{}")

    # Reconstruct mealsByDate from relational meal_plogs table
    meal_rows = (
        db.query(MealPlogRecord)
        .filter(MealPlogRecord.user_id == uid)
        .order_by(MealPlogRecord.date.asc(), MealPlogRecord.id.asc())
        .all()
    )
    meals_by_date: Dict[str, List[Dict[str, Any]]] = {}
    for row in meal_rows:
        meals_by_date.setdefault(row.date, []).append(_plog_row_to_group(row))

    # Reconstruct metricsByDate from relational daily_metrics table
    metric_rows = (
        db.query(DailyMetricRecord)
        .filter(DailyMetricRecord.user_id == uid)
        .all()
    )
    metrics_by_date: Dict[str, Dict[str, Any]] = {}
    for m in metric_rows:
        metrics_by_date[m.date] = {
            "steps": m.steps,
            "waterMl": m.water_ml,
            "sleepMin": m.sleep_min,
            "weightKg": m.weight_kg,
            "extraBurnKcal": m.extra_burn_kcal,
        }

    # Reconstruct workoutLogs from relational workout_logs table
    workout_rows = (
        db.query(WorkoutLogRecord)
        .filter(WorkoutLogRecord.user_id == uid)
        .order_by(WorkoutLogRecord.date.desc())
        .all()
    )
    workout_logs = [json.loads(w.payload_json) for w in workout_rows]

    merged_state = {
        **extra,
        "profile": profile,
        "plan": plan,
        "mealsByDate": meals_by_date,
        "metricsByDate": metrics_by_date,
        "workoutLogs": workout_logs,
    }
    return {
        "ok": True,
        "exists": True,
        "userId": uid,
        "updatedAt": user_row.updated_at.isoformat() + "Z",
        "state": merged_state,
    }


@app.put("/api/state")
def put_state(
    payload: StateSyncPayload,
    uid: str = Depends(resolve_user_id),
    db: Session = Depends(get_db),
):
    effective_uid = uid if uid != "default" else (payload.userId or "default")
    st = payload.state

    profile = st.get("profile") or {}
    plan = st.get("plan") or {}
    meals_by_date = st.get("mealsByDate") or {}
    metrics_by_date = st.get("metricsByDate") or {}
    workout_logs = st.get("workoutLogs") or []

    extra = {
        k: v
        for k, v in st.items()
        if k not in ("profile", "plan", "mealsByDate", "metricsByDate", "workoutLogs")
    }

    # 1. Upsert user_states
    user_row = db.query(UserStateRecord).filter(UserStateRecord.user_id == effective_uid).first()
    if not user_row:
        user_row = UserStateRecord(user_id=effective_uid)
        db.add(user_row)
    user_row.profile_json = json.dumps(profile, ensure_ascii=False)
    user_row.plan_json = json.dumps(plan, ensure_ascii=False)
    user_row.extra_state_json = json.dumps(extra, ensure_ascii=False)
    user_row.updated_at = datetime.utcnow()

    # 2. Sync meal_plogs table
    db.query(MealPlogRecord).filter(MealPlogRecord.user_id == effective_uid).delete()
    for date_str, groups in meals_by_date.items():
        if not isinstance(groups, list):
            continue
        for g in groups:
            items = g.get("items") or []
            sums = _summarize_items(items)
            db.add(
                MealPlogRecord(
                    user_id=effective_uid,
                    date=str(date_str),
                    meal_type=str(g.get("mealType", "午餐")),
                    time=str(g.get("time", "12:00")),
                    dish=g.get("dish"),
                    photo_url=g.get("photoUrl"),
                    gcs_uri=g.get("gcsUri"),
                    tint_color=g.get("tintColor"),
                    note=g.get("note"),
                    plog_style=g.get("plogStyle") or "nosh",
                    plog_tags_json=json.dumps(g.get("plogTags") or [], ensure_ascii=False),
                    items_json=json.dumps(items, ensure_ascii=False),
                    roast_json=json.dumps(g["roast"], ensure_ascii=False) if g.get("roast") else None,
                    total_kcal=int(sums["kcal"]),
                    total_carb=float(sums["carb"]),
                    total_protein=float(sums["protein"]),
                    total_fat=float(sums["fat"]),
                )
            )

    # 3. Sync daily_metrics table
    db.query(DailyMetricRecord).filter(DailyMetricRecord.user_id == effective_uid).delete()
    for date_str, m in metrics_by_date.items():
        if not isinstance(m, dict):
            continue
        db.add(
            DailyMetricRecord(
                user_id=effective_uid,
                date=str(date_str),
                steps=int(m.get("steps", 0) or 0),
                water_ml=int(m.get("waterMl", 0) or 0),
                sleep_min=int(m.get("sleepMin", 0) or 0),
                weight_kg=float(m.get("weightKg", 65.0) or 65.0),
                extra_burn_kcal=int(m.get("extraBurnKcal", 0) or 0),
            )
        )

    # 4. Sync workout_logs table
    db.query(WorkoutLogRecord).filter(WorkoutLogRecord.user_id == effective_uid).delete()
    for w in workout_logs:
        if not isinstance(w, dict) or not w.get("id"):
            continue
        db.add(
            WorkoutLogRecord(
                id=str(w["id"]),
                user_id=effective_uid,
                date=str(w.get("date", "")),
                payload_json=json.dumps(w, ensure_ascii=False),
                kcal=int(w.get("kcal", 0) or 0),
                duration_min=int(w.get("durationMin", 0) or 0),
            )
        )

    db.commit()
    return {"ok": True, "userId": effective_uid, "savedAt": datetime.utcnow().isoformat() + "Z"}


@app.get("/api/plogs")
def list_plogs(
    uid: str = Depends(resolve_user_id),
    date: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(MealPlogRecord).filter(MealPlogRecord.user_id == uid)
    if date:
        q = q.filter(MealPlogRecord.date == date)
    rows = q.order_by(MealPlogRecord.date.desc(), MealPlogRecord.id.desc()).limit(100).all()
    return {"ok": True, "items": [{"date": r.date, **_plog_row_to_group(r)} for r in rows]}


@app.post("/api/plogs")
def upsert_plog(
    payload: PlogUpsertPayload,
    uid: str = Depends(resolve_user_id),
    db: Session = Depends(get_db),
):
    effective_uid = uid if uid != "default" else payload.userId
    row = (
        db.query(MealPlogRecord)
        .filter(
            MealPlogRecord.user_id == effective_uid,
            MealPlogRecord.date == payload.date,
            MealPlogRecord.meal_type == payload.mealType,
        )
        .first()
    )
    sums = _summarize_items(payload.items)
    if not row:
        row = MealPlogRecord(
            user_id=effective_uid,
            date=payload.date,
            meal_type=payload.mealType,
        )
        db.add(row)
    row.time = payload.time
    row.dish = payload.dish
    row.photo_url = payload.photoUrl
    row.gcs_uri = payload.gcsUri
    row.tint_color = payload.tintColor
    row.note = payload.note
    row.plog_style = payload.plogStyle or "nosh"
    row.plog_tags_json = json.dumps(payload.plogTags, ensure_ascii=False)
    row.items_json = json.dumps(payload.items, ensure_ascii=False)
    row.roast_json = json.dumps(payload.roast, ensure_ascii=False) if payload.roast else None
    row.total_kcal = int(sums["kcal"])
    row.total_carb = float(sums["carb"])
    row.total_protein = float(sums["protein"])
    row.total_fat = float(sums["fat"])
    db.commit()
    db.refresh(row)
    return {"ok": True, "item": {"date": row.date, **_plog_row_to_group(row)}}


@app.delete("/api/plogs/{plog_id}")
def delete_plog(plog_id: int, db: Session = Depends(get_db)):
    row = db.query(MealPlogRecord).filter(MealPlogRecord.id == plog_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Plog not found")
    db.delete(row)
    db.commit()
    return {"ok": True}


async def _call_llm_roast(req: RoastRequest) -> Optional[Dict[str, Any]]:
    """调用 OpenAI 兼容接口（DeepSeek/通义千问/Kimi/OpenAI）或 Gemini 生成结构化锐评 JSON"""
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not openai_key and not gemini_key:
        return None

    persona_desc = {
        "spicy": "幽默毒舌但友善的网感吐槽博主，一针见血指出热量/营养槽点或亮点，带点生活幽默",
        "coach": "专业硬核的健身营养教练，关注蛋白缺口、碳水窗口和训练匹配度",
        "gentle": "温柔治愈的夸夸搭子，提供满满情绪价值并温柔给出微调小建议",
    }.get(req.persona, "幽默毒舌的美食营养锐评员")

    foods_desc = "、".join(
        f"{i.get('name', '未知')}{i.get('portion_g', 0)}g" for i in req.items
    ) or req.dish

    if req.userReply:
        user_prompt = (
            f"人设：{persona_desc}。\n"
            f"餐别：{req.mealType}；菜品：{req.dish}；食材：{foods_desc}；"
            f"总热量 {req.totals.get('kcal', 0)} kcal（碳水 {req.totals.get('carb', 0)}g、蛋白 {req.totals.get('protein', 0)}g、脂肪 {req.totals.get('fat', 0)}g）。\n"
            f"用户刚辩解说：「{req.userReply}」。\n"
            f"请用 JSON 返回：{{\"aiCounter\": \"不超过60字的幽默回怼/回应\"}}"
        )
    else:
        user_prompt = (
            f"人设：{persona_desc}。\n"
            f"餐别：{req.mealType}；菜品：{req.dish}；食材：{foods_desc}；"
            f"总热量 {req.totals.get('kcal', 0)} kcal（碳水 {req.totals.get('carb', 0)}g、蛋白 {req.totals.get('protein', 0)}g、脂肪 {req.totals.get('fat', 0)}g）。\n"
            f"请严格返回 JSON：{{\"score\": 8.5, \"badge\": \"4-5字趣味称号\", \"text\": \"不超过65字的锐评正文\", \"tip\": \"不超过28字的实用微调建议\"}}"
        )

    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            if openai_key:
                base_url = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").strip().rstrip("/")
                model = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()
                resp = await client.post(
                    f"{base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {openai_key}"},
                    json={
                        "model": model,
                        "temperature": 0.85,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {"role": "system", "content": "你是 Orea 饮食 App 的食物 Plog 锐评官，只输出合法 JSON。"},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                )
                if resp.is_success:
                    content = resp.json()["choices"][0]["message"]["content"]
                    parsed = json.loads(content)
                    parsed["provider"] = "openai-compatible"
                    parsed["model"] = model
                    return parsed
            elif gemini_key:
                model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={gemini_key}"
                resp = await client.post(
                    url,
                    json={
                        "contents": [{"parts": [{"text": user_prompt}]}],
                        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.85},
                    },
                )
                if resp.is_success:
                    text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                    parsed = json.loads(text)
                    parsed["provider"] = "gemini"
                    parsed["model"] = model
                    return parsed
    except Exception:
        return None
    return None


@app.post("/api/roast")
async def roast_meal(req: RoastRequest):
    llm_result = await _call_llm_roast(req)
    if llm_result:
        return {"ok": True, **llm_result}
    return {"ok": False, "provider": "local-fallback", "message": "未配置云端大模型 API Key，前端将使用本地锐评引擎"}


def _match_food_from_db(name: str) -> Optional[Dict[str, Any]]:
    """仅做高置信度精确/别名匹配，避免把复杂熟菜误匹配成低热量生食材导致热量失真"""
    foods = load_foods()
    q = name.strip().lower()
    if not q or len(q) < 2:
        return None
    for f in foods:
        fn = str(f.get("name", "")).lower()
        aliases = [str(a).lower() for a in (f.get("aliases") or [])]
        if fn == q or any(a == q for a in aliases):
            return f
    return None


@app.post("/api/recognize")
async def recognize_food(req: RecognizeRequest):
    """在 GCloud 云端调用通义千问 Qwen-VL / Qwen-Plus 精准识别食物图片或描述并估算热量"""
    t0 = datetime.utcnow()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not openai_key:
        raise HTTPException(status_code=503, detail="云端未配置 OPENAI_API_KEY")

    base_url = os.getenv("OPENAI_BASE_URL", "https://dashscope.aliyuncs.com/compatible-mode/v1").strip().rstrip("/")
    has_image = bool(req.image and (req.image.startswith("data:image/") or req.image.startswith("http")))
    primary_model = (
        os.getenv("OPENAI_VISION_MODEL", "qwen3-vl-plus").strip()
        if has_image
        else os.getenv("OPENAI_MODEL", "qwen-plus").strip()
    )
    candidate_models = [primary_model]
    if has_image:
        for fb in ("qwen3-vl-plus", "qwen3.8-omni-flash", "qwen3.8-flash"):
            if fb not in candidate_models:
                candidate_models.append(fb)

    instruction = (
        "你是资深中国临床营养师与视觉热量估算专家。请仔细观察图片（或描述）中的每一种真实食物、烹饪方式（清炒/红烧/油炸/汤/酱料/饮品甜度）和餐具大小，"
        "逐项估算真实可食部克数与准确热量/三大营养素（含烹调油与酱汁热量，不要偏低也不要编造画面中没有的食物）。\n"
        "严格输出合法 JSON 对象，格式如下：\n"
        "{\"dish\": \"简短自然的整餐菜名\", \"description\": \"一句话客观食物描述与总份量\", "
        "\"items\": [{\"name\": \"具体食物名\", \"portion_g\": 150, \"kcal\": 235, \"carb\": 18.0, \"protein\": 16.5, \"fat\": 10.2}]}\n"
        "要求：items 数量 1~7 个；热量需与 4*carb + 4*protein + 9*fat 基本一致；只输出 JSON，不要 markdown 代码块。"
    )
    if req.note:
        instruction += f"\n用户补充说明：{req.note}"

    user_content: Any = (
        [
            {"type": "image_url", "image_url": {"url": req.image}},
            {"type": "text", "text": instruction},
        ]
        if has_image
        else instruction
    )

    parsed = None
    used_model = primary_model
    last_err = ""
    async with httpx.AsyncClient(timeout=35.0) as client:
        for m in candidate_models:
            try:
                body: Dict[str, Any] = {
                    "model": m,
                    "temperature": 0.15,
                    "messages": [
                        {"role": "system", "content": "你是精准食物热量识别引擎，只输出合法 JSON 对象。"},
                        {"role": "user", "content": user_content},
                    ],
                }
                if not has_image:
                    body["response_format"] = {"type": "json_object"}
                resp = await client.post(
                    f"{base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {openai_key}"},
                    json=body,
                )
                if not resp.is_success:
                    last_err = f"{m} HTTP {resp.status_code}: {resp.text[:160]}"
                    continue
                raw_content = str(resp.json()["choices"][0]["message"]["content"]).strip()
                # Strip optional ```json ... ``` wrapper from vision models
                if raw_content.startswith("```"):
                    raw_content = raw_content.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
                parsed = json.loads(raw_content)
                used_model = m
                break
            except Exception as exc:
                last_err = f"{m}: {exc}"
                continue

    if not parsed or not isinstance(parsed, dict):
        raise HTTPException(status_code=502, detail=f"Qwen 云端识别失败: {last_err}")

    anchors = [[38, 40], [66, 42], [46, 68], [26, 60], [64, 66], [50, 32], [32, 74]]
    out_items: List[Dict[str, Any]] = []
    unmatched: List[str] = []
    for idx, raw in enumerate(parsed.get("items") or []):
        name = str(raw.get("name", "")).strip()
        if not name:
            continue
        grams = max(5, int(round(float(raw.get("portion_g", 120) or 120))))
        hit = _match_food_from_db(name)
        ai_kcal = float(raw.get("kcal", 0) or 0)
        if hit and ai_kcal <= 0:
            k = grams / 100.0
            kcal = round(float(hit["kcal"]) * k)
            carb = round(float(hit["carb"]) * k, 1)
            protein = round(float(hit["protein"]) * k, 1)
            fat = round(float(hit["fat"]) * k, 1)
            per100 = {
                "kcal": hit["kcal"],
                "carb": hit["carb"],
                "protein": hit["protein"],
                "fat": hit["fat"],
            }
            food_id = hit.get("id")
            matched = True
        else:
            carb = round(max(0.0, float(raw.get("carb", 10) or 0)), 1)
            protein = round(max(0.0, float(raw.get("protein", 8) or 0)), 1)
            fat = round(max(0.0, float(raw.get("fat", 5) or 0)), 1)
            computed_kcal = round(carb * 4 + protein * 4 + fat * 9)
            kcal = round(ai_kcal) if ai_kcal > 0 else computed_kcal
            f100 = 100.0 / grams
            per100 = {
                "kcal": round(kcal * f100),
                "carb": round(carb * f100, 1),
                "protein": round(protein * f100, 1),
                "fat": round(fat * f100, 1),
            }
            food_id = hit.get("id") if hit else None
            matched = bool(hit)
            if not hit:
                unmatched.append(name)

        out_items.append(
            {
                "id": f"qwen-{uuid.uuid4().hex[:8]}",
                "foodId": food_id,
                "name": name,
                "portion_g": grams,
                "kcal": kcal,
                "carb": carb,
                "protein": protein,
                "fat": fat,
                "per100": per100,
                "img": req.image or "/assets/food-hero.png",
                "matched": matched,
                "confidence": 0.94 if has_image else 0.88,
                "anchor": anchors[idx % len(anchors)],
            }
        )

    totals = _summarize_items(out_items)
    elapsed_ms = int((datetime.utcnow() - t0).total_seconds() * 1000)
    return {
        "ok": True,
        "dish": parsed.get("dish") or " & ".join(i["name"] for i in out_items),
        "description": parsed.get("description") or "",
        "items": out_items,
        "totals": totals,
        "unmatched": unmatched,
        "provider": "gcloud-qwen",
        "model": used_model,
        "escalated": used_model == "qwen-vl-max",
        "cost": {"usd": 0},
        "elapsedMs": elapsed_ms,
    }


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8787"))
    uvicorn.run("backend.main:app", host="0.0.0.0", port=port, reload=True)
