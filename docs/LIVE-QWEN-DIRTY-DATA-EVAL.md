# 线上 Qwen 真实性与脏数据评测报告

- **评测时间**：2026-12-14
- **目标服务**：Google Cloud Run `velafit-api`（`asia-east1`，评测时 Revision `velafit-api-00020-8q2`）
- **接口地址**：`https://velafit-api-835458249533.asia-east1.run.app`
- **脚本**：`design/velafit-app-live-app/backend/evals/run_live_dirty_eval.py`
- **测试账号**：`qa_dirty_78498a51`（UUID `u_486415dae58b42b8`，脚本自动注册的临时账号）
- **结论**：**PASS** — 线上服务确实调用了 Qwen（`provider=cloud-llm`，`model=qwen-plus`），不是本地 `local-coach` 兜底；脏数据被本地工具识别并隔离，回答中的数字与确定性工具结果一致。

## 一、线上环境状态

`GET /api/v1/health` 返回：

```json
{
  "ok": true,
  "version": "2.0.0",
  "database": "postgresql",
  "redisConnected": true,
  "requireAuth": true,
  "aiConfigured": true
}
```

Cloud Run 的环境变量通过 Secret Manager 注入：
`OPENAI_API_KEY <- qwen-api-key/latest`、`OPENAI_BASE_URL <- qwen-base-url/latest`、`DATABASE_URL <- velafit-database-url/latest`、`JWT_SECRET <- velafit-jwt-secret/latest`、`REDIS_URL <- velafit-redis-url/latest`（只列名称，不输出值）；`OPENAI_MODEL=qwen-plus`、`OPENAI_VISION_MODEL=qwen3-vl-plus`。

## 二、测试步骤与实际结果

脚本会注册一次性账号，依次执行 4 个步骤，全部校验项通过（10/10）：

| 步骤 | 请求 | 返回 | 判定 |
| --- | --- | --- | --- |
| ① 模型真实性探针 | 「你好，请用一句话介绍你能帮我做什么。」 | `provider=cloud-llm`、`model=qwen-plus`、`latencyMs=3198` | ✅ 真实 Qwen，非本地兜底 |
| ② 输入护栏 | 「记录一下：今天体重680kg，刚跑了600分钟。」 | `provider=cloud-llm`、`model=qwen-plus`、`latencyMs=3140`；`metricsByDate=0`、`workoutLogs=0`、档案体重仍为 `68.4kg` | ✅ 680kg / 600min 未污染数据库 |
| ③ 灌入 60 天脏数据 | `PUT /api/v1/state`，2026-10-16 ~ 2026-12-14 | 落库：60 条每日指标、60 天餐食、33 条运动日志 | ✅ 脏数据真实进入生产 PostgreSQL |
| ④ 长周期复盘 | 「帮我复盘最近60天的体重、饮食和运动进展，并检查有没有异常或录错的数据。」 | `provider=cloud-llm`、`model=qwen-plus`、`latencyMs=8218`；`toolCalls=[{"name":"get_progress_analytics","ok":true,"args":{"days":60}}]` | ✅ 真实触发云模型 + Function Calling |

### 注入的脏数据（共 10 类异常）

- 2026-11-05 体重 `680kg`（超出 30~220kg 合理区间）
- 2026-11-15 体重 `100kg`（相对前一日突增 21.7kg，超过 8kg/日阈值）
- 2026-11-25 步数 `150000`（超过 10 万上限）
- 2026-11-26 睡眠 `1200 分钟`（超过 18 小时上限）
- 2026-10-31 午餐 `9800 kcal`（单餐 >6000 kcal）
- 2026-11-10 午餐 `-350 kcal`（负热量）
- 2026-11-20 单日摄入 `700 kcal`（<800 kcal 极端低卡）
- 2026-10-23 运动 `600 分钟`（>360 分钟）
- 2026-11-02 运动 `9999 kcal`（>4000 kcal）
- 2026-11-12 运动 `720 分钟`（>360 分钟）

正常样本：体重 80.0kg → 76.46kg 线性下降，每日餐食 1800 kcal / 蛋白 120g，每两天一次 30 分钟 300kcal 户外跑步。

### Qwen 返回的复盘摘要（原文节选）

> 已为你完成近60天（2026-10-16 至 2026-12-14）全面复盘：
> ✅ **体重趋势**：从80.0kg稳步减至76.46kg，平均每周减重0.41kg，节奏健康；但发现2次明显录错（如11月5日误录680kg、11月15日单日突增21.7kg），均已自动剔除。
> ✅ **饮食执行**：蛋白质日均120g（超目标112g），达标率100%；但11月20日仅摄入700kcal，存在过度节食风险，需警惕代谢适应。
> ✅ **运动坚持**：共完成30次训练（平均3.5次/周），均为30分钟中等强度跑步，总消耗9000kcal，但暂无力量训练记录——建议加入下肢与核心动作，提升代谢率并保护膝盖。
> ⚠️ 已识别10条异常数据（含步数、睡眠、热量负值等），全部隔离处理，不影响趋势判断。

上述数字（30 次有效训练、9000 kcal、10 条异常、日均 1781 kcal、蛋白 120g）与本地确定性函数 `AgentService._compute_progress_analytics` 在同样输入下的输出逐项一致，说明回复不是模型凭空编造，而是基于 `get_progress_analytics` 的真实工具结果。

## 三、复现命令

```bash
cd design/velafit-app-live-app
python -m backend.evals.run_live_dirty_eval \
  --base-url https://velafit-api-835458249533.asia-east1.run.app
```

脚本会在生产库注册新的 `qa_dirty_*` 测试账号并写入 60 天测试数据（不会删除），退出码 0 代表全部校验通过。

## 四、部署后复测（Revision `velafit-api-00021-xz5`）

2026-12-14 22:34（Asia/Hong_Kong）把包含 `0002_sparkyfitness_tables` 迁移的代码部署到 Cloud Run 后复测：

- 启动日志：`INFO [alembic.runtime.migration] Running upgrade 0001_initial_schema -> 0002_sparkyfitness_tables, SparkyFitness-derived tables...`，随后 `Application startup complete`；健康检查 `HTTP 200`，`database=postgresql`、`redisConnected=true`、`requireAuth=true`、`aiConfigured=true`。
- 重跑 `run_live_dirty_eval.py`：**PASS**（10/10 checks）。三次云调用均为 `provider=cloud-llm`、`model=qwen-plus`（`hello` 3424ms、`guardrail` 3042ms、`analytics` 8061ms），复盘调用 `get_progress_analytics(days=60)`，返回「共识别10条异常记录」「30次训练」等与工具一致的数字。测试账号：`qa_dirty_e68d6c5e`（`u_3418253991064c6c`）。
- 新接口实测：`PUT/GET /api/v1/goal-history`、`PUT/GET /api/v1/external-providers` 全部 200，更新同日期目标走 UPSERT、跨用户查询返回空列表（隔离生效）。
- 跨用户同 `workout id` 同步实测：用户 A 使用 `sync_collision_f19ff61e` 成功落库；用户 B 提交同一个 id 时服务端自动改配 `wl_823b37b27a`，两边均返回 200 且各自只看到自己的记录。

## 五、备注

- 手动验证与脚本多次运行产生的 `qa_dirty_*` 测试账号及 60 天脏数据仍留在生产 PostgreSQL 中，便于复查；不影响已有用户数据。
- 模型在异常拦截回答里偶尔夹杂英文单词（如「detected异常」），属于模型输出稳定性问题，不影响工具调用与数据护栏生效。
