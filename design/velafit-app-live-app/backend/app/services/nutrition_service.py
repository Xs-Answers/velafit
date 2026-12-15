import json
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from fastapi import HTTPException

from ..core.config import PROJECT_ROOT, get_settings
from ..repositories.velafit_repo import summarize_items

FOODS_JSON_PATH = PROJECT_ROOT / "public" / "data" / "foods.json"
_FOODS_CACHE: Optional[List[Dict[str, Any]]] = None

UNIT_GRAMS_MAP = {
    "碗": 250,
    "份": 200,
    "盘": 220,
    "杯": 250,
    "瓶": 330,
    "个": 60,
    "颗": 55,
    "根": 120,
    "片": 35,
    "勺": 15,
    "把": 30,
    "块": 80,
    "盒": 250,
    "袋": 100,
}

CN_NUM_MAP = {
    "半": 0.5,
    "一": 1.0,
    "二": 2.0,
    "两": 2.0,
    "三": 3.0,
    "四": 4.0,
    "五": 5.0,
    "六": 6.0,
}


def load_foods() -> List[Dict[str, Any]]:
    global _FOODS_CACHE
    if _FOODS_CACHE is not None:
        return _FOODS_CACHE
    if FOODS_JSON_PATH.exists():
        _FOODS_CACHE = json.loads(FOODS_JSON_PATH.read_text(encoding="utf-8"))
    else:
        _FOODS_CACHE = []
    return _FOODS_CACHE


def search_foods(query: str, limit: int = 24) -> List[Dict[str, Any]]:
    foods = load_foods()
    q = query.strip().lower()
    if not q:
        return foods[:limit]
    scored: List[tuple[int, Dict[str, Any]]] = []
    for f in foods:
        name_l = str(f.get("name", "")).lower()
        aliases = [str(a).lower() for a in (f.get("aliases") or [])]
        score = 0
        if name_l == q:
            score = 200
        elif name_l.startswith(q):
            score = 140 - len(name_l)
        elif q in name_l:
            score = 100 - len(name_l)
        elif any(a == q for a in aliases):
            score = 130
        elif any(q in a for a in aliases):
            score = 70
        elif len(q) >= 2 and name_l and name_l in q:
            score = 60 + len(name_l)
        if score > 0:
            scored.append((score, f))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [f for _, f in scored[:limit]]


def match_food_exact(name: str) -> Optional[Dict[str, Any]]:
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


def resolve_food_nutrition(name: str, grams: float = 100.0) -> Dict[str, Any]:
    """Deterministic lookup against VelaFit's 1,780-item nutrition DB (zero LLM calorie hallucination)."""
    g = max(5.0, min(2500.0, round(float(grams or 100.0), 1)))
    hits = search_foods(name, 3)
    best = hits[0] if hits else None
    if best:
        k = g / 100.0
        return {
            "id": f"ag_{uuid.uuid4().hex[:8]}",
            "foodId": best.get("id"),
            "name": best["name"],
            "portion_g": round(g),
            "kcal": round(float(best.get("kcal", 0)) * k),
            "carb": round(float(best.get("carb", 0)) * k, 1),
            "protein": round(float(best.get("protein", 0)) * k, 1),
            "fat": round(float(best.get("fat", 0)) * k, 1),
            "per100": {
                "kcal": float(best.get("kcal", 0)),
                "carb": float(best.get("carb", 0)),
                "protein": float(best.get("protein", 0)),
                "fat": float(best.get("fat", 0)),
            },
            "img": "/assets/food-hero.png",
            "matched": True,
            "confidence": 0.92,
            "alternatives": [{"id": h.get("id"), "name": h.get("name"), "kcal": h.get("kcal")} for h in hits[1:]],
        }

    # Conservative fallback estimate when item is not in foods.json
    k = g / 100.0
    per100 = {"kcal": 135.0, "carb": 16.0, "protein": 8.0, "fat": 4.2}
    return {
        "id": f"ag_{uuid.uuid4().hex[:8]}",
        "foodId": None,
        "name": name.strip() or "自定义餐食",
        "portion_g": round(g),
        "kcal": round(per100["kcal"] * k),
        "carb": round(per100["carb"] * k, 1),
        "protein": round(per100["protein"] * k, 1),
        "fat": round(per100["fat"] * k, 1),
        "per100": per100,
        "img": "/assets/food-hero.png",
        "matched": False,
        "confidence": 0.65,
        "alternatives": [],
    }


