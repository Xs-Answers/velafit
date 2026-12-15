# VelaFit · 吃与练 — 项目架构、云端服务器与维护总览（DeepSeek 维护速查手册）

> **用途说明**：本文档放在仓库根目录，汇总了 **VelaFit 前端、FastAPI 后端、SOTA Agent（P0/P1/P2）、数据库结构及 Google Cloud Run 云端服务器部署** 的完整上下文。使用 DeepSeek 或任意 AI 助手维护本项目时，直接将本文件作为上下文提供即可快速定位代码、避免破坏既有设计规范并完成部署。

---

## 一、项目定位与核心技术栈

**VelaFit · 吃与练** 是一款面向中文用户的免费一体化 **饮食记录 + 运动训练 + AI 教练** 移动优先应用（支持 Web 与 Capacitor Android APK）。

| 层级 | 技术栈 | 核心目录 |
| :--- | :--- | :--- |
| **前端 Web / APK** | React 18.3 + Vite 5.4 + TypeScript 5.6 + React Router 6 + Framer Motion 15 + Lucide React + Canvas Confetti + Capacitor 9 | `design/velafit-app-live-app/src/` |
| **后端 API & Agent** | Python 3.12 + FastAPI + SQLAlchemy 2.0 Async + Pydantic v2 + Alembic + Uvicorn | `design/velafit-app-live-app/backend/` |
| **数据库与缓存** | 生产：PostgreSQL 16 (`asyncpg`) + Redis 7；本地开发：SQLite (`aiosqlite`) | `backend/app/models/entities.py` |
| **大模型与视觉** | 阿里云百炼 DashScope（OpenAI 兼容）：`qwen-plus`（对话与工具调用）+ `qwen3-vl-plus`（餐食视觉识别） | `backend/app/services/agent_service.py` |
| **MCP 协议服务** | 标准 JSON-RPC 2.0 stdio MCP Server（零额外依赖） | `backend/mcp_server.py` |
| **云端托管** | Google Cloud Run（`asia-east1`）+ Cloud Build + Artifact Registry | `design/velafit-app-live-app/Dockerfile` |

---

## 二、核心目录导航

```text
VelaFit/
├── PROJECT-AND-SERVER-OVERVIEW.md         # ← 本文件（根目录总览）
├── docs/
│   ├── SPARKYFITNESS-DB-EXTRACTION.md     # SparkyFitness 数据库提取与 PostgreSQL 16 迁移 DDL
│   ├── AGENT-SOTA-EVAL-REPORT.md          # 1,000 人 × 60 天脏数据压测 & Qwen 实测报告
│   └── velafit-app-live-app/                 # 历史架构与功能设计文档
└── design/velafit-app-live-app/              # ★ 主工程目录（前后端均在此）
    ├── Dockerfile                         # Cloud Run / Docker Compose 生产镜像
    ├── .dockerignore                      # 已排除 *.db / .env / public/media / android
    ├── docker-compose.yml                 # 自托管 PostgreSQL + Redis + API + Caddy 编排
    ├── vite.config.ts                     # Vite 配置（端口 5274，/api 代理 8787，vendor 分包）
    ├── public/
    │   ├── assets/                        # studio-workout.jpg、studio-nutrition.jpg 等 3D 工作室插画
    │   └── data/foods.json                # 1,780 条中文食物每 100g 确定性营养库
    ├── src/
    │   ├── App.tsx                        # 路由表 + <MotionConfig reducedMotion="user">
    │   ├── styles/                        # tokens.css / app.css / components.css / liquid-glass.css
    │   ├── components/
    │   │   ├── MotionUI.tsx               # AnimatedNumber / SegmentedControl / MotionCard / AiOrbMark / Confetti
    │   │   └── index.tsx                  # Statusbar / Tabbar（左下气泡：首页·AI·饮食·运动）
    │   ├── lib/                           # api.ts / store.ts / auth.ts / native.ts / exercises.ts
    │   └── pages/                         # Home / Agent / Nutrition / Workout / Session / Me / Scan / Insights ...
    └── backend/
        ├── app/
        │   ├── main.py                    # FastAPI 入口，lifespan 自动 init_db_schema()
        │   ├── core/                      # config.py / database.py / redis.py / security.py
        │   ├── models/entities.py         # User / UserProfile / MealRecord / MealItem / DailyMetric / WorkoutPlan / WorkoutLog / AgentSession / AgentMessage / UserMemory / UserGoalHistory / ExternalDataProvider
        │   ├── repositories/velafit_repo.py  # 异步仓储层（含 UserMemory CRUD 与长周期范围查询）
        │   ├── routers/                   # agent.py / auth.py / core_api.py / dashboard.py
        │   ├── schemas/dto.py             # Pydantic 请求/响应模型（AgentChatRequest 支持 image）
        │   └── services/agent_service.py  # SOTA Agent 核心（10 Tools + 多轮/长期记忆 + 视觉 + P1 趋势/护栏）
        ├── mcp_server.py                  # P2 标准 MCP Server（暴露 10 个确定性工具）
        └── evals/run_1000users_eval.py    # 1,000 人 × 60 天脏数据 + Qwen 实测脚本
```

