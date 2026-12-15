# VelaFit 零基础从头到尾全栈实战教程（Web + Android + AI Agent + 云原生）

> **适合人群**：零基础想从头吃透一个**真实上线、可直接写进简历**的现代 AI 全栈项目的你。  
> **学习方法**：按「第 0 章 → 第 8 章」顺序一步步走，每遇到蓝色加粗的新概念链接，直接点进去看对应的专项拆解文档，看完再回到主线动手敲命令！

---

## 📚 12 大核心概念卡片总索引（随时点击查阅）

| 序号 | 新概念 | 一句话剧透 | 专项教程 |
| --- | --- | --- | --- |
| 01 | **HTTP / REST / FastAPI 四层架构** | 手机怎么跟服务器说话？后厨代码怎么分层不乱？ | [点击学习](docs/tutorial/concepts/01-http-rest-fastapi.md) |
| 02 | **PostgreSQL / SQLAlchemy / Alembic** | 企业级云端大账本、JSONB 与数据库版本迁移 | [点击学习](docs/tutorial/concepts/02-postgresql-sqlalchemy-alembic.md) |
| 03 | **JWT 双 Token 认证与安全加密** | 游乐园防伪手章、Refresh 轮换与防盗号重放吊销 | [点击学习](docs/tutorial/concepts/03-jwt-refresh-token.md) |
| 04 | **微信 OAuth2 与手机短信登录** | 60s 防刷冷却、5 次防爆破、多端统一身份表 | [点击学习](docs/tutorial/concepts/04-oauth2-sms-login.md) |
| 05 | **Redis 与 ZSET 滑动窗口限流** | 跨实例公用白板，防止黑客把你的大模型额度刷爆 | [点击学习](docs/tutorial/concepts/05-redis-rate-limit.md) |
| 06 | **AI Agent / ReAct / Function Calling** | 让大模型长出「手脚」，查库零幻觉并直接写数据库 | [点击学习](docs/tutorial/concepts/06-ai-agent-function-calling.md) |
| 07 | **SSE 流式输出与 ReadableStream** | 像传送带一样实时吐进度和文字，告别 6 秒干等 | [点击学习](docs/tutorial/concepts/07-sse-streaming.md) |
| 08 | **Agent Eval 评测与并发压测** | 30 道标准考卷测准确率，20 并发测 QPS 与 P99 | [点击学习](docs/tutorial/concepts/08-agent-eval-load-test.md) |
| 09 | **React 18 / TS / Vite 路由分包** | 搭前端积木，把首屏主包从 626 KB 瘦身到 107 KB | [点击学习](docs/tutorial/concepts/09-react-vite-code-splitting.md) |
| 10 | **Capacitor / Android APK / GCS 瘦身** | 网页变安卓 App，私有云代理把 APK 砍掉 78.4% | [点击学习](docs/tutorial/concepts/10-capacitor-android-apk.md) |
| 11 | **Docker / Cloud Run / VPC / Secret Manager** | 容器集装箱、免运维云端部署、内网数据库与密钥箱 | [点击学习](docs/tutorial/concepts/11-docker-cloudrun-secretmanager.md) |
| 12 | **Git 与 GitHub Actions CI/CD** | 代码时光机与每次 push 自动跑测试的云端机器人 | [点击学习](docs/tutorial/concepts/12-github-actions-cicd.md) |

---

## 第 0 章：先把全局地图看懂（5 分钟建立上帝视角）

VelaFit 是一个**「吃 + 练」智能健康管理 App**：用户既可以手动/拍照记饮食、跟着 1,324 个动作库练力量，也可以直接对 **VelaFit AI 教练** 说一句话——它会自动听懂你的目标、查食物库算精准热量、记体重喝水、甚至排好一周 7 天训练课表并直接同步到首页。

