# 语音记录 Agent

## 1. 它是什么、不是什么

**是**：一个**确定性**的口语 → 饮食记录解析器。给它「中午吃了一碗米饭和一份鸡胸肉」，它给出可入账的结构化结果，并诚实标注每一项的置信度。

**不是**：一个聊天机器人。没有对话记忆，没有多轮澄清（除了一次性的候选列表），默认不调 LLM。

为什么不直接上 LLM：食物必须能在库里找到才有营养数据；克数必须在合理区间；这两件事只要让模型自由生成，就会静默出错。**宁可要一个会承认「不确定」的规则解析器，也不要一个自信地编数值的模型。**

## 2. 流水线

```
text
 ├─ detectIntent ─── 水(/喝|水|杯|ml/) 体重(/体重|公斤|kg/) 统计(/多少卡|还剩/) 训练(/练了|组|深蹲/)
 │                  其余 → log_food
 ├─ detectMeal ───── 早餐/早饭/早上 → breakfast；午餐/中午 → lunch；晚餐/晚上 → dinner
 │                   夜宵 → supper；加餐/下午茶 → snack；否则按当前小时推断（5-10 早 / 10-15 午 / 15-21 晚 / 其余加餐）
 ├─ splitSegments ── 、,，;；。 和 还有 外加 再来 加上 配 + → 多段
 └─ 每段 resolveSegment
     ├─ parseQuantity ── 阿拉伯数字+单位 / 中文数字+量词 / 裸数字 / 默认 100g
     ├─ normalizeQuery ─ 去标点、去量词、去餐次词（我/今天/吃了/一份/一碗…）
     ├─ searchFoods ──── 别名精确(1.0) > 别名前缀(0.9) > FTS trigram(0.8) > LIKE(0.7)
     ├─ nutritionFromFood ─ 按克数折算
     └─ confidence ───── min(0.98, 命中分×0.7 + 与第二名差距×1.2)
```

## 3. 数量与单位

| 输入 | 结果 |
|---|---|
| `150克鸡胸肉` | 150g，剩余「鸡胸肉」 |
| `一碗米饭` | 250g（碗 = 250） |
| `半份沙拉` | 100g（半 = 0.5，份 = 200） |
| `两个鸡蛋` | 200g（个 = 100） |
| `350ml牛奶` | 350g（体积按 1ml ≈ 1g） |
| `米饭` | 默认 100g |

单位表：`克/g/公斤/kg/两/斤/毫升/ml/升/l/碗/杯/份/个/只/片/块/勺/袋/盒/串/根`。数字支持中文（零〇一二两三四五六七八九十半）与阿拉伯数字。

## 4. 置信度与「要不要问用户」

| 情况 | needsConfirm | 前端表现 |
|---|---|---|
| 全部命中且 confidence ≥ 0.7 | false | 直接给「确认入账」 |
| 有未识别的段 | true | 标出那一项并建议手动录入 |
| 命中但 confidence < 0.7（两名候选接近） | true | 列出 3 个候选，让用户挑 |
| 完全没命中 | true | 提示换个说法 |

`POST /api/agent/log` 支持两段式：先 `commit=false` 拿解析结果给用户看，用户确认后再 `commit=true`。前端「语音」页就是这么用的。

## 5. 接口

```http
POST /api/agent/log
{ "text": "中午吃了一碗米饭和一份鸡胸肉", "commit": false, "date": "2026-12-03", "meal": "lunch" }
→
{
  "intent": "log_food",
  "meal": "lunch", "mealSource": "explicit",
  "items": [
    { "resolved": true, "foodName": "米饭", "grams": 250, "confidence": 0.94,
      "match": "alias_exact", "nutrition": { "kcal": 290, ... },
      "alternatives": [{ "id": 1203, "name": "糙米饭", "kcal": 112 }] }
  ],
  "needsConfirm": false,
  "message": "识别到 2 项，合计 798 kcal",
  "committed": false, "createdIds": []
}
```

真实跑出来的一次（`node scripts/smoke.ts`）：

```
✔ Agent 解析（不落库）  log_food · 米饭×250g + 鸡胸肉×200g + 鸡蛋×100g · 本次合计 798kcal
✔ Agent 解析并落库      committed=true ids=21,22,23 当日 1762.7kcal
✔ Agent 语音记水        water=250ml
✔ Agent 记体重          weight=57.8kg
```

## 6. 可观测性

每次交互都写 `agent_turns`：

| 字段 | 用途 |
|---|---|
| `transcript` | 原始输入 |
| `intent` | 判成了什么意图（误判时一眼能看出来） |
| `engine` | `rules` / `llm+rules` |
| `latency_ms` | 解析耗时（规则版通常 < 5ms） |
| `committed` | 是否入账 |
| `result_json` | 完整结果（含候选与置信度） |

「我的」页展示最近 8 条，`GET /api/agent/turns` 可取 JSON。

## 7. 怎么接 LLM（可选，不影响默认路径）

设计上留了一个钩子：

1. 在 `apps/api/.env` 配 `OPENAI_API_KEY`（或任何兼容 OpenAI 协议的网关）。
2. `agent.ts` 里的规则结果作为 **baseline**；LLM 只负责把口语改写成 `{segments:[{query, grams, unit}]}`。
3. 改写结果仍然走 `searchFoods` + 区间校验；任何一项找不到就退回规则结果。
4. `engine` 字段会记成 `llm+rules`，`agent_turns` 里能对比两种引擎的准确率。

## 8. 已知局限

- 「昨天那家店的招牌」「上次那个」这类依赖上下文/记忆的说法解析不了。
- 复合菜（「番茄鸡蛋盖饭」）在库里是单一食物时能命中；库里没有时会拆成单品类（番茄、鸡蛋）——这是词表问题，不是解析问题。
- 英文/中英混说只有库里有的英文别名能命中。
- 一行里出现多个食物但没分隔符（「米饭鸡胸肉」）会被当成一个词查。
