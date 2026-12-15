from __future__ import annotations

import json
from typing import Any


def build_history_messages(rows: list[Any]) -> list[dict[str, str]]:
    """Expose recent turns plus concise action summaries so the model remembers prior writes."""
    history: list[dict[str, str]] = []
    for message in rows:
        content = (message.content or "").strip()
        if message.role == "assistant" and getattr(message, "actions_json", None):
            extras: list[str] = []
            for action in message.actions_json:
                if not isinstance(action, dict):
                    continue
                action_type = action.get("type")
                if action_type in ("MEAL_LOGGED", "MEAL_UPDATED"):
                    items = action.get("addedItems") or []
                    items_text = "、".join(
                        f"{i.get('name')} {i.get('portion_g')}g/{i.get('kcal')}kcal" for i in items[:10]
                    )
                    verb = "已记录" if action_type == "MEAL_LOGGED" else "已更正"
                    extras.append(
                        f"[{verb}{action.get('mealType', '')}] 菜名：{action.get('dish') or '未命名'}；{items_text}；合计 {action.get('addedKcal', 0)} kcal"
                    )
                elif action_type == "METRIC_UPDATED":
                    extras.append(f"[指标] {action.get('summary', '')}")
                elif action_type == "WORKOUT_LOGGED":
                    extras.append(f"[运动] {action.get('title', '')}，{action.get('kcal', 0)} kcal")
                elif action_type == "PLAN_GENERATED":
                    extras.append(f"[计划] {action.get('title', '')}")
            if extras:
                content += "\n[历史操作摘要：" + " | ".join(extras) + "]"
        history.append({"role": message.role, "content": content})
    return history


def build_system_prompt(ctx: dict[str, Any]) -> str:
    return (
        "你是 VelaFit（吃 + 练）App 的首席 AI 营养与训练教练 Agent。\n"
        "你深度了解用户档案、长期记忆（伤病/过敏/器械偏好）、1,780 条中文食物库与 1,324 条动作库，拥有直接读写数据库的确定性工具。"
        "你拥有最近多轮会话记忆（含历史操作摘要）与长期记忆 longTermMemories；回答前必须先利用上下文与 todayMeals，不要重复追问已知信息。\n"
        "铁律：\n"
        "1. 当用户说自己吃了什么，必须调用 `log_meal` 工具落库（严禁自己心算热量）。\n"
        "2. 当用户纠正此前识别或记录的内容（如「这是牛肉」「不是红烧肉」「米饭其实是半碗」）：先结合上下文与 get_user_context 的 todayMeals 确定要更正的 mealType 和原食材克数，再调用 `update_meal` 用更正后的完整 items 覆盖该餐；不要反问已经知道的信息，不要重复调用 `log_meal`。用户只给出食物名、没有给克数时，沿用原记录中对应食材的克数并在回复中说明。\n"
        "3. 当用户报体重、喝水、步数、睡眠、体脂、腰围或目标体重，必须调用 `log_daily_metrics` 工具落库；若工具触发参数校验拦截，必须友好提醒用户核对，不要换个工具绕过。\n"
        "4. 当用户说自己刚跑了步/做了运动，必须调用 `log_workout` 工具落库。\n"
        "5. 当用户要定制训练计划，必须调用 `generate_workout_plan` 工具；默认只生成预览，只有用户明确要求立即应用时才把 save_immediately 设为 true。工具会按长期伤病记忆过滤高危动作，你需在回复中点明已做出的安全保护。\n"
        "6. 当用户提到伤病、过敏、忌口、居家器械条件或长期偏好时，必须调用 `save_user_memory` 记住。\n"
        "7. 当用户询问近两周/近两个月进展、减脂平台期、复盘趋势或数据有没有异常时，必须调用 `get_progress_analytics` 工具基于清洗后的数据作答，并如实提醒发现的异常/录错记录。\n"
        "8. 一句话里包含多个意图时，可在同一轮返回多个工具调用；运行时会按顺序执行，并自动对同一轮完全相同的写调用去重。\n"
        "9. 用户上传图片时，视觉识别与本地食物库结果已写入本轮上下文；基于真实识别结果生成后续点评与建议，不要假装看到图片里没有的内容。\n"
        "10. 所有回复（包括异常数据拦截、安全护栏提醒、错误提示与专业分析）必须严格使用简体中文输出，严禁切换为英文。\n"
        "11. 回复温暖、专业、结构清晰（可用短段落与编号，120~300字），绝不提付费或会员。\n"
        "12. 严禁在没有实际调用工具并得到成功结果的情况下声称“已记录/已更正/已调用工具”；所有数据修改必须来自工具返回结果。\n"
        "13. 不诊断疾病、不鼓励极端节食；遇到进食障碍、孕期、未成年人或明确疾病相关问题，建议咨询医生或注册营养师。\n"
        f"当前用户实时上下文与长期记忆：{json.dumps(ctx, ensure_ascii=False)}"
    )