---

## 三、前端美学与交互规范（维护防回归红线）

维护前端时请严格遵守以下已定型规范：

1. **主导航结构**：
   - 左下角浮动气泡展开固定为 4 项：**首页 (`/`) · AI (`/agent`) · 饮食 (`/nutrition`) · 运动 (`/workout`)**。
   - **设置 (`/me`)** 固定放在 **首页顶栏右上角齿轮图标**，设置页顶部带返回按钮、不渲染底部 Tabbar。
2. **极简降噪（Studio Minimalism）**：
   - 浅色瓷白底 `#F7F8FA` / 暗色曜石底 `#0B0F19`，严禁重新加回 24×24 网格底纹或高频脉冲背景。
   - **不要**在首页或饮食页重新添加「AI 实时建议横幅」——AI 交互统一收敛在 `/agent` 独立页。
   - 所有分段切换控件统一使用 `MotionUI.tsx` 的 `<SegmentedControl>`，**严禁**写死 `background: '#fff'` 导致暗色模式白底白字。
   - 图标统一使用 `lucide-react`，避免散落原生 Emoji。
3. **饮食页 (`/nutrition`)**：
   - 早餐 / 午餐 / 晚餐 / 加餐卡片 **默认折叠**；折叠态左侧显示 **餐次名 + 紧跟其后的 26×26 缩略图**，右侧仅显示 **总热量 `xxx kcal` + 展开箭头**；点击平滑展开明细。
4. **运动页 (`/workout`，参考 SparkyFitness)**：
   - 顶部 `运动 / 计划` 分段切换 + 2×2 核心 KPI 网格（本周消耗、运动时长、平均心率、本周打卡）+ 今日预设例程快速启动卡 + 单张合并的周/月消耗趋势柱状图 + 紧凑运动记录列表。

---

## 四、SOTA Agent 架构（P0 + P1 + P2）与铁律

核心实现位于 `design/velafit-app-live-app/backend/app/services/agent_service.py`：

1. **抗幻觉确定性铁律**：
   - 大模型 **严禁心算热量**，所有食物热量与宏量必须调用 `search_food_nutrition` / `log_meal` 查本地 1,780 条食物库计算；运动消耗按 `MET_TABLE` 确定性计算。
   - **全中文铁律**：所有回复（含异常拦截、安全护栏提醒、错误提示）强制使用 **简体中文**，严禁切换英文。
2. **10 个确定性 Agent Tools**：
   - `get_user_context`、`search_food_nutrition`、`log_meal`、`update_meal`（更正已记录餐次）、`log_daily_metrics`、`log_workout`、`search_exercises`、`generate_workout_plan`、`save_user_memory`（P0）、`get_progress_analytics`（P1）。
3. **P0 · 持久化长期记忆 & 多模态发图**：
   - `user_memories` 表持久化用户的伤病禁忌、过敏忌口、器械条件与长期偏好；对话前置自动提取 + Agent 主动写入，并自动注入每轮 `System Prompt`。
   - 提供 `GET /api/agent/memories`、`DELETE /api/agent/memories/{memory_id}`。
   - 会话记忆：每次读取最近 30 条消息中的最新 20 条传给模型，历史 assistant 消息会附带 `[历史操作摘要]`（已记/已更正餐次、菜名、食材克数与热量），同时上下文注入当日 `todayMeals` 明细，保证「这是牛肉」等指代能被理解和更正。
   - `/agent` 支持「图片 + 文字」多模态输入：后端调用 `qwen3-vl-plus` 识别食材与克数 → 查本地食物库落库 → 返回 `MEAL_LOGGED` 卡片与后续营养点评/下一餐/训练建议；识别错误时调用 `update_meal` 覆盖原餐次并返回 `MEAL_UPDATED` 卡片（含原记录对比）。
4. **P1 · 长周期趋势分析、脏数据自动清洗与安全护栏**：
   - `get_progress_analytics(days=7~60)` 自动剔除并报告异常体重（`<30` 或 `>220kg` 或单日突变 `>8kg`）、负热量/极端高热/极端低卡日（`<800kcal`）、异常运动时长（`<=0` 或 `>360min`）与步数/睡眠异常。
   - `generate_workout_plan` 自动读取用户 `injury` 长期记忆，过滤膝/腰/肩/腕高危动作。
   - `log_daily_metrics` / `log_workout` 对手误极端值（如 `680kg`、`600分钟`）直接护栏拦截。
