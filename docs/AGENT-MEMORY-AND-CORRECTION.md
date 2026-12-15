# Agent 记忆、图片理解与餐次更正

> 更新时间：2026-12-14
> 代码位置：`design/velafit-app-live-app/backend/app/services/agent_service.py`、`backend/app/repositories/velafit_repo.py`、`src/pages/Agent.tsx`
> 线上版本：Cloud Run Revision `velafit-api-00025-9q2`（`asia-east1`）
> 相关提交：`6748b35`（会话记忆与餐次更正）、`acf6774`（视觉识别与图片后续生成）、`86ba68f`（JWT 自动续期）

## 本次架构升级摘要（2026-12-14）

| 能力 | 升级前 | 升级后 |
| --- | --- | --- |
| 会话记忆 | 历史按 `id ASC LIMIT 12`，只保留文字，超过 6 轮丢失新消息 | 取最新消息并保留最近 20 条给模型；assistant 历史附带 `[历史操作摘要]`（菜名/食材克数/热量） |
| 上下文 | 只有今天摄入总量 | 增加 `todayMeals` 每餐完整明细（mealType / dish / items / 热量 / 蛋白）与 `longTermMemories` |
| 长期记忆 | 9 条自动提取规则，依赖模型主动调用 `save_user_memory` | 扩展过敏/忌口/器械/偏好规则（坚果/鸡蛋/麸质、不吃猪肉/牛肉/香菜、清淡少辣、健身房等） |
| 餐次纠错 | 无更正工具，用户说「这是牛肉」只能反问 | 新增第 10 个工具 `update_meal`，覆盖原餐次并返回 `MEAL_UPDATED`（含 `previousItems` 前后对比） |
| 工具可靠性 | 模型可能在文字里谎称“已更正”而不调用工具 | `_run_openai_loop` 检测纠错意图 + 无 tool_calls 时强制重试调用 `update_meal`；温度 0.35 → 0.25 |
| 图片链路 | 视觉识别 → 本地食物库算热量 → 入库 → 生成点评与后续建议 | 保留完整链路，并修复 `effective_vision_model` 缺失导致的静默失败；非食物图片也能描述并生成建议 |
| 前端 | 仅文本回复与普通饮食卡片 | 对话中显示已发送图片、识别菜品；`MEAL_UPDATED` 卡片显示原记录对比；欢迎语说明可纠正识别 |
| 验证 | — | `pytest backend/tests -q` → **21 passed**；线上 Qwen 实测「这是牛肉」调用 `update_meal` 并更新数据库；新 APK 已安装（2026-12-14 23:15:24） |

## 一、问题现象

截图场景：

1. 用户上传餐食图片 → Agent 识别为「红烧肉盖饭配煎蛋」并写入晚餐（896 kcal）。
2. 用户接着说「这是牛肉」。
3. 旧版 Agent 把这句话当成全新输入，反问“是哪种牛肉做法、多少克”，既没有回忆起上一餐明细，也没有更正已写入的错误记录。

根因有四个：

- 会话历史查询按 `id ASC + LIMIT 12`，超过 6 轮后会丢失最新消息；
- 传给模型的历史只保留 `role/content`，`actions_json` 里的识别明细（菜名、食材克数、热量）全部丢失；
- 系统提示词只有今天摄入汇总，没有当日各餐的完整食材明细（`todayMeals`）；
- 没有“更正已记录餐次”的工具，模型无法覆盖原记录。

## 二、本次落地

### 1. 短期会话记忆

- `VelaFitRepository.get_session_messages()` 改为按 `id DESC LIMIT N` 取最近消息并反转回时间正序，修复“只记得最早几条”问题。
- `chat` / `chat_stream` 每次取最近 30 条消息，`_run_openai_loop` 最多带最近 20 条给模型。
- 新增 `_build_history_messages()`：历史中的 assistant 消息会附带结构化操作摘要，例如：

  ```text
  [历史操作摘要：[已记录晚餐] 菜名：红烧肉盖饭配煎蛋；红烧肉 180g/648kcal、杂粮米饭 120g/150kcal、煎蛋 50g/98kcal；合计 896 kcal]
  ```

- `_build_user_context()` 新增 `todayMeals`（每餐 `mealType / dish / items(name, grams, kcal, protein) / totalKcal / totalProtein / note`），和 `todayIntake`、`longTermMemories`、`recentWorkouts` 一起注入 System Prompt。

### 2. 长期用户记忆

- 继续使用 `user_memories` 表（`injury / allergy / equipment / preference / goal`），每轮自动注入 System Prompt。
- `_auto_extract_memories()` 规则扩展：坚果/鸡蛋/麸质过敏、不吃猪肉、不吃牛肉、不吃香菜、清淡少辣、健身房条件等，降低仅靠模型主动记忆的漏记率。
- 用户历次偏好、过敏、伤病记忆会跨会话持续生效。

### 3. 餐次更正工具 `update_meal`

`OPENAI_TOOLS` 工具数从 9 → **10**，新增：

- `update_meal(date, meal_type, items, dish?, note?)`
  - 用更正后的**完整 items** 覆盖指定日期某一餐的原有明细（`append_items=False`）；
  - 热量/蛋白/碳水/脂肪仍由本地 1,780 条食物库计算，严禁模型心算；
  - 返回 `MEAL_UPDATED` action，包含 `previousItems`（原记录）和 `addedItems`（更正后记录），便于前端对比展示；
  - 若该餐不存在会返回可更正的餐次列表（`availableMeals`），提示模型改用 `log_meal` 或先查 `todayMeals`。

System Prompt 对应规则：

