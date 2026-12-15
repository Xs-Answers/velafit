from __future__ import annotations

import json
import re
from typing import Any

import httpx

from ..core.config import get_settings


def parse_vision_analysis(raw: str) -> dict[str, Any] | None:
    """Parse the strict-JSON response from the vision model into food items."""
    text = (raw or "").strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[-1]
        if text.rstrip().endswith("```"):
            text = text.rsplit("```", 1)[0]
        text = text.strip()
    match = re.search(r"\{[\s\S]*\}", text)
    candidate = match.group(0) if match else text
    try:
        parsed = json.loads(candidate)
    except Exception:
        return None
    if not isinstance(parsed, dict):
        return None
    items: list[dict[str, Any]] = []
    raw_items = parsed.get("items") or []
    if isinstance(raw_items, list):
        for it in raw_items[:10]:
            if not isinstance(it, dict):
                continue
            name = str(it.get("name") or it.get("food") or "").strip()
            if not name:
                continue
            try:
                grams = float(it.get("grams") or it.get("portion_g") or it.get("gram") or 100)
            except Exception:
                grams = 100.0
            grams = max(10.0, min(2000.0, round(grams)))
            items.append({"name": name[:40], "grams": grams})
    is_food_raw = parsed.get("is_food")
    is_food = bool(items) if is_food_raw is None else bool(is_food_raw) and bool(items)
    return {
        "is_food": is_food,
        "dish": str(parsed.get("dish") or "").strip()[:80],
        "description": str(parsed.get("description") or "").strip()[:500],
        "items": items if is_food else [],
        "confidence": parsed.get("confidence"),
    }


class VisionService:
    """Image -> structured foods only. Calorie math and persistence stay in tools."""

    async def analyze(self, image_data_url: str, user_note: str) -> dict[str, Any]:
        settings = get_settings()
        if not settings.effective_openai_key:
            return {"ok": False, "error": "服务端未配置视觉模型 API Key", "items": [], "dish": "", "description": ""}
        if not image_data_url:
            return {"ok": False, "error": "图片数据为空", "items": [], "dish": "", "description": ""}

        prompt = (
            "你是 VelaFit 的餐食视觉识别助手。请仔细观察图片，只输出一个合法 JSON 对象（不要 markdown 代码块、不要解释）：\n"
            '{"is_food": true, "dish": "整餐中文菜名", "description": "一句话客观描述画面中的食物、烹饪方式和组成", '
            '"items": [{"name": "中文食物名", "grams": 150}], "confidence": 0.9}\n'
            "规则：逐个列出画面中真实可见的食物（主食/肉类/蔬菜/酱汁等）并估算可食部克数，不要编造画面里没有的食物，不要输出热量；"
            "如果图片不是食物或没有可记录的食材，is_food=false、items=[]，并在 description 中客观描述图片内容。\n"
            f"用户补充说明：{user_note or '无'}"
        )
        candidate_models: list[str] = []
        for item in (settings.effective_vision_model, "qwen3-vl-plus", "qwen-vl-plus", "qwen-vl-max"):
            model_name = (item or "").strip()
            if model_name and model_name not in candidate_models:
                candidate_models.append(model_name)

        last_err = ""
        async with httpx.AsyncClient(timeout=45.0) as client:
            for model_name in candidate_models:
                try:
                    resp = await client.post(
                        f"{settings.effective_openai_base_url}/chat/completions",
                        headers={"Authorization": f"Bearer {settings.effective_openai_key}"},
                        json={
                            "model": model_name,
                            "temperature": 0.1,
                            "messages": [
                                {
                                    "role": "user",
                                    "content": [
                                        {"type": "image_url", "image_url": {"url": image_data_url}},
                                        {"type": "text", "text": prompt},
                                    ],
                                }
                            ],
                        },
                    )
                    if not resp.is_success:
                        last_err = f"{model_name} HTTP {resp.status_code}: {resp.text[:160]}"
                        continue
                    raw = str(resp.json()["choices"][0]["message"].get("content") or "")
                    parsed = parse_vision_analysis(raw)
                    if parsed is None:
                        last_err = f"{model_name}: 返回内容不是合法 JSON"
                        continue
                    return {"ok": True, "model": model_name, **parsed}
                except Exception as exc:
                    last_err = f"{model_name}: {type(exc).__name__}: {str(exc)[:160]}"
        return {"ok": False, "error": last_err or "视觉模型调用失败", "items": [], "dish": "", "description": ""}
