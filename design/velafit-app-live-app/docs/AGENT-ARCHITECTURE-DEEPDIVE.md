# VelaFit Coach Agent 构建原理详解 & Qwen 调用实证 & 短信登录架构

> ⚠️ 架构历史文档：本文描述重构前实现，工具数、工具循环位置、fallback/SSE 行为已过时。最新架构、锐评与不变量见 [AGENT-ARCHITECTURE-REDESIGN.md](AGENT-ARCHITECTURE-REDESIGN.md)。

> 文档路径：`design/velafit-app-live-app/docs/AGENT-ARCHITECTURE-DEEPDIVE.md`（同步归档于独立服务端仓库 `velafit-server`）

---

## 一、关于「Qwen 密钥控制台没看到使用记录」的实证排查结论

经直接核查你的 GCloud 项目 `velafit-fitness` 的 **Cloud Run 线上日志** 与 **Secret Manager**，确认：**你的 Qwen 密钥已经被真实调用并成功返回结果**，并非走假数据或本地兜底：

1. **Secret Manager 绑定确认**：
   - `OPENAI_API_KEY` 绑定自 Secret `qwen-api-key`（Version 1，创建于 `2026-12-12 11:57:18 UTC`）
   - `OPENAI_BASE_URL` 绑定自 Secret `qwen-base-url` → `https://dashscope.aliyuncs.com/compatible-mode/v1`（阿里云百炼 **华北2·北京** 兼容端点）
   - `OPENAI_MODEL=qwen-plus`，`OPENAI_VISION_MODEL=qwen3-vl-plus`
2. **线上真实调用证据（你的小米 13 Ultra 刚刚在 14:56~14:57 的 3 次实测）**：
   - `14:56:50 → 14:56:59`：`POST /api/v1/agent/chat` → `200 OK`（耗时 **8.8 秒**）
   - `14:57:06 → 14:57:11`：`POST /api/v1/agent/chat` → `200 OK`（耗时 **4.8 秒**）
   - `14:57:28 → 14:57:34`：`POST /api/v1/agent/chat` → `200 OK`（耗时 **6.2 秒**）
   - 此前命令行实测返回的 JSON 字段直接证实：`"provider": "cloud-llm", "model": "qwen-plus", "latencyMs": 6424`。（如果触发了本地规则兜底，耗时仅为 `5~20 ms`，且 `provider` 为 `"local-coach"`。）
3. **为什么阿里云百炼控制台当下没看到使用记录？（3 个常见原因）**：
   - **统计延迟**：阿里云百炼（DashScope）控制台的「模型调用统计 / 账单明细」通常有 **15~60 分钟** 的汇总延迟，刚调用完立即刷新往往显示 0。
   - **地域与业务空间**：控制台左上角需切到 **「华北2（北京）」**，并选择创建 `qwen-api-key` 时所在的 **「默认业务空间 / 子业务空间」**。
   - **多 Key 区分**：确认你在控制台查看的 Key 与 `2026-12-12` 写入 GCP Secret Manager `qwen-api-key` 的是同一把 Key。
4. **前端可视化透明化**：新版 `Agent.tsx` 已在每条 AI 回复下方直接展示调用来源徽章（例如 `⚡ qwen-plus · 5.2s · 调用 log_meal, log_daily_metrics`），手机上一眼就能确认本次是否命中云端 Qwen 以及调用了哪些工具。

---

## 二、VelaFit Coach Agent 是如何构建的？（完整架构拆解）

VelaFit Coach Agent 不是简单的「拼 Prompt 聊天机器人」，而是采用企业级 **ReAct Tool-Calling（推理 + 确定性工具执行）+ 数据库事务闭环 + 前端增量同步** 架构，核心代码位于 `backend/app/services/agent_service.py`。

### 2.1 核心设计哲学：大模型只做「语义理解与编排」，绝不做「算数与编造」

| 职责分工 | 负责模块 | 原因 |
| --- | --- | --- |
| **意图识别、多意图拆解、自然语言回复** | **云端 LLM（`qwen-plus` / Gemini / DeepSeek）** | 擅长理解口语表达（如「中午吃了碗牛肉面、今天称了67.5kg、帮我排个7日减脂计划」） |
| **热量计算、宏量营养素、动作 ID 检索、MET 消耗估算、数据库读写** | **7 个确定性 Python 工具（Tools）** | 彻底消除大模型「心算热量不准」「编造不存在的动作 ID」「只嘴上说记了但没入库」三大痛点 |

### 2.2 单轮对话的完整执行链路（6 步闭环）

1. **会话与记忆加载（Multi-turn Memory）**
   - 根据 `user_id`（来自 JWT）和 `sessionId` 从 PostgreSQL `agent_sessions` / `agent_messages` 加载最近 12 轮历史对话，保证多轮追问上下文连贯。
