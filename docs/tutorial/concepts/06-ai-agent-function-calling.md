# 06 · AI Agent、ReAct 循环、Function Calling 与抗幻觉设计

> 返回主教程：[TUTORIAL.md](../../../TUTORIAL.md)

---

## 一、一句话大白话理解

- **普通聊天机器人（Chatbot）**：只动嘴、不动手——你说「中午吃了牛肉面」，它只回你「牛肉面挺好吃的」，App 里啥也没记下来。
- **AI Agent（智能体）**：**有大脑 + 有手脚**。大脑是云端大模型（`qwen-plus`），手脚是你写好的 Python 工具（查食物库、写数据库、生成课表）。它听懂你的话后，自己决定调用哪些手脚把活干完，再向你汇报结果。
- **Function Calling（工具调用）**：大模型不直接返回聊天文字，而是返回一段结构化 JSON 指令（比如「请帮我执行 `log_meal(meal_type='午餐', items=[{name:'牛肉面', grams:450}])`」），由你的后端执行完再把结果喂回给大模型。
- **ReAct 循环（Reason + Act）**：大脑思考 → 调工具执行 → 看工具结果 → 再思考是否还要调下一个工具 → 最终生成回复。

---

## 二、核心亮点：抗幻觉（Anti-Hallucination）铁律

大模型天生有两个致命弱点：**算数容易胡说（热量幻觉）**、**容易编造不存在的 ID（动作库幻觉）**。
VelaFit 的核心架构铁律是：**LLM 只负责「语义理解与编排」，所有计算与数据来源一律走确定性 Python 工具**！

| 任务 | 大模型负责 | 确定性工具负责 |
| --- | --- | --- |
| 记饮食 | 听懂「中午吃了一碗牛肉面和两个蛋」 | `log_meal` 查 1,780 条 `foods.json` 权威库算精准 kcal / 碳水 / 蛋白 / 脂肪并写入 PostgreSQL |
| 记指标 | 听懂「今天 136 斤、喝了两杯水、睡 7.5 小时」 | `log_daily_metrics` 换算单位并更新 `daily_metrics` 与 `user_profiles` |
| 记运动 | 听懂「刚跑了 5 公里 30 分钟」 | `log_workout` 按 `MET × 体重 × 时长` 公式精准估算消耗并写库 |
| 定制计划 | 听懂「久坐肩颈僵硬，每天练 10 分钟」 | `generate_workout_plan` 从 1,324 动作库选合法 `exerciseId` 组装 7 日 `WorkoutPlan` |

---

## 三、VelaFit Coach Agent 执行循环图解

```mermaid
sequenceDiagram
    actor User as 用户
    participant API as AgentService (FastAPI)
    participant DB as PostgreSQL 16 + 食物/动作库
    participant LLM as Qwen-Plus (DashScope)

    User->>API: "今天体重67.5kg，喝了500ml水，中午吃了1碗牛肉面"
    API->>DB: 1. 读取用户档案 + 今日缺口 + 近 12 轮历史对话
    API->>LLM: 2. 发送 System Prompt + Context + 7 个 Tool Schema
    LLM-->>API: 3. 并行返回 tool_calls: [log_daily_metrics, log_meal]
    API->>DB: 4. 事务落库 + 查 foods.json 精准核算热量
    API->>LLM: 5. 把工具执行结果 (role="tool") 回传给模型
    LLM-->>API: 6. 生成温暖、数据精准的教练回复
    API->>DB: 7. 持久化 agent_messages（含 tool_calls / latency_ms 审计）
    API-->>User: 8. 返回 reply + actions卡片 + statePatch（前端无刷新更新）
```

---

## 四、在 VelaFit 项目里长什么样？

打开 `design/velafit-app-live-app/backend/app/services/agent_service.py`：
1. `OPENAI_TOOLS`（顶部）：声明了 7 个工具的 JSON Schema（名字、描述、必填参数），让 `qwen-plus` 知道自己有哪些手脚可用。
2. `_build_user_context()`：把用户实时身高/体重/BMR/TDEE/今日缺口/当前课表注入 System Prompt，做到「深度了解当前 App」。
3. `_run_openai_loop()`：最多执行 `MAX_TOOL_ROUNDS = 5` 轮 ReAct 循环，支持单句话并行触发多个写库工具。
4. `_run_local_fallback()`：离线/无 Key 高可用降级引擎——哪怕云端欠费或断网，也能通过规则 NLU 走同一套 7 工具完成落库，永不白屏。

---

## 五、面试常问 & 自测题

1. **怎么保证 Agent 写入数据库后，手机前端界面立刻跟着变而不用手动刷新？**
   - 答：我们设计了 **`statePatch` 增量同步协议**。服务端每次执行写库工具后，把变更后的 `mealsByDate` / `metricsByDate` / `profile` / `plan` 打包进响应体的 `statePatch`，前端 `Agent.tsx` 收到后直接合并进 `velafitStore`，首页能量环和课表毫秒级同步。

👉 继续学习下一概念：[07 · SSE 流式输出与前端 ReadableStream 消费](07-sse-streaming.md)