整个系统由 **两大仓库** 组成：
1. **主仓库 `VelaFit`（`Xs-Answers/velafit-health`）**：包含前端 18 屏界面、Android 原生工程、完整后端代码与所有设计/技术文档，核心目录在 `design/velafit-app-live-app/`。
2. **独立服务端仓库 `velafit-server`（`Xs-Answers/velafit-server`）**：只抽离了后端代码、食物营养库（1,780 条）和 Docker 配置，专门用于秒速部署到 Google Cloud。

```mermaid
flowchart TB
    Phone["📱 手机 App (React + Capacitor)\n36.31 MB 瘦身版 APK"] -->|HTTPS + Bearer JWT| CR["☁️ Google Cloud Run\nFastAPI 异步四层后端"]
    Web["💻 浏览器数据看板\n/dashboard?token=..."] -->|HTTPS| CR
    CR -->|VPC 内网 10.16.0.3| PG[("🐘 Cloud SQL\nPostgreSQL 16 (10张表)")]
    CR -->|TLS rediss://| RD[("⚡ Upstash Redis\n验证码 + 滑动窗口限流")]
    CR -->|ADC 内部认证| GCS[("🗂️ 私有 GCS 桶\n2,648 动作素材")]
    CR -->|Function Calling| Qwen["🧠 DashScope Qwen-Plus / VL"]
```

---

## 第 1 章：在自己电脑上把项目跑起来（零基础实操第一步）

学习任何项目，**第一步永远不是死啃源码，而是先让它在本地跑起来！**

### 1.1 启动后端（FastAPI）
这里你会遇到第一个核心概念：[HTTP、RESTful API 与 FastAPI 异步四层架构](docs/tutorial/concepts/01-http-rest-fastapi.md)。

打开终端，依次执行：
```powershell
cd design/velafit-app-live-app
pip install -r backend/requirements.txt      # 安装后端所有 Python 依赖
cd backend
python -m alembic upgrade head               # 自动建好全部 10 张数据库表
cd ..
pnpm dev:fastapi                             # 启动后端 → http://127.0.0.1:8787
```
打开浏览器访问 `http://127.0.0.1:8787/docs`，你会看到 FastAPI 自动生成的交互式接口文档（Swagger UI），可以像点按钮一样测试每一个接口！

### 1.2 启动前端（React + Vite）
新开一个终端窗口：
```powershell
cd design/velafit-app-live-app
pnpm install                                 # 安装前端依赖
pnpm dev                                     # 启动前端 → http://127.0.0.1:5274
```
访问 `http://127.0.0.1:5274` 就能看到完整的 VelaFit 手机界面；访问 `http://127.0.0.1:5274/agent` 就能直接和 VelaFit AI 教练聊天！

---

## 第 2 章：读懂企业级后端与 10 张数据库表

后端代码全部位于 `design/velafit-app-live-app/backend/app/`。请按 **「从门到库」** 的顺序阅读，一次只看 1 个文件：

1. **大门口**：`backend/app/main.py` — 注册 CORS、挂载 `X-Request-ID` 日志中间件、装配 4 组路由。
2. **数据安检门**：`backend/app/schemas/dto.py` — Pydantic v2 校验前端传来的 JSON 参数。
3. **企业级数据库与迁移**：先阅读概念卡片 [PostgreSQL、SQLAlchemy 2.0 Async 与 Alembic 迁移](docs/tutorial/concepts/02-postgresql-sqlalchemy-alembic.md)，再打开：
   - `backend/app/core/database.py`（理解如何本地用 SQLite、线上自动切 PostgreSQL 连接池）
   - `backend/app/models/entities.py`（看清 10 张规范化表如何全部通过 `user_id` 外键严格隔离每个用户）
   - `backend/app/repositories/velafit_repo.py`（看所有增删改查怎么封装在 Repository 层）
   - `backend/app/routers/core_api.py`（重点看 `PUT /api/state` 如何做**增量 Upsert**，避免全删全插锁表）

