import json
import re
import time
from datetime import datetime, timedelta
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
            "description": "从 VelaFit 1,780 条食物成分库精确查询指定克数食物的 kcal/碳水/蛋白/脂肪。严禁心算热量。",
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
            "name": "update_meal",
            "description": "更正用户在指定日期某一餐的已记录明细（用于用户纠正图片识别或录入错误，如「这是牛肉」「不是红烧肉」）。先用 get_user_context 查看 todayMeals 中的 mealType 与 items，再用更正后的完整 items 覆盖该餐；热量仍由本地食物库确定性计算。",
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {"type": "string", "description": "日期 YYYY-MM-DD"},
                    "meal_type": {"type": "string", "enum": ["早餐", "午餐", "晚餐", "加餐"]},
                    "items": {
                        "type": "array",
                        "description": "更正后的完整餐次明细（替换该餐原有全部明细）",
                        "items": {
                            "type": "object",
                            "properties": {
                                "name": {"type": "string"},
                                "grams": {"type": "number"},
                            },
                            "required": ["name", "grams"],
                        },
                    },
                    "dish": {"type": "string", "description": "更正后的整餐菜名（可选）"},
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
            "description": "从 VelaFit 动作库检索合法的动作 ID、中文名、器械与目标肌群。",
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
    {
        "type": "function",
        "function": {
            "name": "save_user_memory",
            "description": "P0 长期记忆：保存用户的伤病禁忌（如膝盖/腰/肩伤）、饮食过敏/偏好（如乳糖不耐、不吃香菜、素食）、器械条件（如居家哑铃/无器械）或长期目标，供后续所有对话自动参考。",
            "parameters": {
                "type": "object",
                "properties": {
                    "category": {
                        "type": "string",
                        "enum": ["injury", "allergy", "equipment", "preference", "goal"],
                    },
                    "memory_key": {"type": "string", "description": "简短归一化键，如 knee_injury / lactose_intolerance / home_dumbbells"},
                    "content": {"type": "string", "description": "具体记忆内容，如 右膝半月板不适，避免深蹲和跳跃"},
                },
                "required": ["category", "memory_key", "content"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_progress_analytics",
            "description": "P1 长周期趋势与异常数据审计：分析近 N 天（默认 14 天，最多 60 天）的体重斜率、蛋白质达标率、热量缺口、训练频率与容量，并自动过滤与报告异常/录错数据（如负热量、体重手误、极端低卡等）。",
            "parameters": {
                "type": "object",
                "properties": {
                    "days": {"type": "integer", "description": "分析天数，7~60，默认 14"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_daily_goals",
            "description": "SparkyFitness 风格目标版本更新：调整用户的每日热量上限、三大营养素目标（碳水/蛋白/脂肪）或步数/饮水目标，并持久化保存。",
            "parameters": {
                "type": "object",
                "properties": {
                    "kcal_limit": {"type": "integer", "description": "每日热量上限 kcal（1000~5000）"},
                    "protein_g": {"type": "integer", "description": "每日蛋白质目标 g（30~350）"},
                    "carb_g": {"type": "integer", "description": "每日碳水目标 g（30~600）"},
                    "fat_g": {"type": "integer", "description": "每日脂肪目标 g（20~200）"},
                },
            },
        },
    },
]


def _build_provider_tools(strict_mode: bool = False) -> List[Dict[str, Any]]:
    """Build OpenAI/DeepSeek compatible tool schemas; enables strict JSON validation on DeepSeek /beta."""
    if not strict_mode:
        return OPENAI_TOOLS
    strict_tools: List[Dict[str, Any]] = []
    for item in OPENAI_TOOLS:
        fn = dict(item.get("function", {}))
        params = dict(fn.get("parameters", {"type": "object", "properties": {}}))
        params["additionalProperties"] = False
        fn["parameters"] = params
        fn["strict"] = True
        strict_tools.append({"type": "function", "function": fn})
    return strict_tools

# P1 伤病禁忌高危动作映射（Plan-Verify 安全护栏）
INJURY_RISK_KEYWORDS: Dict[str, List[str]] = {
    "膝": ["深蹲", "箭步蹲", "弓步", "跳跃", "波比", "跑", "腿举", "蛙跳", "squat", "lunge", "jump"],
    "腰": ["硬拉", "仰卧起坐", "早安式", "卷腹", "大重量", "deadlift", "sit-up", "good morning"],
    "肩": ["推举", "过头", "侧平举", "臂屈伸", "抓举", "overhead", "press", "dip", "upright"],
    "腕": ["俯卧撑", "平板支撑", "卧推", "倒立", "push-up", "bench", "plank"],
}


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


def _parse_vision_analysis(raw: str) -> Optional[Dict[str, Any]]:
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
    items: List[Dict[str, Any]] = []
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


class AgentService:
    """VelaFit Coach Agent: LLM Function-Calling loop + deterministic DB write tools + offline NLU fallback."""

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

    async def _auto_extract_memories(self, user_id: str, text: str) -> List[Dict[str, str]]:
        """P0: 轻量规则前置提取明显伤病/过敏/器械记忆，防止漏存。"""
        saved: List[Dict[str, str]] = []
        rules = [
            ("injury", "knee_injury", r"(?:膝盖|半月板|髌骨)[^，。,.]{0,12}(?:痛|疼|伤|不适|积液)", "膝盖不适，训练需规避深蹲/跳跃等高冲击动作"),
            ("injury", "back_injury", r"(?:腰椎|腰部|下背|腰间盘|腰)[^，。,.]{0,12}(?:痛|疼|伤|不适|突出)", "腰部不适，训练需规避大重量硬拉与仰卧起坐"),
            ("injury", "shoulder_injury", r"(?:肩膀|肩袖|肩周|肩部)[^，。,.]{0,12}(?:痛|疼|伤|不适|弹响)", "肩部不适，训练需规避大重量过头推举"),
            ("injury", "wrist_injury", r"(?:手腕|腕关节)[^，。,.]{0,10}(?:痛|疼|伤|不适)", "手腕不适，训练需减轻撑地负荷"),
            ("allergy", "lactose_intolerance", r"(?:乳糖不耐|不能喝牛奶|牛奶过敏)", "乳糖不耐受，推荐无乳糖奶/豆浆/分离乳清"),
            ("allergy", "seafood_allergy", r"(?:海鲜过敏|虾过敏|鱼过敏)", "海鲜过敏，蛋白质来源优先禽肉/蛋/豆制品"),
            ("allergy", "peanut_nut_allergy", r"(?:花生过敏|坚果过敏|腰果过敏|杏仁过敏)", "坚果/花生过敏，避免坚果及含坚果酱料"),
            ("allergy", "egg_allergy", r"(?:鸡蛋过敏|蛋类过敏|不能吃鸡蛋)", "鸡蛋过敏，蛋白质来源优先肉类/豆制品"),
            ("allergy", "gluten_allergy", r"(?:麸质过敏|面筋过敏|乳糜泻)", "麸质过敏，主食选择米饭/杂粮/薯类"),
            ("preference", "vegetarian", r"(?:吃素|素食|不吃肉)", "素食偏好，优先豆制品/鸡蛋/植物蛋白"),
            ("preference", "no_pork", r"(?:不吃猪肉|忌口猪肉|猪肉忌口)", "不吃猪肉"),
            ("preference", "no_beef", r"(?:不吃牛肉|忌口牛肉|牛肉忌口)", "不吃牛肉"),
            ("preference", "no_cilantro", r"(?:不吃香菜|不要香菜|香菜忌口)", "不吃香菜"),
            ("preference", "mild_diet", r"(?:不吃辣|忌辣|少辣|清淡饮食|低盐饮食)", "偏好清淡少辣饮食"),
            ("equipment", "home_dumbbells", r"(?:家里只有哑铃|居家哑铃|一对哑铃)", "居家训练，可用器械为哑铃"),
            ("equipment", "gym_access", r"(?:健身房|去健身房|健身房训练)", "可使用健身房器械"),
            ("equipment", "no_equipment", r"(?:无器械|徒手|宿舍|没器械)", "无器械徒手训练环境"),
        ]
        for cat, key, pat, desc in rules:
            if re.search(pat, text):
                await self.repo.upsert_user_memory(
                    user_id, category=cat, memory_key=key, content=desc, confidence=0.92, source="auto"
                )
                saved.append({"category": cat, "key": key, "content": desc})
        return saved

    async def _analyze_image_for_agent(self, image_data_url: str, user_note: str) -> Dict[str, Any]:
        """P0-2: Qwen-VL reads the image; calories are still computed by the local food DB."""
        settings = get_settings()
        if not settings.effective_openai_key:
            return {"ok": False, "error": "服务端未配置视觉模型 API Key", "items": [], "dish": "", "description": ""}
        if not image_data_url:
            return {"ok": False, "error": "图片数据为空", "items": [], "dish": "", "description": ""}

        prompt = (
            "你是 VelaFit 的餐食视觉识别助手。请仔细观察这张图片，只输出一个合法 JSON 对象（不要 markdown 代码块、不要解释）：\n"
            '{"is_food": true, "dish": "整餐中文菜名", "description": "一句话客观描述画面中的食物、烹饪方式和组成", '
            '"items": [{"name": "中文食物名", "grams": 150}], "confidence": 0.9}\n'
            "规则：逐个列出画面中真实可见的食物（主食/肉类/蔬菜/酱汁等）并估算可食部克数，不要编造画面里没有的食物，不要输出热量；"
            "如果图片不是食物或没有可记录的食材，is_food=false、items=[]，并在 description 中客观描述图片内容。\n"
            f"用户补充说明：{user_note or '无'}"
        )
        candidate_models: List[str] = []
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
                    parsed = _parse_vision_analysis(raw)
                    if parsed is None:
                        last_err = f"{model_name}: 返回内容不是合法 JSON"
                        continue
                    return {"ok": True, "model": model_name, **parsed}
                except Exception as exc:
                    last_err = f"{model_name}: {type(exc).__name__}: {str(exc)[:160]}"
        return {"ok": False, "error": last_err or "视觉模型调用失败", "items": [], "dish": "", "description": ""}

    async def _incorporate_image(
        self,
        user_id: str,
        date_str: str,
        clean_msg: str,
        image: str,
        tool_calls_log: List[Dict[str, Any]],
        actions_out: List[Dict[str, Any]],
        state_patch: Dict[str, Any],
    ) -> str:
        """Turn an image attachment into logged meal data and LLM follow-up context."""
        vision = await self._analyze_image_for_agent(image, clean_msg)
        tool_calls_log.append(
            {
                "name": "vision_analyze_image",
                "args": {"model": vision.get("model") or get_settings().effective_vision_model},
                "ok": bool(vision.get("ok")),
            }
        )
        if not vision.get("ok"):
            err = str(vision.get("error") or "视觉服务异常")[:180]
            return (
                f"{clean_msg}\n[系统提示：图片识别失败（{err}）。请如实告知用户当前无法读取这张图片，"
                "建议重新上传清晰的餐食照片；不要假装看到了图片内容，也不要编造图片内容。]"
            )

        dish = str(vision.get("dish") or "").strip()
        description = str(vision.get("description") or "").strip()
        items = vision.get("items") or []
        if not items:
            return (
                f"{clean_msg}\n[系统已完成图片理解：{description or dish or '未识别到食物'}。"
                "未识别到可记录的食物，请基于图片内容回答用户并给出后续建议；不要调用 log_meal，不要编造食物记录。]"
            )

        meal_type = _infer_meal_type(clean_msg)
        res = await self._execute_tool(
            user_id,
            date_str,
            "log_meal",
            {"date": date_str, "meal_type": meal_type, "items": items, "note": f"{clean_msg[:80]} | {dish}" if dish else clean_msg[:120]},
            actions_out,
            state_patch,
        )
        tool_calls_log.append(
            {
                "name": "vision_recognize_and_log_meal",
                "args": {"meal_type": meal_type, "items": items, "model": vision.get("model")},
                "ok": bool(res.get("ok")),
            }
        )
        if not res.get("ok"):
            return (
                f"{clean_msg}\n[系统已识别图片中的食物（{dish or '图片餐食'}："
                f"{', '.join(i['name'] + str(i['grams']) + 'g' for i in items)}），"
                f"但写入饮食记录失败（{res.get('error', '未知错误')}）。请告知用户识别结果并解释入库失败。]"
            )

        lg = res["logged"]
        if actions_out and actions_out[-1].get("type") == "MEAL_LOGGED":
            actions_out[-1]["dish"] = dish
            actions_out[-1]["description"] = description
        logged_text = " + ".join(i["name"] + str(i["portion_g"]) + "g" for i in lg["addedItems"])
        followup = (
            f"{clean_msg}\n[系统已完成餐食图片视觉识别并按本地食物库入库{meal_type}："
            f"菜品「{dish or logged_text}」，{logged_text}，合计 {lg['addedKcal']} kcal，蛋白 {lg['addedProtein']}g。"
            + (f"图片描述：{description}。" if description else "")
            + "请基于这些真实数据生成后续内容（不要重复调用 log_meal）：① 这道餐食的简短营养点评；"
            "② 结合今日剩余热量与蛋白质缺口给出下一餐建议（可调用 get_user_context）；"
            "③ 2~3 条接下来可执行的行动建议（饮食/饮水/训练等），并引用关键数字。]"
        )
        return followup

    async def _compute_progress_analytics(self, user_id: str, end_date: str, days: int = 14) -> Dict[str, Any]:
        """P1: 长周期（7~60天）趋势分析 + 脏数据/异常值自动检测过滤。"""
        days = max(7, min(60, int(days or 14)))
        try:
            end_dt = datetime.strptime(end_date, "%Y-%m-%d")
        except Exception:
            end_dt = datetime.now()
            end_date = end_dt.strftime("%Y-%m-%d")
        start_date = (end_dt - timedelta(days=days - 1)).strftime("%Y-%m-%d")

        profile = await self.repo.get_profile(user_id)
        targets = _compute_targets(profile)
        metrics = await self.repo.get_metrics_in_range(user_id, start_date, end_date)
        meals = await self.repo.get_meals_in_range(user_id, start_date, end_date)
        workouts = await self.repo.get_workouts_in_range(user_id, start_date, end_date)

        anomalies: List[Dict[str, Any]] = []

        # 1. 体重与日常指标清洗（拦截手误如 680kg、负数、单日暴涨 >8kg）
        clean_weights: List[tuple[str, float]] = []
        clean_steps: List[int] = []
        clean_sleep: List[int] = []
        last_valid_w: Optional[float] = None
        for m in metrics:
            w = m.weight_kg
            if w is not None:
                if w < 30.0 or w > 220.0:
                    anomalies.append({"date": m.record_date, "type": "invalid_weight", "value": w, "reason": "体重超出合理生理范围(30~220kg)，已自动剔除"})
                elif last_valid_w is not None and abs(w - last_valid_w) > 8.0:
                    anomalies.append({"date": m.record_date, "type": "weight_spike", "value": w, "reason": f"单日体重突变 {round(w - last_valid_w, 1)}kg，疑似录错已剔除"})
                else:
                    clean_weights.append((m.record_date, w))
                    last_valid_w = w
            if m.steps is not None and m.steps != 0:
                if m.steps < 0 or m.steps > 100000:
                    anomalies.append({"date": m.record_date, "type": "invalid_steps", "value": m.steps, "reason": "步数异常(<0或>10万)，已剔除"})
                else:
                    clean_steps.append(m.steps)
            if m.sleep_min is not None and m.sleep_min != 0:
                if m.sleep_min < 0 or m.sleep_min > 1080:
                    anomalies.append({"date": m.record_date, "type": "invalid_sleep", "value": m.sleep_min, "reason": "睡眠时长异常，已剔除"})
                else:
                    clean_sleep.append(m.sleep_min)

        # 2. 饮食按日聚合与清洗（拦截负热量、>8000kcal、极端节食 <800kcal）
        daily_meal_map: Dict[str, Dict[str, float]] = {}
        for meal in meals:
            if meal.total_kcal < 0 or meal.total_kcal > 6000:
                anomalies.append({"date": meal.record_date, "type": "invalid_meal_kcal", "value": meal.total_kcal, "reason": f"{meal.meal_type}热量异常({meal.total_kcal}kcal)，已剔除"})
                continue
            bucket = daily_meal_map.setdefault(meal.record_date, {"kcal": 0.0, "protein": 0.0, "carb": 0.0, "fat": 0.0})
            bucket["kcal"] += meal.total_kcal
            bucket["protein"] += meal.total_protein
            bucket["carb"] += meal.total_carb
            bucket["fat"] += meal.total_fat

        clean_day_kcals: List[float] = []
        clean_day_pros: List[float] = []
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

        # 3. 运动记录清洗（拦截 <=0 或 >360 分钟、负热量或 >4000 kcal）
        clean_workouts: List[WorkoutLog] = []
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
        avg_burn_per_wk = round(sum(w.kcal for w in clean_workouts) / len(clean_workouts)) if clean_workouts else 0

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
                "avgBurnPerSession": avg_burn_per_wk,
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

        if name == "update_meal":
            existing_rows = await self.repo.get_meals_by_date(user_id, date_str)
            requested_type = str(args.get("meal_type") or "").strip()
            available_types = [r.meal_type for r in existing_rows]
            if requested_type in ("早餐", "午餐", "晚餐", "加餐"):
                meal_type = requested_type
            elif not requested_type and len(existing_rows) == 1:
                meal_type = existing_rows[0].meal_type
            else:
                return {
                    "ok": False,
                    "error": f"{date_str} 没有可更正的{requested_type or '指定餐次'}；当前已记录：{'、'.join(available_types) or '无'}。请先用 get_user_context 查看 todayMeals。",
                    "availableMeals": available_types,
                }
            previous = next((r for r in existing_rows if r.meal_type == meal_type), None)
            if previous is None:
                return {
                    "ok": False,
                    "error": f"{date_str} 还没有{meal_type}记录，无法更正；如要新增请调用 log_meal。",
                    "availableMeals": available_types,
                }
            raw_items = args.get("items") or []
            resolved_items = [
                resolve_food_nutrition(str(it.get("name") or ""), float(it.get("grams") or 150))
                for it in raw_items
                if isinstance(it, dict) and str(it.get("name") or "").strip()
            ]
            if not resolved_items:
                return {"ok": False, "error": "更正餐次需要提供完整的 items 食物与克数列表"}
            previous_items = [
                {
                    "name": it.name,
                    "portion_g": it.portion_g,
                    "kcal": it.kcal,
                    "protein": round(it.protein, 1),
                }
                for it in (previous.items or [])
            ]
            dish = str(args.get("dish") or "").strip() or " + ".join(str(it["name"]) for it in resolved_items[:3])
            meal_row = await self.repo.upsert_meal_record(
                user_id=user_id,
                date_str=date_str,
                meal_type=meal_type,
                items=resolved_items,
                meal_time=previous.meal_time or datetime.now().strftime("%H:%M"),
                dish=dish,
                note=args.get("note") if args.get("note") is not None else previous.note,
                source="agent-edit",
                append_items=False,
            )
            group = meal_record_to_group(meal_row)
            new_kcal = sum(i["kcal"] for i in resolved_items)
            new_pro = round(sum(i["protein"] for i in resolved_items), 1)
            ctx = await self._build_user_context(user_id, date_str)
            action = {
                "type": "MEAL_UPDATED",
                "title": f"已更正{meal_type} · {new_kcal} kcal",
                "date": date_str,
                "mealType": meal_type,
                "dish": dish,
                "addedItems": resolved_items,
                "previousItems": previous_items,
                "addedKcal": new_kcal,
                "addedProtein": new_pro,
                "remainingKcal": ctx["todayIntake"]["remainingKcal"],
                "mealGroup": group,
            }
            actions_out.append(action)
            state_patch.setdefault("mealsByDate", {})[date_str] = [
                meal_record_to_group(r) for r in await self.repo.get_meals_by_date(user_id, date_str)
            ]
            return {"ok": True, "updated": action, "todayIntake": ctx["todayIntake"]}

        if name == "log_daily_metrics":
            # P1 输入护栏：拦截明显手误或极端异常数据，防止污染数据库
            guardrail_warnings: List[str] = []
            if args.get("weight_kg") is not None:
                raw_w = float(args["weight_kg"])
                if raw_w < 25.0 or raw_w > 250.0:
                    return {
                        "ok": False,
                        "guardrailBlocked": True,
                        "error": f"检测到体重 {raw_w}kg 超出人类合理范围(25~250kg)，已拦截以防污染历史记录，请用户核对后重新输入。",
                    }
            if args.get("steps") is not None and (int(args["steps"]) < 0 or int(args["steps"]) > 100000):
                return {"ok": False, "guardrailBlocked": True, "error": "检测到步数异常(<0或>10万步)，已拦截，请核对。"}
            if args.get("sleep_min") is not None and (int(args["sleep_min"]) < 0 or int(args["sleep_min"]) > 1080):
                return {"ok": False, "guardrailBlocked": True, "error": "检测到睡眠时长异常(<0或>18小时)，已拦截，请核对。"}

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
            raw_dur = int(args.get("duration_min") or 30)
            if raw_dur <= 0 or raw_dur > 360:
                return {"ok": False, "guardrailBlocked": True, "error": f"运动时长 {raw_dur} 分钟超出合理范围(1~360分钟)，已拦截。"}
            duration_min = raw_dur
            inferred_kind, est_kcal = _estimate_workout_kcal(title, duration_min, profile.current_weight_kg)
            kind = str(args.get("kind") or inferred_kind)
            raw_kcal = args.get("kcal")
            if raw_kcal is not None and (int(raw_kcal) < 0 or int(raw_kcal) > 4000):
                return {"ok": False, "guardrailBlocked": True, "error": f"运动消耗 {raw_kcal} kcal 超出合理范围(0~4000kcal)，已拦截。"}
            kcal = int(raw_kcal) if raw_kcal is not None else est_kcal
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
            memories = await self.repo.list_user_memories(user_id)
            injury_memories = [m for m in memories if m.category == "injury"]
            equip_memories = [m for m in memories if m.category == "equipment"]

            effective_equipment = str(args.get("equipment") or "")
            if not effective_equipment and equip_memories:
                if any("无器械" in m.content or "徒手" in m.content for m in equip_memories):
                    effective_equipment = "无器械"
                elif any("哑铃" in m.content for m in equip_memories):
                    effective_equipment = "哑铃"

            plan = build_workout_plan(
                goal=str(args.get("goal") or "减脂塑形"),
                days_per_week=int(args.get("days_per_week") or 4),
                minutes_per_day=int(args.get("minutes_per_day") or 30),
                equipment=effective_equipment,
                focus_parts=list(args.get("focus_parts") or []),
                gender=profile.gender,
                current_weight_kg=profile.current_weight_kg,
                goal_weight_kg=profile.goal_weight_kg,
            )

            # P1 伤病安全护栏（Plan-Verify）：自动过滤与用户长期伤病记忆冲突的高危动作
            blocked_keywords: List[str] = []
            applied_guardrails: List[str] = []
            for im in injury_memories:
                for body_kw, risk_words in INJURY_RISK_KEYWORDS.items():
                    if body_kw in im.content or body_kw in im.memory_key:
                        blocked_keywords.extend(risk_words)
                        applied_guardrails.append(f"已触发「{body_kw}部保护护栏」：{im.content}")

            removed_exercises: List[str] = []
            if blocked_keywords:
                for day in plan.get("days", []):
                    safe_exs = []
                    for ex in day.get("exercises", []):
                        ex_name = str(ex.get("name", "")) + " " + str(ex.get("en", ""))
                        if any(rk.lower() in ex_name.lower() for rk in blocked_keywords):
                            removed_exercises.append(str(ex.get("name", "")))
                        else:
                            safe_exs.append(ex)
                    day["exercises"] = safe_exs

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
                "safetyGuardrails": applied_guardrails,
                "filteredRiskyExercises": removed_exercises[:6],
            }
            actions_out.append(action)
            if save_now:
                state_patch["plan"] = plan_out
            return {
                "ok": True,
                "applied": save_now,
                "plan": plan_out,
                "safetyGuardrails": applied_guardrails,
                "filteredRiskyExercises": removed_exercises,
            }

        if name == "save_user_memory":
            row = await self.repo.upsert_user_memory(
                user_id,
                category=str(args.get("category") or "preference"),
                memory_key=str(args.get("memory_key") or "general_note")[:90],
                content=str(args.get("content") or "").strip(),
                confidence=0.95,
                source="agent",
            )
            return {"ok": True, "savedMemory": {"id": row.id, "category": row.category, "key": row.memory_key, "content": row.content}}

        if name == "get_progress_analytics":
            return await self._compute_progress_analytics(user_id, date_str, int(args.get("days") or 14))

        if name == "update_daily_goals":
            profile = await self.repo.get_profile(user_id)
            cur_macros = dict(profile.custom_macros or {})
            updated_parts: List[str] = []
            if args.get("kcal_limit") is not None:
                kcal = max(1000, min(5000, int(args["kcal_limit"])))
                profile.custom_kcal_limit = kcal
                updated_parts.append(f"热量上限 {kcal} kcal")
            if args.get("protein_g") is not None:
                pro = max(30, min(350, int(args["protein_g"])))
                cur_macros["protein"] = pro
                updated_parts.append(f"蛋白质 {pro}g")
            if args.get("carb_g") is not None:
                carb = max(30, min(600, int(args["carb_g"])))
                cur_macros["carb"] = carb
                updated_parts.append(f"碳水 {carb}g")
            if args.get("fat_g") is not None:
                fat = max(20, min(200, int(args["fat_g"])))
                cur_macros["fat"] = fat
                updated_parts.append(f"脂肪 {fat}g")
            if cur_macros:
                profile.custom_macros = cur_macros
            await self.db.flush()
            action = {
                "type": "METRIC_UPDATED",
                "title": "每日营养目标已更新",
                "summary": " · ".join(updated_parts) or "目标已刷新",
                "date": date_str,
                "profilePatch": {
                    "customKcalLimit": profile.custom_kcal_limit,
                    "customMacros": profile.custom_macros,
                },
            }
            actions_out.append(action)
            state_patch.setdefault("profile", {}).update(action["profilePatch"])
            return {"ok": True, "updatedGoals": action}

        return {"error": f"Unknown tool: {name}"}

    def _parse_local_foods(self, text: str) -> List[Dict[str, Any]]:
        """Extract food names and grams from natural Chinese sentences for zero-key fallback."""
        cleaned = re.sub(
            r"(?:今天|昨天|今早|今晚|刚才|刚刚|早上|上午|中午|下午|傍晚|晚上|凌晨|半夜|夜里|我|"
            r"早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|夜宵|宵夜|吃了|喝了|吃过|喝过|吃|喝|还有|以及|搭配|配了|一个劲)",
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
            # Safety net: a leading meal-time word must never become a food item
            # (e.g. "中午吃了1碗牛肉面" -> segment "中午" before the quantity).
            name = re.sub(
                r"^(?:今早|今晚|早上|上午|中午|下午|傍晚|晚上|凌晨|半夜|夜里|早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|夜宵|宵夜)+",
                "",
                name,
            ).strip()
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
                        f"已从 VelaFit 食物库精准核算并记入{meal_type}：{names}，合计 {lg['addedKcal']} kcal（蛋白 {lg['addedProtein']}g）。"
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
        force_tool: Optional[str] = None,
    ) -> tuple[str, str]:
        settings = get_settings()
        model = settings.effective_agent_model
        base_url = settings.effective_agent_base_url
        api_key = settings.effective_agent_key
        tools_payload = _build_provider_tools(strict_mode=settings.use_deepseek_strict_tools)
        is_reasoner = "reasoner" in model.lower() or "r1" in model.lower()

        messages: List[Dict[str, Any]] = [{"role": "system", "content": system_prompt}]
        messages.extend(history_messages[-20:])
        messages.append({"role": "user", "content": user_message})
        force_retry_used = False

        async with httpx.AsyncClient(timeout=35.0) as client:
            for _ in range(MAX_TOOL_ROUNDS):
                req_body: Dict[str, Any] = {
                    "model": model,
                    "messages": messages,
                    "tools": tools_payload,
                    "tool_choice": "auto",
                }
                if not is_reasoner:
                    req_body["temperature"] = 0.25

                resp = await client.post(
                    f"{base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {api_key}"},
                    json=req_body,
                )
                if not resp.is_success:
                    raise RuntimeError(f"LLM HTTP {resp.status_code}: {resp.text[:200]}")
                msg = resp.json()["choices"][0]["message"]
                tool_calls = msg.get("tool_calls") or []
                if not tool_calls:
                    if (
                        force_tool
                        and not force_retry_used
                        and not any(t.get("name") == force_tool for t in tool_calls_log)
                    ):
                        # Guard against the model writing "已更正" without actually calling the tool.
                        asst_entry: Dict[str, Any] = {"role": "assistant", "content": msg.get("content") or ""}
                        if msg.get("reasoning_content") is not None:
                            asst_entry["reasoning_content"] = msg.get("reasoning_content")
                        messages.append(asst_entry)
                        messages.append(
                            {
                                "role": "user",
                                "content": (
                                    f"【系统校验】本轮用户是在纠正已有记录，但你尚未调用 `{force_tool}`。"
                                    f"请立即调用 `{force_tool}` 完成更正（保留其余食材克数，只替换被指出的食物），"
                                    "不要只在文字里声称已更正，然后再给出简体中文确认。"
                                ),
                            }
                        )
                        force_retry_used = True
                        continue
                    return (msg.get("content") or "").strip() or "已处理完成，请查看上方卡片。", model

                # Preserve reasoning_content for DeepSeek thinking/reasoner multi-turn tool loops
                asst_msg: Dict[str, Any] = {
                    "role": "assistant",
                    "content": msg.get("content") or "",
                    "tool_calls": tool_calls,
                }
                if msg.get("reasoning_content") is not None:
                    asst_msg["reasoning_content"] = msg.get("reasoning_content")
                messages.append(asst_msg)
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

    def _build_history_messages(self, rows: List[Any]) -> List[Dict[str, str]]:
        """Expose recent turns plus structured action summaries so the model remembers prior records."""
        history: List[Dict[str, str]] = []
        for m in rows:
            content = (m.content or "").strip()
            if m.role == "assistant" and getattr(m, "actions_json", None):
                extras: List[str] = []
                for act in m.actions_json:
                    if not isinstance(act, dict):
                        continue
                    t = act.get("type")
                    if t in ("MEAL_LOGGED", "MEAL_UPDATED"):
                        items = act.get("addedItems") or []
                        items_text = "、".join(
                            f"{i.get('name')} {i.get('portion_g')}g/{i.get('kcal')}kcal" for i in items[:10]
                        )
                        verb = "已记录" if t == "MEAL_LOGGED" else "已更正"
                        extras.append(
                            f"[{verb}{act.get('mealType', '')}] 菜名：{act.get('dish') or '未命名'}；{items_text}；合计 {act.get('addedKcal', 0)} kcal"
                        )
                    elif t == "METRIC_UPDATED":
                        extras.append(f"[指标] {act.get('summary', '')}")
                    elif t == "WORKOUT_LOGGED":
                        extras.append(f"[运动] {act.get('title', '')}，{act.get('kcal', 0)} kcal")
                    elif t == "PLAN_GENERATED":
                        extras.append(f"[计划] {act.get('title', '')}")
                if extras:
                    content += "\n[历史操作摘要：" + " | ".join(extras) + "]"
            history.append({"role": m.role, "content": content})
        return history

    def _build_system_prompt(self, ctx: Dict[str, Any]) -> str:
        return (
            "你是 VelaFit（吃 + 练）App 的首席 AI 营养与训练教练 Agent。\n"
            "你深度了解用户档案、长期记忆（伤病/过敏/器械偏好）、1,780 条中文食物库与 1,324 条动作库，拥有直接读写数据库的确定性工具。"
            "你拥有最近多轮会话记忆（含历史操作摘要）与长期记忆 longTermMemories；回答前必须先利用上下文与 todayMeals，不要重复追问已知信息。\n"
            "铁律：\n"
            "1. 当用户说自己吃了什么，必须调用 `log_meal` 工具落库（严禁自己心算热量）。\n"
            "2. 当用户纠正此前识别或记录的内容（如「这是牛肉」「不是红烧肉」「米饭其实是半碗」）：先结合上下文与 get_user_context 的 todayMeals 确定要更正的 mealType 和原食材克数，再调用 `update_meal` 用更正后的完整 items 覆盖该餐；不要反问已经知道的信息，不要重复调用 `log_meal`。用户只给出食物名、没有给克数时，沿用原记录中对应食材的克数并在回复中说明。\n"
            "3. 当用户报体重、喝水、步数、睡眠、体脂、腰围或目标体重，必须调用 `log_daily_metrics` 工具落库；若工具触发护栏拦截（如手误 680kg），必须友好提醒用户核对。\n"
            "4. 当用户说自己刚跑了步/做了运动，必须调用 `log_workout` 工具落库。\n"
            "5. 当用户要定制训练计划，必须调用 `generate_workout_plan` 工具（工具会自动按长期伤病记忆过滤高危动作，你需在回复中点明已做出的安全保护）。\n"
            "6. 当用户提到伤病、过敏、忌口、居家器械条件或长期偏好时，必须调用 `save_user_memory` 记住。\n"
            "7. 当用户询问近两周/近两个月进展、减脂平台期、复盘趋势或数据有没有异常时，必须调用 `get_progress_analytics` 工具基于清洗后的数据作答，并如实提醒发现的异常/录错记录。\n"
            "8. 一句话里包含多个意图时，可以并行调用多个工具一次性完成。\n"
            "9. 用户上传图片时，视觉识别与本地食物库结果已写入本轮上下文；基于真实识别结果生成后续点评与建议，不要假装看到图片里没有的内容。\n"
            "10. 所有回复（包括异常数据拦截、安全护栏提醒、错误提示与专业分析）必须严格使用简体中文输出，严禁切换为英文。\n"
            "11. 回复温暖、专业、结构清晰（可用短段落与编号，120~300字），绝不提付费或会员。\n"
            "12. 严禁在没有实际调用工具的情况下声称“已记录/已更正/已调用工具”；所有数据修改必须来自工具返回结果。\n"
            f"当前用户实时上下文与长期记忆：{json.dumps(ctx, ensure_ascii=False)}"
        )

    async def chat(
        self,
        user_id: str,
        message: str,
        *,
        image: Optional[str] = None,
        session_id: Optional[str] = None,
        selected_date: Optional[str] = None,
        mode: str = "chat",
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        date_str = selected_date or datetime.now().strftime("%Y-%m-%d")
        clean_msg = message.strip() or ("帮我识别这张餐食图片并记入饮食" if image else "帮我看看今天的饮食和训练安排")

        session = await self.repo.get_or_create_agent_session(user_id, session_id, clean_msg)
        prior_rows = await self.repo.get_session_messages(user_id, session.id, limit=30)
        history = self._build_history_messages(prior_rows)

        await self.repo.append_agent_message(session.id, user_id, "user", clean_msg)

        # P0-1: 自动前置提取明显伤病/过敏/器械记忆
        await self._auto_extract_memories(user_id, clean_msg)

        tool_calls_log: List[Dict[str, Any]] = []
        actions_out: List[Dict[str, Any]] = []
        state_patch: Dict[str, Any] = {}

        # P0-2: 多模态发图直接走 Qwen-VL 识别 -> 本地食物库查表落库
        effective_msg = clean_msg
        if image:
            effective_msg = await self._incorporate_image(
                user_id, date_str, clean_msg, image, tool_calls_log, actions_out, state_patch
            )

        ctx = await self._build_user_context(user_id, date_str)
        system_prompt = self._build_system_prompt(ctx)
        force_tool = (
            "update_meal"
            if ctx.get("todayMeals")
            and re.search(r"(这是|那是|其实是|应该是|不是|错了|搞错|识别错|更正|改成|记错)", clean_msg)
            else None
        )

        provider = "local-coach"
        model = "orea-deterministic-agent"

        settings = get_settings()
        if settings.effective_agent_key:
            try:
                reply, model = await self._run_openai_loop(
                    user_id,
                    date_str,
                    system_prompt,
                    history,
                    effective_msg,
                    tool_calls_log,
                    actions_out,
                    state_patch,
                    force_tool=force_tool,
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
        image: Optional[str] = None,
        session_id: Optional[str] = None,
        selected_date: Optional[str] = None,
        mode: str = "chat",
    ):
        """Async generator emitting real-time SSE events (status -> tool -> delta -> done)."""
        import asyncio

        def _sse(event: str, data: Dict[str, Any]) -> str:
            return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

        t0 = time.perf_counter()
        yield _sse("status", {"stage": "context", "text": "正在读取你的档案、长期记忆与历史趋势…"})

        date_str = selected_date or datetime.now().strftime("%Y-%m-%d")
        clean_msg = message.strip() or ("帮我识别这张餐食图片并记入饮食" if image else "帮我看看今天的饮食和训练安排")
        session = await self.repo.get_or_create_agent_session(user_id, session_id, clean_msg)
        prior_rows = await self.repo.get_session_messages(user_id, session.id, limit=30)
        history = self._build_history_messages(prior_rows)
        await self.repo.append_agent_message(session.id, user_id, "user", clean_msg)

        await self._auto_extract_memories(user_id, clean_msg)

        tool_calls_log: List[Dict[str, Any]] = []
        actions_out: List[Dict[str, Any]] = []
        state_patch: Dict[str, Any] = {}
        effective_msg = clean_msg

        if image:
            yield _sse("status", {"stage": "vision", "text": "正在调用视觉模型识别餐食并查表算热量…"})
            effective_msg = await self._incorporate_image(
                user_id, date_str, clean_msg, image, tool_calls_log, actions_out, state_patch
            )

        ctx = await self._build_user_context(user_id, date_str)
        yield _sse("status", {"stage": "reasoning", "text": "正在调度 VelaFit 确定性工具与安全护栏…"})

        system_prompt = self._build_system_prompt(ctx)
        force_tool = (
            "update_meal"
            if ctx.get("todayMeals")
            and re.search(r"(这是|那是|其实是|应该是|不是|错了|搞错|识别错|更正|改成|记错)", clean_msg)
            else None
        )
        provider = "local-coach"
        model = "orea-deterministic-agent"
        reply = ""

        settings = get_settings()
        if settings.effective_agent_key:
            try:
                reply, model = await self._run_openai_loop(
                    user_id,
                    date_str,
                    system_prompt,
                    history,
                    effective_msg,
                    tool_calls_log,
                    actions_out,
                    state_patch,
                    force_tool=force_tool,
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
