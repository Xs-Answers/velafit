"""Regression tests for the zero-key local meal parser."""

import pytest

from backend.app.services.agent_service import AgentService


@pytest.mark.parametrize(
    "text, expected",
    [
        ("中午吃了1碗牛肉面和2个水煮蛋", [("牛肉面", 250), ("水煮蛋", 120)]),
        ("早餐吃了60g燕麦片和250ml纯牛奶", [("燕麦片", 60), ("纯牛奶", 250)]),
        ("下午加餐吃了一个苹果和一把坚果", [("苹果", 60), ("坚果", 30)]),
        ("晚饭吃了200g鸡胸肉和150g西兰花", [("鸡胸肉", 200), ("西兰花", 150)]),
    ],
)
def test_parse_local_foods_never_returns_meal_time_tokens(text, expected):
    items = AgentService._parse_local_foods(None, text)
    assert [(i["name"], i["grams"]) for i in items] == expected
