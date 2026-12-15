import json
import time
from typing import Any, Dict, List, Optional

from ..core.config import PROJECT_ROOT

EXERCISES_JSON_PATH = PROJECT_ROOT / "public" / "data" / "exercises.json"
_EXERCISES_CACHE: Optional[List[Dict[str, Any]]] = None

# Curated fallback catalog with real VelaFit exercise IDs so Docker/Cloud Run works even without 17MB JSON
BUILTIN_EXERCISES: List[Dict[str, Any]] = [
    {"exerciseId": "0025", "name": "杠铃卧推", "en": "Barbell bench press", "bodyPart": "chest", "equipment": "barbell", "muscle": "胸大肌", "img": "/assets/ex-barbell.png"},
    {"exerciseId": "0308", "name": "哑铃飞鸟", "en": "Dumbbell fly", "bodyPart": "chest", "equipment": "dumbbell", "muscle": "胸大肌", "img": "/assets/ex-dumbbell.png"},
    {"exerciseId": "0314", "name": "上斜哑铃推举", "en": "Incline dumbbell press", "bodyPart": "chest", "equipment": "dumbbell", "muscle": "上胸", "img": "/assets/ex-dumbbell.png"},
    {"exerciseId": "0662", "name": "标准俯卧撑", "en": "Push-up", "bodyPart": "chest", "equipment": "body weight", "muscle": "胸大肌", "img": "/assets/ex-pushup.png"},
    {"exerciseId": "0027", "name": "杠铃划船", "en": "Barbell bent over row", "bodyPart": "back", "equipment": "barbell", "muscle": "背部", "img": "/assets/ex-barbell.png"},
    {"exerciseId": "0150", "name": "高位下拉", "en": "Cable pulldown", "bodyPart": "back", "equipment": "cable", "muscle": "背阔肌", "img": "/assets/ex-stretch.png"},
    {"exerciseId": "0292", "name": "单臂哑铃划船", "en": "Dumbbell one arm row", "bodyPart": "back", "equipment": "dumbbell", "muscle": "背阔肌", "img": "/assets/ex-dumbbell.png"},
    {"exerciseId": "0203", "name": "绳索面拉", "en": "Cable face pull", "bodyPart": "back", "equipment": "cable", "muscle": "三角肌后束", "img": "/assets/ex-rope.png"},
    {"exerciseId": "0651", "name": "超人背伸展", "en": "Superman back extension", "bodyPart": "back", "equipment": "body weight", "muscle": "竖脊肌", "img": "/assets/ex-stretch.png"},
    {"exerciseId": "0043", "name": "杠铃深蹲", "en": "Barbell full squat", "bodyPart": "upper legs", "equipment": "barbell", "muscle": "股四头肌", "img": "/assets/ex-barbell.png"},
    {"exerciseId": "0085", "name": "罗马尼亚硬拉", "en": "Barbell romanian deadlift", "bodyPart": "upper legs", "equipment": "barbell", "muscle": "腘绳肌", "img": "/assets/ex-barbell.png"},
    {"exerciseId": "0336", "name": "哑铃箭步蹲", "en": "Dumbbell lunge", "bodyPart": "upper legs", "equipment": "dumbbell", "muscle": "臀腿", "img": "/assets/ex-dumbbell.png"},
    {"exerciseId": "0585", "name": "器械腿举", "en": "Sled 45 leg press", "bodyPart": "upper legs", "equipment": "machine", "muscle": "股四头肌", "img": "/assets/ex-stretch.png"},
    {"exerciseId": "0710", "name": "徒手深蹲", "en": "Bodyweight squat", "bodyPart": "upper legs", "equipment": "body weight", "muscle": "臀腿", "img": "/assets/ex-stretch.png"},
    {"exerciseId": "0712", "name": "仰卧臀桥", "en": "Glute bridge", "bodyPart": "upper legs", "equipment": "body weight", "muscle": "臀大肌", "img": "/assets/ex-stretch.png"},
    {"exerciseId": "0405", "name": "坐姿哑铃推举", "en": "Dumbbell shoulder press", "bodyPart": "shoulders", "equipment": "dumbbell", "muscle": "三角肌", "img": "/assets/ex-dumbbell.png"},
    {"exerciseId": "0334", "name": "哑铃侧平举", "en": "Dumbbell lateral raise", "bodyPart": "shoulders", "equipment": "dumbbell", "muscle": "三角肌中束", "img": "/assets/ex-dumbbell.png"},
    {"exerciseId": "0810", "name": "YTWL 肩胛激活", "en": "Scapular YTWL raise", "bodyPart": "shoulders", "equipment": "body weight", "muscle": "斜方肌中下束", "img": "/assets/ex-stretch.png"},
    {"exerciseId": "0811", "name": "胸椎旋转开肩拉伸", "en": "Thoracic rotation stretch", "bodyPart": "neck", "equipment": "body weight", "muscle": "肩颈与胸椎", "img": "/assets/ex-stretch.png"},
    {"exerciseId": "0812", "name": "斜方肌侧颈放松", "en": "Upper trapezius neck stretch", "bodyPart": "neck", "equipment": "body weight", "muscle": "肩颈斜方肌", "img": "/assets/ex-stretch.png"},
    {"exerciseId": "0813", "name": "猫牛式脊柱放松", "en": "Cat cow spine stretch", "bodyPart": "neck", "equipment": "body weight", "muscle": "肩背脊柱", "img": "/assets/ex-stretch.png"},
    {"exerciseId": "0814", "name": "靠墙天使开肩", "en": "Wall angels", "bodyPart": "neck", "equipment": "body weight", "muscle": "肩袖与上背", "img": "/assets/ex-stretch.png"},
    {"exerciseId": "0201", "name": "绳索下压", "en": "Cable tricep pushdown", "bodyPart": "upper arms", "equipment": "cable", "muscle": "肱三头肌", "img": "/assets/ex-rope.png"},
    {"exerciseId": "0294", "name": "哑铃二头弯举", "en": "Dumbbell bicep curl", "bodyPart": "upper arms", "equipment": "dumbbell", "muscle": "肱二头肌", "img": "/assets/ex-dumbbell.png"},
    {"exerciseId": "0464", "name": "平板支撑", "en": "Forearm plank", "bodyPart": "waist", "equipment": "body weight", "muscle": "核心腹横肌", "img": "/assets/ex-pushup.png"},
    {"exerciseId": "0274", "name": "卷腹", "en": "Crunch", "bodyPart": "waist", "equipment": "body weight", "muscle": "腹直肌", "img": "/assets/ex-pushup.png"},
    {"exerciseId": "0630", "name": "死虫式核心控制", "en": "Dead bug", "bodyPart": "waist", "equipment": "body weight", "muscle": "深层核心", "img": "/assets/ex-stretch.png"},
    {"exerciseId": "0687", "name": "俄罗斯转体", "en": "Russian twist", "bodyPart": "waist", "equipment": "body weight", "muscle": "腹斜肌", "img": "/assets/ex-rope.png"},
    {"exerciseId": "0631", "name": "开合跳燃脂", "en": "Jumping jacks", "bodyPart": "cardio", "equipment": "body weight", "muscle": "全身心肺", "img": "/assets/ex-rope.png"},
    {"exerciseId": "0632", "name": "高抬腿间歇", "en": "High knees", "bodyPart": "cardio", "equipment": "body weight", "muscle": "全身燃脂", "img": "/assets/ex-rope.png"},
    {"exerciseId": "0633", "name": "登山跑", "en": "Mountain climber", "bodyPart": "cardio", "equipment": "body weight", "muscle": "核心与心肺", "img": "/assets/ex-rope.png"},
    {"exerciseId": "0634", "name": "波比跳简化版", "en": "Modified burpee", "bodyPart": "cardio", "equipment": "body weight", "muscle": "全身代谢", "img": "/assets/ex-pushup.png"},
]