**✅ 本章小练习**：用 `python -m alembic current` 查看当前数据库迁移版本号，并打开 `backend/alembic/versions/0001_initial_schema.py` 对照 10 张表结构。

---

## 第 3 章：彻底吃透用户登录、JWT、短信与限流

做多用户软件，最核心的问题是：**「怎么确认你是你？」「怎么防止别人偷你号？」「怎么防止黑客刷爆你的服务器？」**

按下面 3 个概念逐个击破：
1. 先看 [JWT 双 Token 登录（Access + Refresh 轮换与重放吊销）](docs/tutorial/concepts/03-jwt-refresh-token.md)，然后读 `backend/app/core/security.py` 和 `backend/app/services/auth_service.py`。
2. 再看 [微信 OAuth2 授权登录与手机短信验证码登录](docs/tutorial/concepts/04-oauth2-sms-login.md)，然后读 `backend/app/services/sms_service.py` 和 `backend/app/services/wechat_client.py`。
   - 重点理解 `user_oauth_identities` 身份映射表：为什么一个 `user_id` 能同时支持手机号、微信、密码、游客无缝转正？
3. 最后看 [Redis 内存数据库与 ZSET 滑动窗口限流](docs/tutorial/concepts/05-redis-rate-limit.md)，然后读 `backend/app/core/redis.py` 和 `backend/app/routers/deps.py`。
   - 重点理解为什么 Cloud Run 多实例必须接入云端 **Upstash Redis**，以及 `ZREMRANGEBYSCORE + ZCARD + ZADD` 如何杜绝边界突刺。

**✅ 本章小练习**：在 `http://127.0.0.1:8787/docs` 里连续两次调用 `/api/v1/auth/sms/send` 传同一个手机号，亲眼观察第二次触发 `429 Too Many Requests` 的 60 秒防刷冷却！

---

## 第 4 章：深入 VelaFit Coach Agent（先锐评，再看重构）

这一章是投递 **AI 应用工程师 / Agent 后端** 面试时的绝对王牌。先讲结论：**旧版不是真正可靠的 Agent 架构，而是一个「一文件全包」的 Prompt + Function-Calling Demo。** 面试时不要吹旧版「企业级」，要能说清它为什么危险、你怎么改。

### 4.1 旧架构的问题（1,668 行的教训）

- **失败会重放写入**：云端模型已经调用 `log_meal` 写库，随后网络异常会被 `except Exception` 接住并执行本地 NLU fallback，同一轮再记一次餐。这是最致命的 P0。
- **工具参数没校验**：模型给的 JSON 直接进 `if/elif` 和 `int()/float()`，非法参数会抛异常，连带触发上面的重复写入。
- **没有请求幂等**：用户流式请求断了、客户端重试、双击发送，都可能让同一餐落两遍；旧接口甚至没有 `requestId`。
- **契约三处漂移**：手写 `OPENAI_TOOLS`、System Prompt、业务分支各写一套；文档说 7/9/10 个工具，代码其实有 11 个。
- **「生成计划预览」偷偷写库**：`save_immediately=false` 也会插入 inactive 计划；所谓离线兜底、SSE 流式、聊天和流式接口分别是复制出来的第二套实现。
- 详细逐条锐评、证据与新架构图见 [AGENT-ARCHITECTURE-REDESIGN.md](design/velafit-app-live-app/docs/AGENT-ARCHITECTURE-REDESIGN.md)。

### 4.2 新架构：单一运行时 + 单一工具写入口

