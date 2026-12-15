# VelaFit Coach Agent 架构复盘与重构

> 日期：2026-12-15；审计基线：`3646fec`。重构前 `backend/app/services/agent_service.py` 单文件 1,668 行、约 86 KB。

## 一句话锐评

旧 Agent 看起来像 ReAct，实际上是一份 1,668 行的「会写数据库的 Prompt 脚本」：模型循环、上下文拼装、工具分发、业务写入、UI Action、SSE、正则 NLU、视觉识别和记忆提取全部塞在同一个类里。最危险的不是文件长，而是**写入语义没有边界、失败后会重放写入、参数未校验、请求不幂等**。这样的实现不是「企业级 Agent」，只是巧妙的 Demo。

## 重构前的问题清单

| 级别 | 问题 | 旧证据 / 后果 |
| --- | --- | --- |
| P0 | Provider 抛错后重放整轮，导致重复记餐 | 云端 `_run_openai_loop` 已经调用 `log_meal` 并 flush，随后网络/解析异常进入 `except Exception`，又执行 `_run_local_fallback` 再次 `log_meal(append_items=True)`；最后 commit，重复条目落库。 |
| P0 | 模型给的参数直接进业务 handler | `_execute_tool` 里大量 `float(...)` / `int(...)`，参数畸形就能抛异常并触发上面的 fallback；负数、超大值、未知枚举没有统一入口校验。 |
| P0 | 没有请求级幂等 | 前端流式失败后调用非流式接口重试、移动端弱网重发、用户双击发送，都可能导致同一餐记两次；`requestId` 不存在。 |
| P0 | 工具失败会以「成功」写入审计 | `tool_calls_log` 用 `res.get("ok", True)` 判定，未知工具返回 `{"error": ...}` 仍被记为 `ok: true`。 |
| P1 | 「生成计划预览」不是只读 | `generate_workout_plan(save_immediately=false)` 仍调用 `save_workout_plan` 插入一行 inactive 计划；同时 id 只精确到秒，同秒生成会覆盖。 |
| P1 | 工具契约三处漂移 | 手写 `OPENAI_TOOLS`、System Prompt 里的 12 条铁律、if/elif 的业务分支各说一套；文档写 7/9/10 个工具，代码实际已有 11 个。 |
| P1 | 记忆靠无上下文的正则自动写入 | 「我膝盖没有疼」也能匹配「膝盖…疼」并被记成膝伤；没有问句/假设/否定过滤，规则层还能覆盖用户明确保存的记忆。 |
| P1 | 业务写库、Action 卡片、statePatch 和 LLM 审计全部耦合 | handler 同时做校验、查库、算热量、组装前端卡片、拼增量补丁、准备 LLM 返回；测试只能测整条 HTTP 链路或调用私有方法。 |
| P1 | chat 与 chat_stream 复制两套编排 | 180+ 行重复，任何修复需要改两遍；SSE 路径和普通路径行为可漂移。 |
| P1 | SSE 是「假流式」 | 云端 `stream=False`，等完整回复后按 12 字 sleep 0.015s 分片；tool 事件在全部工具执行完才发。 |
| P2 | 默认日期取服务器本地时间；Tool date 不校验 | 用户所在时区与服务器不一致时可能记错日；非法日期导致查询异常。 |
| P2 | 空 except / 没有日志 | Provider 异常直接静默切换；线上无法区分模型失败、降级和真实回答。 |

## 新架构：清晰的七层边界

```mermaid
flowchart TB
    API["/agent/chat · /agent/chat/stream"] --> FACADE[AgentService facade]
    FACADE --> RUNTIME[AgentRuntime · 唯一一轮执行器]
    RUNTIME --> IDEM[(agent_turns 幂等回执)]
    RUNTIME --> MEMORY[MemoryService · 保守规则兜底]
    RUNTIME --> VISION[VisionService · 图→结构化食物]
    RUNTIME --> CONTEXT[AgentContextBuilder · 只读上下文/趋势]
    RUNTIME --> LOOP[LLM loop · 最多 5 轮]
    LOOP --> PROVIDER[OpenAICompatibleClient · 只发请求]
    LOOP --> EXEC[ToolExecutor · 唯一写入边界]
    EXEC --> SCHEMA[Pydantic ToolArgs · 单一契约]
    EXEC --> DOMAIN[Record / Plan / Insight / Memory handlers]
    DOMAIN --> REPO[VelaFitRepository]
    RUNTIME --> LOCAL[LocalIntentEngine · 共享同一 ToolExecutor]
    RUNTIME --> STATE[TurnState · action + patch + 写计数]
    STATE --> FACADE
    RUNTIME -. LLMProviderError 且尚未尝试写入 .-> LOCAL
    RUNTIME -. LLMProviderError 且已尝试写入 .-> SUMMARY[summarize_actions · 不重放]
```

