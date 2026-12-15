from __future__ import annotations

import re
from typing import Any

from ..services.nutrition_service import CN_NUM_MAP, UNIT_GRAMS_MAP
from .context import AgentContextBuilder, infer_meal_type
from .contracts import TurnState
from .tool_executor import ToolExecutor


def parse_local_foods(text: str) -> list[dict[str, Any]]:
    """Extract food names and grams from natural Chinese for the zero-key fallback."""
    cleaned = re.sub(
        r"(?:今天|昨天|今早|今晚|刚才|刚刚|早上|上午|中午|下午|傍晚|晚上|凌晨|半夜|夜里|我|"
        r"早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|夜宵|宵夜|吃了|喝了|吃过|喝过|吃|喝|还有|以及|搭配|配了|一个劲)",
        " ",
        text,
    )
    cleaned = re.sub(r"体重\s*\d+(?:\.\d+)?\s*(?:kg|公斤|斤)?", " ", cleaned, flags=re.I)
    cleaned = re.sub(r"\d+(?:\.\d+)?\s*(?:ml|毫升|升|步|公里|km|小时|分钟)", " ", cleaned, flags=re.I)
    parts = [p.strip("，。！？、；;+＋ ") for p in re.split(r"[，,、；;+＋和与跟\s]+", cleaned) if p.strip()]

    items: list[dict[str, Any]] = []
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


class LocalIntentEngine:
    """Deterministic offline path. Shares the exact ToolExecutor and TurnState with cloud mode."""

    def __init__(self, executor: ToolExecutor, context: AgentContextBuilder) -> None:
        self.executor = executor
        self.context = context

    async def reply(self, state: TurnState, message: str, mode: str = "chat") -> str:
        text = message.strip()
        replies: list[str] = []

        async def invoke(tool_name: str, tool_args: dict[str, Any]) -> dict[str, Any]:
            return await self.executor.execute(state, tool_name, tool_args)

        metric_args: dict[str, Any] = {"date": state.date_str}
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
            if res.get("ok"):
                replies.append(f"已帮你记录今日数据：{res['updated']['summary']}。")
            else:
                replies.append(f"这组数据没有写入：{res.get('error', '参数校验未通过')}。请核对后重试。")

        m_wk = re.search(r"(?:刚|今天|刚才)?(?:跑了?|慢跑|骑行|骑车|游泳|跳绳|快走|散步|瑜伽|撸铁|力量训练|打羽毛球|打篮球)", text)
        if m_wk and not any(k in text for k in ("计划", "定制", "帮我")):
            title = m_wk.group(0).lstrip("刚今天刚才")
            if title.startswith("跑"):
                title = "户外跑步"
            m_min = re.search(r"(\d+)\s*(?:分钟|min)", text, flags=re.I)
            m_km = re.search(r"(\d+(?:\.\d+)?)\s*(?:公里|km)", text, flags=re.I)
            duration = int(m_min.group(1)) if m_min else (int(float(m_km.group(1)) * 6) if m_km else 30)
            wk_args: dict[str, Any] = {"date": state.date_str, "title": title, "duration_min": duration}
            if m_km:
                wk_args["distance_km"] = float(m_km.group(1))
            res = await invoke("log_workout", wk_args)
            if res.get("ok"):
                replies.append(f"已记入运动日志「{title}」{duration} 分钟，按你的体重估算消耗约 {res['logged']['kcal']} kcal。")
            else:
                replies.append(f"这次运动没有写入：{res.get('error', '参数校验未通过')}。")

        is_meal_intent = any(k in text for k in ("吃了", "喝了", "早餐", "早饭", "午餐", "午饭", "晚餐", "晚饭", "加餐", "夜宵", "宵夜")) and not (
            len(metric_args) > 1 and "喝" in text and "水" in text and "吃" not in text
        )
        if is_meal_intent:
            parsed_foods = parse_local_foods(text)
            if parsed_foods:
                meal_type = infer_meal_type(text)
                res = await invoke(
                    "log_meal",
                    {"date": state.date_str, "meal_type": meal_type, "items": parsed_foods, "note": text[:120]},
                )
                if res.get("ok"):
                    logged = res["logged"]
                    names = " + ".join(f"{i['name']}{i['portion_g']}g" for i in logged["addedItems"])
                    replies.append(
                        f"已从 VelaFit 食物库精准核算并记入{meal_type}：{names}，合计 {logged['addedKcal']} kcal（蛋白 {logged['addedProtein']}g）。"
                        f"今日剩余预算 {logged['remainingKcal']} kcal。"
                    )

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
                "你可以直接点击下方卡片的「一键应用到课表」立即生效，或告诉我需要微调的部位与器械。"
            )

        if replies:
            return "\n".join(replies)

        ctx = await self.context.build(state.user_id, state.date_str)
        ti = ctx["todayIntake"]
        return (
            f"我随时在线！你今日已摄入 {ti['kcal']} kcal（还剩 {ti['remainingKcal']} kcal 预算，蛋白差额 {ti['proteinGapG']}g）。"
            f"你可以直接对我说：\n"
            f"• 「帮我定制7日减脂计划，每天30分钟」\n"
            f"• 「中午吃了一碗牛肉面和一个水煮蛋」\n"
            f"• 「今天体重67.8kg，喝了500ml水，昨晚睡了7小时」"
        )