按这个顺序读，一次只看一层：
1. `backend/app/agent/contracts.py`：`AgentTurnRequest` / `TurnState` / `ToolOutcome` / `TurnEvent`。先看数据结构，不看模型。
2. `backend/app/agent/schemas.py`：11 个工具的 Pydantic 入参；`OPENAI_TOOLS` 和 strict schema 都由它自动生成，**单一契约源**。
3. `backend/app/agent/tool_executor.py`：校验 → 同轮相同写调用去重 → handler → action/patch。未知工具和非法参数只会得到 `ok=false`，绝不进入业务 handler。
4. `backend/app/agent/runtime.py`：唯一一轮执行器 `AgentRuntime.run()`。`chat` 与 `chat_stream` 都走它；`AgentService` 只剩兼容 facade 和 SSE adapter。
5. `backend/app/agent/context.py`：实时上下文与 7~60 天趋势清洗；`memory.py`：问句/否定/假设不写长期记忆；`vision.py`：只把图片转成食材 `items`。
6. `backend/app/agent/provider.py` 只负责一次 `/chat/completions`；`fallback.py` 的本地 NLU **共享同一个 ToolExecutor**，不再有第二套写库代码。
7. `backend/app/services/nutrition_service.py` 与 `exercise_service.py` 仍是食物的确定性算热量、动作库与课表生成器，Agent 只编排它们。

### 4.3 一轮请求的关键不变量

- **幂等**：请求携带 `requestId`（前端 `api.ts` 自动生成，并在流式失败时用同一 id 回退到非流式接口）；服务端 `agent_turns(user_id, request_id)` 唯一，重试回放结果，同一 id 换内容返回 409。迁移见 `backend/alembic/versions/0003_agent_turn_ledger.py`。
- **失败时不重放写操作**：`LLMProviderError` 发生时，若已经尝试过写工具，就只用 `summarize_actions()` 回显已成功写入的结果；只有从未尝试写入才允许本地 fallback。
- **计划预览只读**：`generate_workout_plan` 默认只生成预览，`save_immediately=true` 才写库并激活。
- **边界清晰**：所有写操作经过 `ToolExecutor`；数据库异常不吞，整轮回滚；完成 assistant message 后才一次 commit。
- **手机本地对话记录**：Agent 页按当前账号把最近 16 个会话（每会话最多 80 条）存入 `localStorage` 的 `velafit_agent_local_history_v1`；重新打开页面或离线仍能看到，历史抽屉优先展示本机记录。图片超过约 24KB 字符上限时只保留文字与动作卡片；切换账号按 user id 隔离，不会串记录。
- **测试证据**：`backend/tests/test_agent_runtime_v2.py` 覆盖幂等、去重、写后失败不重放、参数校验、预览不落库、记忆否定和 SSE 同一引擎。

### 4.4 SSE 的诚实边界

前端仍消费 `status → tool → delta → done`（错误时还有 `error`），但请如实理解：**这是进度事件流 + 最终结果分片，不是 token 级真流式**。旧版等完整回复后再 `sleep` 分片；新版用队列实时发进度和 tool 事件、统一 runtime，并把「真 token streaming」列为未完成项（需要 provider 的 `stream=true` 增量解析与 tool_call 聚合），不要在面试里过度宣称。

**✅ 本章小练习**：沿着 `AgentService.chat()` → `AgentRuntime.run()` → `ToolExecutor.execute()` 画一张调用图，再打开 `test_agent_runtime_v2.py`，找出「写后 provider 失败」时为什么不会重复记餐。

---

## 第 5 章：用数据说话——自动化测试、Agent Eval 与并发压测

初级程序员写完功能觉得「能跑就行」；高级工程师靠**测试集和压测数据**证明系统靠谱。

先精读 [Agent Eval 自动化评测与并发压测（QPS / P50 / P95 / P99）](docs/tutorial/concepts/08-agent-eval-load-test.md)，然后亲手在终端跑一遍这 3 条命令：

```powershell
cd design/velafit-app-live-app

# 1. 运行全部后端测试（企业级集成 + Agent 运行时回归，当前 32 项）
python -m pytest backend/tests -q

# 2. 运行 30 条 6 场景 Agent 自动化评测（验证 100% 路由准确率 & 100% 热量零幻觉）
python -m backend.evals.agent_eval --mode local

# 3. 对线上 Cloud Run 跑 20 并发压测（实测 QPS / P50 / P95 / P99）
python -m backend.evals.load_test --base-url https://velafit-api-835458249533.asia-east1.run.app --concurrency 20 --requests 80
```

