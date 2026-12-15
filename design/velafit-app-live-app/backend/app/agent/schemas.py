from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Any, Literal, Optional

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator


def _valid_iso_date(value: str) -> str:
    try:
        datetime.strptime(value, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError("date 必须是合法的 YYYY-MM-DD") from exc
    return value


IsoDate = Annotated[
    str,
    Field(pattern=r"^\d{4}-\d{2}-\d{2}$"),
    AfterValidator(_valid_iso_date),
]
MealType = Literal["早餐", "午餐", "晚餐", "加餐"]


class ToolArgs(BaseModel):
    """所有工具参数都在这一层校验；校验失败绝不进入业务 handler。"""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class GetUserContextArgs(ToolArgs):
    date: Optional[IsoDate] = Field(default=None, description="日期 YYYY-MM-DD；默认为本轮所选日期")


class SearchFoodArgs(ToolArgs):
    query: str = Field(min_length=1, max_length=80, description="食物名，如 鸡胸肉、牛肉面、水煮蛋")
    grams: float = Field(default=100, gt=0, le=5000, description="克数，默认 100")


class MealItemArgs(ToolArgs):
    name: str = Field(min_length=1, max_length=80, description="食物名称")
    grams: float = Field(gt=0, le=5000, description="可食部克数")


class LogMealArgs(ToolArgs):
    date: Optional[IsoDate] = Field(default=None, description="日期 YYYY-MM-DD")
    meal_type: MealType = Field(description="餐次")
    items: list[MealItemArgs] = Field(min_length=1, max_length=20, description="吃下的全部食物及克数")
    note: Optional[str] = Field(default=None, max_length=500, description="可选备注")


class UpdateMealArgs(ToolArgs):
    date: Optional[IsoDate] = Field(default=None, description="日期 YYYY-MM-DD")
    meal_type: MealType = Field(description="要更正的餐次")
    items: list[MealItemArgs] = Field(min_length=1, max_length=20, description="更正后的完整明细，会覆盖该餐原明细")
    dish: Optional[str] = Field(default=None, max_length=120, description="更正后的整餐菜名")
    note: Optional[str] = Field(default=None, max_length=500, description="可选备注")


class LogDailyMetricsArgs(ToolArgs):
    date: Optional[IsoDate] = Field(default=None, description="日期 YYYY-MM-DD")
    weight_kg: Optional[float] = Field(default=None, ge=25, le=250, description="当前体重 kg")
    goal_weight_kg: Optional[float] = Field(default=None, ge=30, le=200, description="目标体重 kg")
    water_delta_ml: Optional[int] = Field(default=None, ge=1, le=10000, description="本次新增饮水量 ml")
    steps: Optional[int] = Field(default=None, ge=0, le=100000, description="今日总步数")
    sleep_min: Optional[int] = Field(default=None, ge=0, le=1080, description="昨晚睡眠总分钟数")
    body_fat_pct: Optional[float] = Field(default=None, ge=3, le=65, description="体脂率 %")
    waist_cm: Optional[float] = Field(default=None, ge=40, le=180, description="腰围 cm")

    @model_validator(mode="after")
    def at_least_one_metric(self):
        metrics = (
            self.weight_kg,
            self.goal_weight_kg,
            self.water_delta_ml,
            self.steps,
            self.sleep_min,
            self.body_fat_pct,
            self.waist_cm,
        )
        if all(v is None for v in metrics):
            raise ValueError("至少提供一个身体/日常指标")
        return self


class LogWorkoutArgs(ToolArgs):
    date: Optional[IsoDate] = Field(default=None, description="日期 YYYY-MM-DD")
    title: str = Field(min_length=1, max_length=80, description="运动名称，如 户外跑步、力量训练")
    kind: Optional[Literal["strength", "walk", "cardio"]] = Field(default=None, description="运动类型；不填由标题推断")
    duration_min: int = Field(ge=1, le=360, description="运动时长（分钟）")
    distance_km: Optional[float] = Field(default=None, ge=0, le=500, description="距离（公里）")
    kcal: Optional[int] = Field(default=None, ge=0, le=4000, description="用户明确提供的消耗；不填则由 MET 自动估算")


class SearchExercisesArgs(ToolArgs):
    body_part: Optional[str] = Field(default=None, max_length=40, description="目标肌群/部位")
    equipment: Optional[str] = Field(default=None, max_length=40, description="器械条件")
    keyword: Optional[str] = Field(default=None, max_length=60, description="动作关键词")
    limit: int = Field(default=6, ge=1, le=20, description="返回数量")


class GenerateWorkoutPlanArgs(ToolArgs):
    goal: str = Field(min_length=1, max_length=200, description="目标，如 7日减脂、久坐肩颈放松、薄肌训练")
    days_per_week: int = Field(default=4, ge=2, le=7, description="每周训练天数 2~7")
    minutes_per_day: int = Field(default=35, ge=10, le=90, description="每次训练时长（分钟）")
    equipment: Optional[str] = Field(default=None, max_length=40, description="器械：无器械/哑铃/健身房")
    focus_parts: list[str] = Field(default_factory=list, max_length=8, description="重点部位")
    save_immediately: bool = Field(default=False, description="是否直接写入并激活课表；默认 false 只生成预览")


class SaveUserMemoryArgs(ToolArgs):
    category: Literal["injury", "allergy", "equipment", "preference", "goal"] = Field(description="记忆类别")
    memory_key: str = Field(min_length=1, max_length=90, pattern=r"^[A-Za-z0-9_.-]+$", description="简短归一化键，如 knee_injury")
    content: str = Field(min_length=1, max_length=500, description="具体、可执行的记忆内容")


class ProgressAnalyticsArgs(ToolArgs):
    date: Optional[IsoDate] = Field(default=None, description="分析窗口结束日期 YYYY-MM-DD")
    days: int = Field(default=14, ge=7, le=60, description="分析天数，7~60，默认 14")


class UpdateDailyGoalsArgs(ToolArgs):
    kcal_limit: Optional[int] = Field(default=None, ge=1000, le=5000, description="每日热量上限 kcal")
    protein_g: Optional[int] = Field(default=None, ge=30, le=350, description="每日蛋白质目标 g")
    carb_g: Optional[int] = Field(default=None, ge=30, le=600, description="每日碳水目标 g")
    fat_g: Optional[int] = Field(default=None, ge=20, le=200, description="每日脂肪目标 g")

    @model_validator(mode="after")
    def at_least_one_goal(self):
        if all(v is None for v in (self.kcal_limit, self.protein_g, self.carb_g, self.fat_g)):
            raise ValueError("至少提供一个每日目标")
        return self


@dataclass(frozen=True)
class ToolDefinition:
    name: str
    description: str
    input_model: type[ToolArgs]
    mutating: bool = False


TOOL_DEFINITIONS: tuple[ToolDefinition, ...] = (
    ToolDefinition(
        "get_user_context",
        "读取当前用户的身体档案、每日营养预算、今日已摄入饮食汇总、身体指标、当前训练计划、长期记忆与近期训练记录。",
        GetUserContextArgs,
    ),
    ToolDefinition(
        "search_food_nutrition",
        "从 VelaFit 1,780 条食物成分库精确查询指定克数食物的 kcal/碳水/蛋白/脂肪。严禁心算热量。",
        SearchFoodArgs,
    ),
    ToolDefinition(
        "log_meal",
        "把用户吃下的食物及克数查本地库算精准热量并持久化；同一餐多次调用会追加食材。",
        LogMealArgs,
        True,
    ),
    ToolDefinition(
        "update_meal",
        "更正某日某餐的已记录明细。先用 get_user_context 查看 todayMeals，再用更正后的完整 items 覆盖该餐；热量仍由本地食物库确定性计算。",
        UpdateMealArgs,
        True,
    ),
    ToolDefinition(
        "log_daily_metrics",
        "记录体重、目标体重、饮水增量、步数、睡眠分钟、体脂率、腰围；range 校验会拦截明显手误。",
        LogDailyMetricsArgs,
        True,
    ),
    ToolDefinition(
        "log_workout",
        "记录刚完成的运动或训练；未提供 kcal 时按 MET × 体重 × 时长估算消耗。",
        LogWorkoutArgs,
        True,
    ),
    ToolDefinition(
        "search_exercises",
        "从 VelaFit 动作库检索合法的动作 ID、中文名、器械与目标肌群。",
        SearchExercisesArgs,
    ),
    ToolDefinition(
        "generate_workout_plan",
        "结合用户档案、长期伤病记忆与动作库生成一周训练计划；默认仅预览，save_immediately=true 才会写入并激活。",
        GenerateWorkoutPlanArgs,
        True,
    ),
    ToolDefinition(
        "save_user_memory",
        "保存用户的伤病禁忌、过敏/忌口、器械条件、长期偏好或长期目标，供后续对话自动参考。",
        SaveUserMemoryArgs,
        True,
    ),
    ToolDefinition(
        "get_progress_analytics",
        "分析近 7~60 天的体重斜率、蛋白质达标率、热量、训练频率与异常数据；会清洗明显脏数据并报告。",
        ProgressAnalyticsArgs,
    ),
    ToolDefinition(
        "update_daily_goals",
        "调整并持久化每日热量上限与三大营养素目标；范围由参数 schema 校验，越界会报错而非静默修改。",
        UpdateDailyGoalsArgs,
        True,
    ),
)
TOOL_DEFINITIONS_BY_NAME = {d.name: d for d in TOOL_DEFINITIONS}


def _inline_refs(schema: dict[str, Any]) -> dict[str, Any]:
    """Inline Pydantic $defs so every provider gets a self-contained tool schema."""
    defs = schema.pop("$defs", None) or {}
    import copy as _copy

    def resolve(node: Any) -> Any:
        if isinstance(node, dict):
            ref = node.get("$ref")
            if isinstance(ref, str) and ref.startswith("#/$defs/"):
                name = ref.split("/")[-1]
                if name in defs:
                    return resolve(_copy.deepcopy(defs[name]))
            return {k: resolve(v) for k, v in node.items()}
        if isinstance(node, list):
            return [resolve(v) for v in node]
        return node

    return resolve(schema)


def _tidy_schema(node: Any) -> None:
    if isinstance(node, dict):
        node.pop("title", None)
        for value in node.values():
            _tidy_schema(value)
    elif isinstance(node, list):
        for value in node:
            _tidy_schema(value)


def _apply_strict(node: Any) -> None:
    if isinstance(node, dict):
        if node.get("type") == "object":
            node["additionalProperties"] = False
            node["required"] = list((node.get("properties") or {}).keys())
            for prop in (node.get("properties") or {}).values():
                prop.pop("default", None)
                _apply_strict(prop)
        elif node.get("type") == "array":
            _apply_strict(node.get("items"))
        for key in ("anyOf", "oneOf", "allOf"):
            for option in node.get(key) or []:
                _apply_strict(option)
    elif isinstance(node, list):
        for value in node:
            _apply_strict(value)


def build_openai_tools(strict_mode: bool = False) -> list[dict[str, Any]]:
    """Single source of truth: Pydantic models generate provider tool schemas."""
    tools: list[dict[str, Any]] = []
    for definition in TOOL_DEFINITIONS:
        schema = _inline_refs(definition.input_model.model_json_schema())
        _tidy_schema(schema)
        if strict_mode:
            _apply_strict(schema)
        fn: dict[str, Any] = {
            "name": definition.name,
            "description": definition.description,
            "parameters": schema,
        }
        if strict_mode:
            fn["strict"] = True
        tools.append({"type": "function", "function": fn})
    return tools


OPENAI_TOOLS = build_openai_tools()


def _build_provider_tools(strict_mode: bool = False) -> list[dict[str, Any]]:
    return build_openai_tools(strict_mode=strict_mode)