2. **实时用户上下文注入（Dynamic Context Grounding）**
   - 每次对话前自动执行 `_build_user_context(user_id, selectedDate)`，从 PostgreSQL 读取该用户的实时快照：
     - 身体档案（性别/年龄/身高/当前体重/目标体重/BMR/TDEE/每日热量与蛋白预算）
     - 今日已摄入热量、三大营养素、剩余热量预算与蛋白缺口
     - 当前激活的训练计划名与近 5 次训练打卡
   - 序列化为 JSON 注入 System Prompt，确保 Agent「深度了解当前 App 状态」。
3. **OpenAI Compatible Function Calling 循环（最多 5 轮）**
   - 将 `System Prompt + History + User Message + 7 个 Tool JSON Schema` 发送给 `qwen-plus`（`tool_choice="auto"`）。
   - 如果 `qwen-plus` 判断需要查询或写入数据，会返回一个或多个 `tool_calls`（**支持单句话并行调用多个工具**，例如同时调用 `log_daily_metrics` + `log_meal`）。
4. **确定性工具执行与 PostgreSQL 事务落库**
   - 服务端依次执行 `_execute_tool()`：
     - `get_user_context`：读取用户实时全量上下文
     - `search_food_nutrition`：检索本地 1,780 条 `foods.json` 权威库（精确匹配 + 别名匹配 + 份量按比例核算）
     - `log_meal`：解析餐次与食材克数 → 查食物库算精准 kcal/碳水/蛋白/脂肪 → 写入 `meal_records` + `meal_items`
     - `log_daily_metrics`：Upsert `daily_metrics`（体重/饮水增量/步数/睡眠/体脂/腰围）并同步更新 `user_profiles`
     - `log_workout`：按内置 MET 表（跑步 9.8 / 跳绳 11.2 / 力量 6.0 等）× 用户当前体重 × 时长自动估算热量 → 写入 `workout_logs`
     - `search_exercises`：按部位/器械/关键词查 1,324 动作库（内置核心动作兜底，云端无 17MB JSON 也能稳定命中）
     - `generate_workout_plan`：结合用户性别/体重目标/时长/器械组装标准 7 日 `WorkoutPlan` → 存入 `workout_plans`
   - 工具结果以 `role: "tool"` 回传给 `qwen-plus`，由模型整合精准数字后生成自然、温暖的教练回复。
5. **结构化动作卡片与 `statePatch` 增量同步**
   - 每次写库工具都会产出一个结构化 `action`（`MEAL_LOGGED` / `METRIC_UPDATED` / `WORKOUT_LOGGED` / `PLAN_GENERATED`）并拼装 `statePatch`。
   - 前端 `Agent.tsx` 收到响应后：
     - 立即把 `statePatch` 合并进 `velafitStore`，首页能量环、饮食页、运动页瞬间同步；
     - 在聊天气泡下方渲染对应的富交互卡片（餐食明细卡、身体指标同步卡、7 日课表预览 + 一键「应用到我的课表」按钮）。
6. **审计持久化与高可用降级**
   - 每一轮的 `content`、`tool_calls_json`、`actions_json`、`provider`、`model`、`latency_ms` 全部落库到 `agent_messages`（方便后续做评测、成本分析与历史会话回溯）。
   - 若云端 API Key 欠费/超时/断网，自动无缝降级到 `_run_local_fallback()` 规则 NLU 引擎，保证 App 永不白屏或报错。

---

## 三、手机号码短信验证码登录架构

为满足国内个人/企业 App 最主流的无门槛登录方式，新增企业级 **手机号 + 短信验证码登录**（替代高门槛的微信开放平台移动应用认证，同时保留微信登录与账号密码登录）：

### 3.1 接口与安全设计

- `POST /api/v1/auth/sms/send`：校验 11 位大陆手机号 → 检查 60 秒防刷冷却（`sms_cooldown:{phone}`，超频返回 `429`）→ 生成 6 位安全随机码存入 Redis/TTL 缓存（有效期 300 秒 / 5 分钟）。
- `POST /api/v1/auth/sms/login`：校验验证码（错误累计达 **5 次** 自动销毁防爆破；验证通过后立即删除实现 **一次性消费**）→ 按 `UserOAuthIdentity(provider="phone", identifier=phone)` 查号 → 首次登录自动创建 `users` + `user_profiles`，老用户直接登录 → 签发双 Token JWT（`accessToken` + `refreshToken`）。
- `POST /api/v1/auth/sms/bind`：已登录游客一键绑定手机号，100% 保留历史饮食、训练与 Agent 会话数据。

### 3.2 沙箱模式 vs 正式发短信切换

- **当前默认（沙箱模式 `SMS_MOCK_ENABLED=true`）**：无需购买短信签名/模板，点击「获取验证码」后服务端返回 `debugCode` 并自动填入，手机端即可完整测试 60 秒倒计时、验证码校验、建号与多账号隔离。
- **切正式短信通道**：对接任意短信网关（如阿里云短信云函数 / Webhook）后，在 Cloud Run 注入环境变量即可无缝切换：
  ```bash
  gcloud run services update velafit-api --project=velafit-fitness --region=asia-east1 \
    --update-env-vars="SMS_WEBHOOK_URL=https://你的短信网关地址,SMS_MOCK_ENABLED=false"
  ```
