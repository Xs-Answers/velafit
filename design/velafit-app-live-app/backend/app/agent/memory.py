from __future__ import annotations

import re
from typing import Any

from ..repositories.velafit_repo import VelaFitRepository


# (category, stable key, pattern, stored content)
MEMORY_RULES: tuple[tuple[str, str, str, str], ...] = (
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
)

_CLAUSE_SPLIT = re.compile(r"[。！？!?；;\n]+")
_HYPOTHETICAL = ("如果", "假如", "假设", "比如", "例如", "是否", "能不能", "可不可以", "吗", "？", "?")


def _clauses(text: str) -> list[str]:
    return [part.strip() for part in _CLAUSE_SPLIT.split(text or "") if part.strip()]


def _claim_is_negated(clause: str, matched: str, category: str) -> bool:
    """保守解析：只把明确、非假设、非否定的叙述变成长期记忆。"""
    if any(token in clause for token in _HYPOTHETICAL):
        return True
    if category == "injury":
        return any(token in matched for token in ("不疼", "不痛", "没疼", "没有疼", "不伤", "好了", "康复"))
    if category == "allergy":
        return any(token in clause for token in ("没有过敏", "不过敏", "没过敏", "不是过敏"))
    return False


def extract_memory_candidates(text: str) -> list[dict[str, str]]:
    """Extract high-confidence memory candidates without touching the database."""
    candidates: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for clause in _clauses(text):
        for category, key, pattern, content in MEMORY_RULES:
            if (category, key) in seen:
                continue
            match = re.search(pattern, clause)
            if not match or _claim_is_negated(clause, match.group(0), category):
                continue
            seen.add((category, key))
            candidates.append({"category": category, "key": key, "content": content})
    return candidates


class MemoryService:
    """Heuristic safety net for explicit facts. Model-driven memory uses save_user_memory."""

    def __init__(self, repo: VelaFitRepository) -> None:
        self.repo = repo

    async def auto_extract(self, user_id: str, text: str) -> list[dict[str, str]]:
        candidates = extract_memory_candidates(text)
        if not candidates:
            return []
        existing = await self.repo.list_user_memories(user_id)
        existing_keys = {(m.category, m.memory_key) for m in existing}
        saved: list[dict[str, str]] = []
        for candidate in candidates:
            key = (candidate["category"], candidate["key"])
            if key in existing_keys:
                # 已由用户确认/工具写入的记忆，不被规则层悄悄覆盖。
                continue
            await self.repo.upsert_user_memory(
                user_id,
                category=candidate["category"],
                memory_key=candidate["key"],
                content=candidate["content"],
                confidence=0.9,
                source="auto",
            )
            saved.append(candidate)
        return saved

    async def save_explicit(
        self, user_id: str, *, category: str, memory_key: str, content: str
    ) -> Any:
        return await self.repo.upsert_user_memory(
            user_id,
            category=category,
            memory_key=memory_key,
            content=content,
            confidence=0.95,
            source="agent",
        )