- 用户纠正识别/记录（「这是牛肉」「不是红烧肉」）时必须结合上下文与 `todayMeals` 调用 `update_meal`，不要反问已知信息、不要重复 `log_meal`；
- 用户只给食物名、没给克数时沿用原记录克数并在回复说明；
- 禁止未实际调用工具却声称“已记录/已更正/已调用工具”。

### 4. 防止“只说不做”

`_run_openai_loop` 增加校验：当用户消息包含纠正意图词（这是/那是/其实是/不是/错了/搞错/识别错/更正/改成/记错）、当天存在餐次记录且模型返回了无 tool_calls 的纯文本时，自动追加一次“系统校验”提醒并重试，强制模型真正调用 `update_meal` 后再生成最终回复。模型温度从 0.35 降到 0.25，提升工具调用稳定性。

### 5. 图片理解与后续生成（承接上一版修复）

- 修复 `Settings.effective_vision_model` 缺失导致图片识别静默失败的问题；
- `_analyze_image_for_agent()`：`qwen3-vl-plus → qwen-vl-plus → qwen-vl-max` 回退、JSON 容错、非食物图片描述；
- `_incorporate_image()`：识别食材 → 本地食物库算热量 → `log_meal` 入库 → 把识别结果/图片描述写入本轮上下文，要求模型生成：
  1. 餐食营养点评；
  2. 今日剩余热量与蛋白缺口；
  3. 下一餐搭配、饮水、训练等 2~3 条后续行动建议。
- 前端对话气泡显示用户发送的图片，`MEAL_LOGGED / MEAL_UPDATED` 卡片显示识别菜品，更正卡片额外显示「原记录」。

## 三、改动的文件

| 文件 | 改动 |
| --- | --- |
| `backend/app/services/agent_service.py` | 10 个工具、`update_meal`、`todayMeals` 上下文、历史摘要、强制更正校验、自动记忆规则扩展、图片后续生成 |
| `backend/app/repositories/velafit_repo.py` | `get_session_messages` 改为取最新 N 条并恢复时间正序 |
| `src/pages/Agent.tsx` | 支持 `MEAL_UPDATED` 卡片、原记录对比、欢迎语说明、已发送图片显示 |
| `src/lib/api.ts` | `AgentActionCard` 类型扩展；图片压缩失败回退 dataURL |
| `backend/tests/test_agent_memory.py` | 历史窗口、历史摘要、`update_meal` 回归测试 |
| `backend/tests/test_mcp_stdio.py` | MCP 工具数 9 → 10 |
| `README.md`、`PROJECT-AND-SERVER-OVERVIEW.md`、`docs/AGENT-SOTA-EVAL-REPORT.md` | 工具与能力文档同步 |

## 四、验证

### 单元/集成测试

```text
python -m pytest backend/tests -q
21 passed
```

覆盖：会话历史最新窗口、历史操作摘要、更新餐次替换原食材、MCP 10 工具、视觉解析与图片记餐流水线、鉴权与用户隔离等。

### 线上真实 Qwen 实测（Revision `velafit-api-00025-9q2`）

测试账号 `qa_mem2_6637f4df`（用户 `u_8746268b005b4a04`）：

1. 第一轮「晚餐吃了红烧肉180g、杂粮米饭120g和煎蛋50g」
   - `provider=cloud-llm, model=qwen-plus`
   - 工具：`log_meal` ✅
   - 入库：红烧肉 180g / 杂粮米饭 120g / 煎蛋 50g
2. 同一会话第二轮「这是牛肉」
   - 10.8s，`provider=cloud-llm, model=qwen-plus`
   - 工具：`update_meal` ✅（meal_type=晚餐，牛肉 180g + 杂粮米饭 120g + 煎蛋 50g）
   - Action：`MEAL_UPDATED`，previousItems=[红烧肉 180g, 杂粮米饭 120g, 煎蛋 50g]，addedItems=[牛肉 180g, 杂粮米饭 120g, 煎蛋 50g]
   - `/api/v1/plogs`：晚餐菜品变为「牛肉 + 杂粮米饭 + 煎蛋」，红烧肉已被替换
   - 回复基于工具结果重算：整餐约 698 kcal、蛋白 57.2g、今日剩余 1042 kcal

图片流在 Revision `velafit-api-00024-2pg` 同日复测也通过：

```text
provider=cloud-llm  model=qwen-plus
vision_analyze_image ✅ (qwen3-vl-plus)
vision_recognize_and_log_meal ✅
MEAL_LOGGED · 日式便当 · 314 kcal · 7 项食材
→ 回复包含营养点评 + 今日剩余 1426 kcal + 蛋白缺口 95.7g + 下一餐/饮水/训练建议
```

### 手机端

- 新 APK（37.28 MB，`2.0.0-debug`）构建并 `adb install -r` 安装成功，更新时间 `2026-12-14 23:15:24`；
- 启动后手机请求 `GET /api/state` 返回 `200 OK`；
- 前端 Agent chunk 已包含 `MEAL_UPDATED`、`原记录`、`饮食已更正` 等界面代码。

## 五、已知边界

- 更正支持按「日期 + 餐次」覆盖整餐明细；如果一天同餐次有多次摄入且用户想只改其中一项，目前通过传回完整 items 明细实现（模型从 `todayMeals` 复制其余项）。
- 会话历史只保留最近 20 条给模型，更早对话依赖 `todayMeals`、`longTermMemories` 与每日数据持久化；如需超长上下文可继续调大窗口或增加摘要压缩。
- 用户拍的照片只用于当轮视觉识别，不落库保存图片二进制；历史中保留识别菜名/食材/热量等结构化摘要。