查看已沉淀的正式报告：
- [AGENT-EVAL-REPORT.md](design/velafit-app-live-app/docs/AGENT-EVAL-REPORT.md)
- [LOAD-TEST-REPORT.md](design/velafit-app-live-app/docs/LOAD-TEST-REPORT.md)

---

## 第 6 章：前端 18 屏与 Android 瘦身 APK 构建

1. 先精读 [React 18、TypeScript、Vite 构建与路由分包瘦身](docs/tutorial/concepts/09-react-vite-code-splitting.md)，再重点读：
   - `src/App.tsx` 与 `vite.config.ts`（看 `React.lazy` 和 `manualChunks` 如何把首屏主包从 **626 KB 压到 106.97 KB**）
   - `src/lib/store.ts`（看 `TODAY_DATE` 真实系统日期同步与 `useSyncExternalStore`）
   - `src/pages/Home.tsx`（首页能量环 + 常驻 AI 教练入口胶囊）
   - `src/pages/Agent.tsx`（Keep 风格对话页 + SSE 流式渲染 + 一键应用课表卡）
2. 再精读 [Capacitor、Android APK 打包与私有 GCS 素材瘦身](docs/tutorial/concepts/10-capacitor-android-apk.md)，理解我们如何把 131 MB 动作 GIF 传到私有 GCS 桶，经 Cloud Run `/api/v1/media/*` 代理分发，把 APK 从 **167.94 MB 瘦身到 36.31 MB（-78.4%）**。

---

## 第 7 章：云原生部署、实时数据看板与 CI/CD

1. 精读 [Docker 容器化、Google Cloud Run、VPC 私有网络与 Secret Manager](docs/tutorial/concepts/11-docker-cloudrun-secretmanager.md)。
   - 重点理解：为什么 Cloud SQL 必须走 Private IP（`10.16.0.3`）、所有 6 把敏感密钥为何全部托管在 Secret Manager、以及 `backend/app/routers/dashboard.py` 如何渲染带 `DASHBOARD_TOKEN` 保护的实时云端数据看板。
2. 精读 [Git 版本控制与 GitHub Actions CI/CD 自动化流水线](docs/tutorial/concepts/12-github-actions-cicd.md)。
   - 打开 `.github/workflows/ci-backend.yml`，看每次 `git push` 如何自动在 Ubuntu 上 17 秒跑完 `alembic + pytest + 30 条 Eval`。

---

## 第 8 章：学完后的简历与面试验收清单

当你把上面 7 章和 12 张概念卡片全部过完，试着用自己的话回答下面 5 个面试必考题（每个都能流畅讲出 2 分钟，你就可以直接去投递面试了）：

1. **项目亮点总述**：用 1 分钟讲清楚 VelaFit 的前后端、数据库、Redis、AI Agent 与 GCP 云原生架构（参考 [PRODUCTION-DELIVERY-SUMMARY.md](design/velafit-app-live-app/docs/PRODUCTION-DELIVERY-SUMMARY.md)）。
2. **AI 抗幻觉**：怎么防止大模型算错热量和编造动作 ID？怎么量化评估 Agent 效果？（参考概念 06 & 08）
3. **高并发与安全**：Cloud Run 多实例下短信验证码和限流怎么共享？JWT 怎么防止被盗用重放？（参考概念 03、04、05）
4. **数据库优化**：为什么把 `PUT /api/state` 从全删全插改成增量 Upsert？为什么给 `(user_id, record_date)` 建联合索引？（参考概念 02）
5. **性能优化实绩**：前端首包怎么从 626 KB 降到 107 KB？APK 怎么在禁止公开存储桶的企业策略下从 168 MB 瘦身到 36 MB？（参考概念 09 & 10）