5. **P2 · VelaFit MCP Server**：
   - `python backend/mcp_server.py` 通过标准 JSON-RPC 2.0 stdio 暴露上述全部 10 个工具，可供外部 AI 客户端直接接入。

---

## 五、云端服务器部署与运维信息（Google Cloud Run）

| 配置项 | 当前线上值 |
| :--- | :--- |
| **云平台 / 项目 ID** | Google Cloud Platform (`velafit-fitness`) |
| **托管服务** | Cloud Run · `velafit-api`（旧 `velafit-api` 可按需保留过渡或下线） |
| **部署区域** | `asia-east1` |
| **线上 HTTPS 地址** | `https://velafit-api-835458249533.asia-east1.run.app` |
| **当前线上 Revision** | `velafit-api-00001-pkn`（100% 流量，已含 DeepSeek Strict FC / Reasoner + P0/P1/P2 + 简体中文铁律） |
| **健康检查接口** | `GET https://velafit-api-835458249533.asia-east1.run.app/api/v1/health` |
| **源码部署目录** | `design/velafit-app-live-app`（依据 `Dockerfile` 与 `.dockerignore` 构建） |
| **已配置线上环境变量名** | `DATABASE_URL`, `REDIS_URL`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`, `OPENAI_VISION_MODEL`, `AI_PROVIDER`, `AI_MODEL`, `JWT_SECRET`, `DASHBOARD_TOKEN`, `REQUIRE_AUTH`, `WEB_CONCURRENCY`, `GOOGLE_CLOUD_PROJECT`, `VERTEX_LOCATION`, `USER_MEDIA_BUCKET`, `FIRESTORE_ENABLED` |

> **安全提示**：切勿将任何明文 API Key、数据库密码或 `JWT_SECRET` 写入代码或文档；线上密钥全部通过 Cloud Run 环境变量 / Secret Manager 管理，本地密钥仅保留在 `.gitignore` 忽略的 `backend/.env` 中。

### 常用云端运维命令（PowerShell / Bash）

```powershell
# 1. 一键重新构建并部署后端到 Cloud Run（自动保留已有线上环境变量）
cd design\velafit-app-live-app
gcloud run deploy velafit-api --source . --region asia-east1 --allow-unauthenticated --quiet

# 2. 查看线上实时错误/访问日志
gcloud run services logs read velafit-api --region asia-east1 --limit 50

# 3. 更新单个环境变量（例如切换 DeepSeek 或轮换 Qwen Key）
gcloud run services update velafit-api --region asia-east1 --update-env-vars "DEEPSEEK_API_KEY=<Key>,DEEPSEEK_MODEL=deepseek-chat"

# 4. 验证线上健康状态
curl https://velafit-api-835458249533.asia-east1.run.app/api/v1/health
```

---

## 六、本地开发、构建与压测命令

```powershell
# 进入主工程目录
cd design\velafit-app-live-app

# 1. 启动前端开发服务器（http://127.0.0.1:5274，自动代理 /api -> 8787）
pnpm dev

# 2. 前端类型检查与生产构建
pnpm run build

# 3. 启动本地 FastAPI 后端（http://127.0.0.1:8787；pnpm dev:api / pnpm dev:fastapi 等价）
python -m pip install -r backend/requirements.txt
pnpm dev:api
# 旧版 Node 后端保留在 server/index.mjs，用 pnpm dev:node-api 启动（默认端口 8788，不要与 8787 混用）

# 4. 测试与本地 Agent 评测
python -m pytest backend/tests -q
python -m backend.evals.agent_eval --mode local

# 5. 启动 P2 MCP Server（stdio，Windows / Linux 均可）
python backend/mcp_server.py

# 6. 运行 1,000 人 × 60 天脏数据压测 & Qwen 真实 API 评测
python -u backend/evals/run_1000users_eval.py
```

---

## 七、给 DeepSeek 的开场维护提示词（可直接复制）

> 你现在负责维护我的全栈项目 **VelaFit · 吃与练**（路径 `design/velafit-app-live-app`）。请先阅读根目录的 `PROJECT-AND-SERVER-OVERVIEW.md` 了解前后端架构、SparkyFitness 风格 UI 规范、SOTA Agent（P0 长期记忆/多模态 + P1 趋势清洗/安全护栏 + P2 MCP）以及 GCP Cloud Run（`velafit-api`, `asia-east1`）部署方式。  
> 修改代码时请务必遵守：① 严禁让 LLM 心算热量；② Agent 回复严格使用简体中文；③ 前端遵循极简双主题与左下 4 项气泡规范；④ 改动后用 `pnpm run build` 或后端单测验证，切勿泄露任何 `.env` 密钥。