| 模块 | 职责 |
| --- | --- |
| `backend/app/agent/schemas.py` | 11 个工具的 Pydantic 入参模型；`OPENAI_TOOLS` 由模型自动生成，strict 模式补齐 required，`$defs` 内联。 |
| `backend/app/agent/tool_executor.py` | 唯一工具写入口：校验 → turn 内去重 → handler → action/patch；未知工具、参数错误变成 `ok=false` 结构化结果。 |
| `backend/app/agent/context.py` | `AgentContextBuilder`：实时上下文、目标计算、7~60 天趋势与脏数据清洗；只读。 |
| `backend/app/agent/contracts.py` | `AgentTurnRequest` / `TurnState` / `ToolOutcome` / `TurnEvent` / `deep_merge`；无框架依赖。 |
| `backend/app/agent/memory.py` | 规则提取只在明确、非假设、非否定时命中；已有记忆不被规则层覆盖；写入走 `save_user_memory` / `auto_extract`。 |
| `backend/app/agent/vision.py` | 图 → 结构化 `items`；不碰热量、不碰数据库。 |
| `backend/app/agent/provider.py` | 一次 `/chat/completions` 调用；只把网络/协议错误包装成 `LLMProviderError`。 |
| `backend/app/agent/runtime.py` | 唯一编排器：幂等检查 → 会话/历史 → 图片 → 模型循环 → 降级策略 → 一次 commit。 |
| `backend/app/agent/fallback.py` | 离线中文 NLU，和云端共享同一个 `ToolExecutor`，不再有第二套写库逻辑。 |
| `backend/app/agent/prompts.py` | System Prompt + 历史摘要构造。 |
| `backend/app/services/agent_service.py` | 只剩 200 行兼容 facade 和 SSE adapter；旧私有 hooks 仍供旧测试/MCP 使用。 |

## 一轮请求现在的执行流程

1. `AgentService.chat()` 与 `chat_stream()` 都构造 `AgentTurnRequest`，交给同一个 `AgentRuntime.run()`。
2. 规范化日期；如果 `requestId` 命中 `agent_turns(user_id, request_id)`：hash 相同直接回放已完成响应（`replayed: true`），hash 不同抛 `AgentRequestConflict`（HTTP 409）。
3. `get_or_create_agent_session` 只复用属于当前用户的会话；别人的 session id 不会复用。保存 user message，写入幂等回执占位。
4. 自动记忆提取只做高置信候选；有图片时视觉先转成 `items`，随后走同一个 `ToolExecutor` 的 `log_meal`，日志名为 `vision_recognize_and_log_meal`。
5. 构建只读上下文与 System Prompt。有 key 则调用 provider 循环；每次 tool call 的 arguments 先被 Pydantic 校验，再进入 handler。
6. 工具结果统一成 `ToolOutcome(data, action, patch, mutated)`；`TurnState` 收集 `actions` / `statePatch` / `toolCalls`。
7. 失败策略：
   - `LLMProviderError` 且 `attempted_mutations == 0` → 允许 `LocalIntentEngine` 继续（同一 ToolExecutor）；
   - `LLMProviderError` 且 `attempted_mutations > 0` → **绝不重放**，用 `summarize_actions()` 把已成功写入变成确定的事实回复并 commit；
   - 参数校验失败只是 tool result `ok=false`，回给模型修正；数据库异常不吞，回滚整轮。
8. 追加 assistant message，写 `turn.response_json`，**一次 commit**。SSE adapter 用队列把 live status/tool 事件交给 `StreamingResponse`，最后发 `delta` 和 `done`。

## 关键不变量（都有回归测试）

- 同一 `requestId` 的聊天重试不会重复写：`test_request_id_makes_http_retry_idempotent_and_conflicting_reuse_is_409`。
- 同一轮完全相同的写工具调用会被去重：`test_duplicate_write_tool_call_is_deduplicated_within_one_turn`。
- 写后 provider 失败不进入本地 NLU 重放：`test_provider_failure_after_write_never_replays_local_fallback`。
- 写入前失败仍可走离线兜底：`test_provider_failure_before_any_mutation_can_safely_use_local_fallback`。
- 非法/未知工具参数不进入 handler、不产生 patch：`test_invalid_tool_arguments_are_rejected_before_any_business_handler`。
- 计划预览不写库，显式 `save_immediately=true` 才写：`test_plan_preview_is_not_persisted_until_explicitly_saved`。
- 问句/否定/假设不进入长期记忆：`test_memory_heuristics_do_not_store_questions_negations_or_hypotheticals`。
- `chat_stream` 走同一 runtime 并产生合法 SSE：`test_sse_adapter_uses_the_same_turn_engine_and_emits_final_result`。

## 工具与迁移

11 个工具：`get_user_context`、`search_food_nutrition`、`log_meal`、`update_meal`、`log_daily_metrics`、`log_workout`、`search_exercises`、`generate_workout_plan`、`save_user_memory`、`get_progress_analytics`、`update_daily_goals`。

新增 Alembic revision `0003_agent_turn_ledger`：`agent_turns`（id / user_id / session_id / request_id / request_hash / response_json / created_at / completed_at；`(user_id, request_id)` 唯一）。测试环境 `init_db_schema()` 会随 ORM 自动建表。

## 明确没做的事（别把重构吹成终局）

- **没有实现 token 级真流式**：provider 仍是一次非流式 completion；本轮把 SSE 做成真实的「进度事件流 + 最终结果分片」，并停止把完成后 sleep 分片包装成 token streaming。真流式需要 provider `stream=true` 的增量解析与工具调用聚合，单独排期。
- 没有引入向量记忆或自动冲突消解；长期记忆仍是结构化 `user_memories`，规则层只做高置信补充。
- 没有做跨实例请求锁。唯一约束保证并发同 `requestId` 不会双提交，但并发中失败的一侧需要客户端用同一 id 重试拿回放。
- 模型是否决定调用写工具仍由 prompt + 工具返回约束（保留旧的纠错 `force_tool` 校验），不是确定性意图分类器。
- 外部已部署的 Cloud Run 服务、GitHub 仓库、GCP 项目名不会因为仓库内文本改成 VelaFit 就自动改名；本次只完成仓库内品牌迁移，线上资源的重命名/再部署另行操作。