BODY_PART_MAP = {
    "胸": "chest",
    "背": "back",
    "腿": "upper legs",
    "臀": "upper legs",
    "臀腿": "upper legs",
    "肩": "shoulders",
    "肩颈": "neck",
    "颈": "neck",
    "臂": "upper arms",
    "二头": "upper arms",
    "三头": "upper arms",
    "腹": "waist",
    "核心": "waist",
    "腰": "waist",
    "有氧": "cardio",
    "燃脂": "cardio",
}

EQUIP_MAP = {
    "哑铃": "dumbbell",
    "杠铃": "barbell",
    "自重": "body weight",
    "徒手": "body weight",
    "无器械": "body weight",
    "居家": "body weight",
    "绳索": "cable",
    "器械": "machine",
}


def load_exercises() -> List[Dict[str, Any]]:
    global _EXERCISES_CACHE
    if _EXERCISES_CACHE is not None:
        return _EXERCISES_CACHE
    if EXERCISES_JSON_PATH.exists():
        try:
            raw = json.loads(EXERCISES_JSON_PATH.read_text(encoding="utf-8"))
            if isinstance(raw, list) and len(raw) > 20:
                normalized = []
                for item in raw:
                    normalized.append(
                        {
                            "exerciseId": str(item.get("id") or item.get("exerciseId") or ""),
                            "name": str(item.get("nameZh") or item.get("name") or ""),
                            "en": str(item.get("nameEn") or item.get("en") or ""),
                            "bodyPart": str(item.get("bodyPart") or "").lower(),
                            "equipment": str(item.get("equipment") or "").lower(),
                            "muscle": str(item.get("targetZh") or item.get("muscle") or item.get("target") or "全身"),
                            "img": "/assets/ex-dumbbell.png",
                        }
                    )
                _EXERCISES_CACHE = BUILTIN_EXERCISES + normalized
                return _EXERCISES_CACHE
        except Exception:
            pass
    _EXERCISES_CACHE = BUILTIN_EXERCISES
    return _EXERCISES_CACHE