async def recognize_food_ai(
    *, image: Optional[str], note: Optional[str]
) -> Dict[str, Any]:
    """Cloud Qwen-VL / OpenAI-compatible food photo & text recognition."""
    t0 = datetime.utcnow()
    settings = get_settings()
    openai_key = settings.effective_openai_key
    if not openai_key:
        raise HTTPException(status_code=503, detail="云端未配置 OPENAI_API_KEY")

    base_url = settings.effective_openai_base_url
    has_image = bool(image and (image.startswith("data:image/") or image.startswith("http")))
    primary_model = settings.openai_vision_model if has_image else settings.effective_chat_model
    candidate_models = [primary_model]
    if has_image:
        for fb in ("qwen3-vl-plus", "qwen-vl-plus", "qwen3.8-omni-flash"):
            if fb not in candidate_models:
                candidate_models.append(fb)

    instruction = (
        "你是资深中国临床营养师与视觉热量估算专家。请仔细观察图片（或描述）中的每一种真实食物、烹饪方式和餐具大小，"
        "逐项估算真实可食部克数与准确热量/三大营养素（含烹调油与酱汁热量，不要偏低也不要编造画面中没有的食物）。\n"
        "严格输出合法 JSON 对象：{\"dish\": \"整餐菜名\", \"description\": \"一句话客观描述\", "
        "\"items\": [{\"name\": \"食物名\", \"portion_g\": 150, \"kcal\": 235, \"carb\": 18.0, \"protein\": 16.5, \"fat\": 10.2}]}\n"
        "只输出 JSON，不要 markdown 代码块。"
    )
    if note:
        instruction += f"\n用户补充说明：{note}"

    user_content: Any = (
        [{"type": "image_url", "image_url": {"url": image}}, {"type": "text", "text": instruction}]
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
                if raw_content.startswith("```"):
                    raw_content = raw_content.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
                parsed = json.loads(raw_content)
                used_model = m
                break
            except Exception as exc:
                last_err = f"{m}: {exc}"

    if not parsed or not isinstance(parsed, dict):
        raise HTTPException(status_code=502, detail=f"云端食物识别失败: {last_err}")

    anchors = [[38, 40], [66, 42], [46, 68], [26, 60], [64, 66], [50, 32], [32, 74]]
    out_items: List[Dict[str, Any]] = []
    unmatched: List[str] = []
    for idx, raw in enumerate(parsed.get("items") or []):
        name = str(raw.get("name", "")).strip()
        if not name:
            continue
        grams = max(5, int(round(float(raw.get("portion_g", 120) or 120))))
        hit = match_food_exact(name)
        ai_kcal = float(raw.get("kcal", 0) or 0)
        if hit and ai_kcal <= 0:
            k = grams / 100.0
            kcal = round(float(hit["kcal"]) * k)
            carb = round(float(hit["carb"]) * k, 1)
            protein = round(float(hit["protein"]) * k, 1)
            fat = round(float(hit["fat"]) * k, 1)
            per100 = {"kcal": hit["kcal"], "carb": hit["carb"], "protein": hit["protein"], "fat": hit["fat"]}
            food_id = hit.get("id")
            matched = True
        else:
            carb = round(max(0.0, float(raw.get("carb", 10) or 0)), 1)
            protein = round(max(0.0, float(raw.get("protein", 8) or 0)), 1)
            fat = round(max(0.0, float(raw.get("fat", 5) or 0)), 1)
            kcal = round(ai_kcal) if ai_kcal > 0 else round(carb * 4 + protein * 4 + fat * 9)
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
                "img": image or "/assets/food-hero.png",
                "matched": matched,
                "confidence": 0.94 if has_image else 0.88,
                "anchor": anchors[idx % len(anchors)],
            }
        )

    totals = summarize_items(out_items)
    elapsed_ms = int((datetime.utcnow() - t0).total_seconds() * 1000)
    return {
        "ok": True,
        "dish": parsed.get("dish") or " & ".join(i["name"] for i in out_items),
        "description": parsed.get("description") or "",
        "items": out_items,
        "totals": totals,
        "unmatched": unmatched,
        "provider": "gcloud-llm",
        "model": used_model,
        "escalated": used_model == "qwen-vl-max",
        "cost": {"usd": 0},
        "elapsedMs": elapsed_ms,
    }