def search_exercises(
    body_part: str = "", equipment: str = "", keyword: str = "", limit: int = 6
) -> List[Dict[str, Any]]:
    catalog = load_exercises()
    bp = BODY_PART_MAP.get(body_part.strip(), body_part.strip().lower())
    eq = EQUIP_MAP.get(equipment.strip(), equipment.strip().lower())
    kw = keyword.strip().lower()

    results = []
    seen_ids = set()
    for ex in catalog:
        eid = ex.get("exerciseId")
        if eid in seen_ids:
            continue
        if bp and bp not in ex.get("bodyPart", "").lower():
            continue
        if eq and eq not in ex.get("equipment", "").lower():
            continue
        if kw and kw not in ex.get("name", "").lower() and kw not in ex.get("en", "").lower() and kw not in ex.get("muscle", "").lower():
            continue
        seen_ids.add(eid)
        results.append(ex)
        if len(results) >= limit:
            break
    return results


def build_workout_plan(
    *,
    goal: str = "减脂塑形",
    days_per_week: int = 4,
    minutes_per_day: int = 35,
    equipment: str = "",
    focus_parts: Optional[List[str]] = None,
    gender: str = "female",
    current_weight_kg: float = 68.4,
    goal_weight_kg: float = 65.0,
) -> Dict[str, Any]:
    freq = max(2, min(7, int(days_per_week or 4)))
    mins = max(10, min(90, int(minutes_per_day or 35)))
    eq_norm = EQUIP_MAP.get(equipment.strip(), equipment.strip().lower()) if equipment else ""
    goal_text = f"{goal} {' '.join(focus_parts or [])}".lower()

    is_neck_stretch = any(k in goal_text for k in ("肩颈", "久坐", "僵硬", "放松", "拉伸", "体态"))
    is_fat_burn = any(k in goal_text for k in ("减脂", "燃脂", "瘦", "有氧", "hiit"))
    is_lean_muscle = any(k in goal_text for k in ("薄肌", "线条", "塑形", "马甲线"))

    is_female = gender != "male"
    upper_w = 8 if is_female else 20
    lower_w = 16 if is_female else 40
    arm_w = 5 if is_female else 10

    def pick(bp: str, count: int, default_w: int, force_eq: str = eq_norm) -> List[Dict[str, Any]]:
        found = search_exercises(body_part=bp, equipment=force_eq, limit=count + 2)
        if len(found) < count and force_eq:
            for extra in search_exercises(body_part=bp, equipment="", limit=count + 2):
                if not any(x["exerciseId"] == extra["exerciseId"] for x in found):
                    found.append(extra)
        out = []
        for idx, ex in enumerate(found[:count]):
            is_bw = "body weight" in ex.get("equipment", "")
            sets = 2 if mins <= 15 else (3 if mins <= 30 else (4 if idx == 0 else 3))
            reps = 15 if is_bw else (12 if is_lean_muscle or is_fat_burn else 10)
            out.append(
                {
                    "exerciseId": ex["exerciseId"],
                    "name": ex["name"],
                    "en": ex.get("en", ""),
                    "img": ex.get("img", "/assets/ex-dumbbell.png"),
                    "sets": sets,
                    "reps": reps,
                    "weightKg": 0 if is_bw else default_w,
                    "muscle": ex.get("muscle", "全身"),
                }
            )
        return out

    ex_per_day = 3 if mins <= 15 else (4 if mins <= 45 else 5)

    if is_neck_stretch:
        templates = [
            {"title": "肩颈松解与胸椎激活", "exercises": pick("neck", ex_per_day, 0, "body weight"), "level": "舒缓恢复"},
            {"title": "上背唤醒与开肩矫正", "exercises": pick("back", 2, 0, "body weight") + pick("shoulders", max(1, ex_per_day - 2), 0, "body weight"), "level": "体态改善"},
            {"title": "久坐核心与脊柱减压", "exercises": pick("neck", 2, 0, "body weight") + pick("waist", max(1, ex_per_day - 2), 0, "body weight"), "level": "舒缓恢复"},
        ]
        plan_name = f"肩颈舒缓与体态恢复·每日{mins}分钟"
        rest_sec = 30
    elif is_fat_burn:
        templates = [
            {"title": "全身燃脂代谢循环", "exercises": pick("cardio", 2, 0, "body weight") + pick("upper legs", max(2, ex_per_day - 2), lower_w), "level": "燃脂中级"},
            {"title": "核心收紧与有氧间歇", "exercises": pick("waist", 2, 0, "body weight") + pick("cardio", max(2, ex_per_day - 2), 0, "body weight"), "level": "燃脂中级"},
            {"title": "上肢塑形+心肺冲刺", "exercises": pick("chest", 2, upper_w) + pick("back", 1, upper_w) + pick("cardio", 1, 0, "body weight"), "level": "燃脂中级"},
            {"title": "臀腿紧致与低冲击有氧", "exercises": pick("upper legs", 2, lower_w) + pick("waist", 1, 0, "body weight") + pick("cardio", 1, 0, "body weight"), "level": "燃脂中级"},
        ]
        plan_name = f"{freq}日高效减脂计划·每天{mins}分钟"
        rest_sec = 45
    elif is_lean_muscle:
        templates = [
            {"title": "薄肌上肢·胸背雕刻", "exercises": pick("chest", 2, upper_w) + pick("back", max(2, ex_per_day - 2), upper_w), "level": "塑形进阶"},
            {"title": "薄肌下肢·臀腿线条", "exercises": pick("upper legs", ex_per_day, lower_w), "level": "塑形进阶"},
            {"title": "薄肌肩臂与立体核心", "exercises": pick("shoulders", 2, arm_w) + pick("upper arms", 1, arm_w) + pick("waist", max(1, ex_per_day - 3), 0, "body weight"), "level": "塑形进阶"},
            {"title": "全身功能性与代谢雕刻", "exercises": pick("back", 2, upper_w) + pick("waist", 1, 0, "body weight") + pick("cardio", 1, 0, "body weight"), "level": "塑形进阶"},
        ]
        plan_name = f"一周薄肌训练计划·每天{mins}分钟"
        rest_sec = 60
    else:
        templates = [
            {"title": "上肢推力·胸肩三头", "exercises": pick("chest", 2, upper_w) + pick("shoulders", 1, arm_w) + pick("upper arms", max(1, ex_per_day - 3), arm_w), "level": "中级"},
            {"title": "下肢力量·臀腿核心", "exercises": pick("upper legs", ex_per_day, lower_w), "level": "中级"},
            {"title": "上肢拉力·背阔二头", "exercises": pick("back", min(3, ex_per_day), upper_w) + pick("upper arms", max(1, ex_per_day - 3), arm_w), "level": "中级"},
            {"title": "肩臂线条与核心强化", "exercises": pick("shoulders", 2, arm_w) + pick("waist", max(2, ex_per_day - 2), 0, "body weight"), "level": "中级"},
        ]
        plan_name = f"VelaFit 智能{freq}分化计划·每日{mins}分钟"
        rest_sec = 75 if goal_weight_kg < current_weight_kg else 90

    active_by_freq = {
        2: {1, 4},
        3: {0, 2, 4},
        4: {0, 2, 4, 5},
        5: {0, 1, 3, 4, 5},
        6: {0, 1, 2, 4, 5, 6},
        7: {0, 1, 2, 3, 4, 5, 6},
    }
    active_days = active_by_freq.get(freq, {0, 2, 4, 5})
    weekdays = ["一", "二", "三", "四", "五", "六", "日"]

    days = []
    cursor = 0
    for day_idx, wd in enumerate(weekdays):
        if day_idx not in active_days:
            days.append(
                {
                    "dayIndex": day_idx,
                    "weekday": wd,
                    "enabled": False,
                    "title": "休息恢复日",
                    "level": "恢复",
                    "estimatedMin": 0,
                    "exercises": [],
                }
            )
        else:
            tpl = templates[cursor % len(templates)]
            cursor += 1
            days.append(
                {
                    "dayIndex": day_idx,
                    "weekday": wd,
                    "enabled": True,
                    "title": tpl["title"],
                    "level": tpl["level"],
                    "estimatedMin": mins,
                    "exercises": tpl["exercises"],
                }
            )

    return {
        "id": f"plan-ai-{int(time.time())}",
        "name": plan_name,
        "mode": "fixed",
        "defaultRestSec": rest_sec,
        "note": f"由 VelaFit Coach Agent 根据当前 {current_weight_kg}kg → 目标 {goal_weight_kg}kg 定制，每周 {freq} 练、每次约 {mins} 分钟，组间休息 {rest_sec} 秒。",
        "weekNumber": 1,
        "totalWeeks": 4 if is_fat_burn or is_neck_stretch else 8,
        "completedSessions": 0,
        "totalSessions": freq * (4 if is_fat_burn or is_neck_stretch else 8),
        "days": days,
    }