async def call_llm_roast(
    *,
    dish: str,
    meal_type: str,
    items: List[Dict[str, Any]],
    totals: Dict[str, float],
    persona: str,
    user_reply: Optional[str],
) -> Optional[Dict[str, Any]]:
    settings = get_settings()
    openai_key = settings.effective_openai_key
    gemini_key = settings.gemini_api_key.strip()
    if not openai_key and not gemini_key:
        return None

    persona_desc = {
        "spicy": "幽默毒舌但友善的网感吐槽博主，一针见血指出热量/营养槽点或亮点，带点生活幽默",
        "coach": "专业硬核的健身营养教练，关注蛋白缺口、碳水窗口和训练匹配度",
        "gentle": "温柔治愈的夸夸搭子，提供满满情绪价值并温柔给出微调小建议",
    }.get(persona, "幽默毒舌的美食营养锐评员")

    foods_desc = "、".join(f"{i.get('name', '未知')}{i.get('portion_g', 0)}g" for i in items) or dish
    if user_reply:
        user_prompt = (
            f"人设：{persona_desc}。\n"
            f"餐别：{meal_type}；菜品：{dish}；食材：{foods_desc}；"
            f"总热量 {totals.get('kcal', 0)} kcal（碳水 {totals.get('carb', 0)}g、蛋白 {totals.get('protein', 0)}g、脂肪 {totals.get('fat', 0)}g）。\n"
            f"用户刚辩解说：「{user_reply}」。\n"
            f'请用 JSON 返回：{{"aiCounter": "不超过60字的幽默回怼/回应"}}'
        )
    else:
        user_prompt = (
            f"人设：{persona_desc}。\n"
            f"餐别：{meal_type}；菜品：{dish}；食材：{foods_desc}；"
            f"总热量 {totals.get('kcal', 0)} kcal（碳水 {totals.get('carb', 0)}g、蛋白 {totals.get('protein', 0)}g、脂肪 {totals.get('fat', 0)}g）。\n"
            f'请严格返回 JSON：{{"score": 8.5, "badge": "4-5字趣味称号", "text": "不超过65字的锐评正文", "tip": "不超过28字的实用微调建议"}}'
        )

    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            if openai_key:
                resp = await client.post(
                    f"{settings.effective_openai_base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {openai_key}"},
                    json={
                        "model": settings.effective_chat_model,
                        "temperature": 0.85,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {"role": "system", "content": "你是 VelaFit 饮食 App 的食物 Plog 锐评官，只输出合法 JSON。"},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                )
                if resp.is_success:
                    parsed = json.loads(resp.json()["choices"][0]["message"]["content"])
                    parsed["provider"] = "openai-compatible"
                    parsed["model"] = settings.effective_chat_model
                    return parsed
            elif gemini_key:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent?key={gemini_key}"
                resp = await client.post(
                    url,
                    json={
                        "contents": [{"parts": [{"text": user_prompt}]}],
                        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.85},
                    },
                )
                if resp.is_success:
                    parsed = json.loads(resp.json()["candidates"][0]["content"]["parts"][0]["text"])
                    parsed["provider"] = "gemini"
                    parsed["model"] = settings.gemini_model
                    return parsed
    except Exception:
        return None
    return None
