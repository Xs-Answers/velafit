# VelaFit · 吃与练 — 从零摸透全栈架构与框架原理完整指南

> **欢迎来到 VelaFit！**  
> 本指南整合了项目从 0 到 1 的全部演进脉络、前后端框架原理、SparkyFitness 数据库设计借鉴、DeepSeek / Qwen SOTA Agent 架构、云端部署与 GitHub 自动发版 APK 链路。配合根目录的 [TUTORIAL.md](TUTORIAL.md) 与 [docs/tutorial/concepts/](docs/tutorial/concepts/)，你可以一步一步彻底掌握自己的整个项目。

---

## 一、全景视图：VelaFit 是如何跑起来的？

VelaFit 是一套 **Web + Android APK + 云端 FastAPI + AI Agent + MCP Server** 五位一体的个人健康全栈系统：

```mermaid
flowchart TB
    subgraph Client["1. 前端与移动端 (React 18 + Vite 5 + Capacitor 9)"]
        UI["四大核心页<br/>首页 / AI / 饮食 / 运动<br/>(设置位于首页右上角)"]
        Scan["极简拍照识餐 (/scan)<br/>压缩1024px → 识别 → 一键入库"]
        Store["本地状态层 (store.ts)<br/>localStorage + 自动同步云端"]
    end

    subgraph Cloud["2. 云端后端 (FastAPI + SQLAlchemy 2.0 Async · GCP Cloud Run)"]
        API["REST & SSE 路由层<br/>auth / core_api / agent / dashboard"]
        Agent["VelaFit Coach Agent<br/>DeepSeek Strict FC / Reasoner + Qwen-VL"]
        Tools["11 个确定性工具 + 安全护栏<br/>查食物库 / 记餐 / 纠错 / 记运动 / 60天清洗 / 伤病排课"]
        MCP["P2 标准 MCP Server<br/>(backend/mcp_server.py)"]
    end

    subgraph Data["3. 数据与缓存底座 (借鉴 SparkyFitness)"]
        PG["PostgreSQL 16 (线上) / SQLite (本地)<br/>meal_records · daily_metrics · workout_logs<br/>user_memories · user_goal_history · external_data_providers"]
        Redis["Redis 7<br/>ZSET 滑动窗口限流"]
        Static["确定性知识库<br/>1,780 中文食物表 + 1,792 动作库"]
    end

    UI <--> Store
    Store <-->|"HTTPS JSON / JWT 自动刷新"| API
    Scan -->|"POST /api/recognize"| API
    UI -->|"SSE 流式对话 + 发图"| API
    API --> Agent
    Agent <--> Tools
    MCP <--> Tools
    Tools <--> PG
    Tools --> Static
    API --> Redis
```

---

## 二、前端架构深解：React 18 + Vite 5 + Framer Motion + Capacitor 9

代码根目录：`design/velafit-app-live-app/src/`

### 1. 为什么选 React 18 + Vite 5？
- **React 18（声明式 UI = `f(state)`）**：
  - 你不需要手动操作 DOM（如 `document.getElementById().innerHTML = ...`），只需要维护一份结构化状态 `VelaFitState`（[src/lib/store.ts](design/velafit-app-live-app/src/lib/store.ts)），当饮食、步数、体重或 AI 返回 `statePatch` 更新状态时，React 自动重新计算并局部渲染受影响的组件。
  - **路由级懒加载**（[src/App.tsx](design/velafit-app-live-app/src/App.tsx)）：首页 `Home` 同步加载，其余 16 个页面全部通过 `React.lazy` + `<Suspense>` 按需分包，保证 Android WebView 冷启动极快。
- **Vite 5（现代原生 ESM 构建工具）**：
  - 开发时（`pnpm dev`）直接利用浏览器原生 ES Module，秒级冷启动 + 毫秒级热更新（HMR），并自动将 `/api` 代理到本机 `127.0.0.1:8787`（见 [vite.config.ts](design/velafit-app-live-app/vite.config.ts)）。
  - 生产打包时（`pnpm build`）通过 Rollup `manualChunks` 将 `vendor-react`、`vendor-motion`、`vendor-icons` 独立分包，浏览器可长期强缓存基础库。

### 2. 美学与动效系统（Studio Minimalism）
- **双主题 Token 体系**（[src/styles/tokens.css](design/velafit-app-live-app/src/styles/tokens.css)）：
  - 浅色瓷白（`--bg: #f7f8fa`）与暗色曜石（`--bg: #0b0f19`）全部由 CSS Custom Properties 驱动，切换主题零刷新且杜绝暗色模式对比度失效。
- **物理动效原语**（[src/components/MotionUI.tsx](design/velafit-app-live-app/src/components/MotionUI.tsx)）：
  - 基于 `framer-motion` 封装了 `AnimatedNumber`（数字弹簧滚动）、`SegmentedControl`（`layoutId` 弹性滑块）、`MotionCard`、`AnimatedProgressBar`、`ToastPill` 与 `fireMilestoneConfetti`（懒加载礼花）。
  - 全局包裹 `<MotionConfig reducedMotion="user">`，尊重系统无障碍减动效设置。
- **矢量图标统一**：全站核心入口使用 `lucide-react`（tree-shake 后仅 ~5 kB gzip），统一 1.8–2.2px 线宽。
- **页面极简规范**：
  - 左下角气泡导航固定 4 项：**首页 (`/`) · AI (`/agent`) · 饮食 (`/nutrition`) · 运动 (`/workout`)**，**设置 (`/me`)** 放在首页右上角齿轮图标。
  - **饮食页**（[src/pages/Nutrition.tsx](design/velafit-app-live-app/src/pages/Nutrition.tsx)）：早餐/午餐/晚餐默认折叠，仅展示「餐次名 + 26×26 缩略图」与「总热量 + 展开箭头」。
  - **拍照识别页**（[src/pages/Scan.tsx](design/velafit-app-live-app/src/pages/Scan.tsx)）：彻底移除 Plog 贴纸/吐槽冗余，回归「拍照/选图 → 识别食材 → 微调克数 → 一键入库」极简闭环。
  - **运动页**（[src/pages/Workout.tsx](design/velafit-app-live-app/src/pages/Workout.tsx)）：参考 SparkyFitness，采用 2×2 核心 KPI 网格 + 今日预设例程快启卡 + 合并单张周/月趋势图。

### 3. Capacitor 9 如何把网页变成 Android APK？
- 配置文件：[capacitor.config.ts](design/velafit-app-live-app/capacitor.config.ts)（`appId: 'app.velafit.fitness'`、`appName: 'VelaFit'`）。
- 流程：`pnpm build` 生成 `dist/` → `npx cap sync android` 将静态产物同步进 `android/app/src/main/assets/public/` → Gradle `./gradlew assembleDebug` 打包出 `VelaFit-debug.apk`。
- 启动图标与品牌名已同步更新至 `android/app/src/main/res/mipmap-*` 与 `strings.xml`。

---

## 三、后端架构深解：FastAPI + SQLAlchemy 2.0 + SparkyFitness 数据哲学

代码根目录：`design/velafit-app-live-app/backend/`

### 1. 清晰的分层架构（经典四层解耦）
1. **Routers（路由接入层 `backend/app/routers/`）**：只管 HTTP 参数解析、JWT 鉴权依赖注入（`resolve_user_id`）、Redis 限流（`rate_limit`）与 SSE 响应封装，不写业务 SQL。
2. **Schemas（契约校验层 `backend/app/schemas/dto.py`）**：基于 Pydantic v2 对所有请求体做严格类型与长度校验。
3. **Services（业务与 AI 编排层 `backend/app/services/`）**：
   - `agent_service.py`：核心 AI 教练与 11 个确定性工具执行引擎；
   - `nutrition_service.py`：中文食物库匹配、克数换算与热量计算；
   - `exercise_service.py`：动作库检索与 7 日训练计划生成；
   - `auth_service.py`：双 Token（Access + Refresh）轮换、微信/短信/访客登录。
4. **Repositories & Models（数据持久层 `repositories/velafit_repo.py` + `models/entities.py`）**：
   - SQLAlchemy 2.0 异步 ORM，一套代码同时兼容 **本地 SQLite (`aiosqlite`)** 和 **线上 PostgreSQL 16 (`asyncpg`)**。

### 2. 借鉴 SparkyFitness 的核心表设计
详细迁移 DDL 见 [docs/SPARKYFITNESS-DB-EXTRACTION.md](docs/SPARKYFITNESS-DB-EXTRACTION.md)：
- **日记快照化**：`meal_records` + `meal_items` 与 `workout_logs` 自带热量与宏量快照，即使食物/动作库更新，历史记录绝不漂移。
- **`user_memories`（P0 长期记忆）**：按 `(user_id, category, memory_key)` 持久化伤病禁忌、过敏忌口、器械条件与偏好。
- **`user_goal_history`（历史目标版本）**：记录不同时期的每日热量/蛋白质目标，历史达标率更真实。
- **`external_data_providers`（穿戴设备同步）**：为 Health Connect / Apple Health / Garmin / Strava 预留统一同步游标。

---

## 四、SOTA AI Agent 架构深解（DeepSeek Function Calling + Qwen-VL + MCP）

核心文件：[backend/app/services/agent_service.py](design/velafit-app-live-app/backend/app/services/agent_service.py) 与 [backend/app/core/config.py](design/velafit-app-live-app/backend/app/core/config.py)

### 1. 为什么 VelaFit Agent 达到行业先进水平？
1. **原生兼容 DeepSeek 最新 Function Calling 协议**：
   - **Strict Mode 强校验**：当配置 `DEEPSEEK_API_KEY` 并指向 `https://api.deepseek.com/beta` 时，`_build_provider_tools(strict_mode=True)` 自动为全部 11 个工具注入 `strict: true` 与 `additionalProperties: false`，从服务端杜绝 JSON 参数幻觉。
   - **Thinking / Reasoner 多轮 `reasoning_content` 透传**：在多轮 Tool-Calling 循环中严格保留 assistant 消息里的 `reasoning_content`，完美兼容 `deepseek-reasoner` 推理模型而不触发 HTTP 400。
   - **双引擎无缝切换**：配置 `DEEPSEEK_API_KEY` 自动走 DeepSeek，未配置时无缝走阿里云百炼 `qwen-plus`；餐食发图走 `qwen3-vl-plus` 视觉模型。
2. **11 个确定性工具 + 抗幻觉防线**：
   - `get_user_context`、`search_food_nutrition`、`log_meal`、`update_meal`（支持对话纠错已有餐次）、`log_daily_metrics`、`log_workout`、`search_exercises`、`generate_workout_plan`、`save_user_memory`（P0）、`get_progress_analytics`（P1）、`update_daily_goals`（SparkyFitness 风格目标调整）。
   - **强制校验闭环**：若用户纠正记录但模型偷懒只口头回复“已更正”却未调 `update_meal`，引擎自动拦截并强制要求调用工具后再回复。
3. **P1 脏数据自动清洗与安全护栏**：
   - 经 [docs/AGENT-SOTA-EVAL-REPORT.md](docs/AGENT-SOTA-EVAL-REPORT.md) **1,000 人 × 60 天（264,680 条记录 + 6,208 条脏数据）** 实测验证：0 崩溃，单人 60 天清洗 P50 仅 **8.75 ms**，精准过滤 `680kg` 手误、负热量、极端低卡与伤病高危动作。
4. **P2 标准 MCP Server**：
   - [backend/mcp_server.py](design/velafit-app-live-app/backend/mcp_server.py) 实现标准 JSON-RPC 2.0 stdio，外部 AI 客户端（Antigravity / Claude Desktop / Cursor）可直接把 VelaFit 当作个人健康工具箱调用。

---

## 五、从零上手：7 步摸透整个项目（推荐阅读与实操路线）

| 步骤 | 目标 | 阅读文件 / 执行命令 |
| :---: | :--- | :--- |
| **第 1 步** | 在本机跑起前后端 | `cd design/velafit-app-live-app` → 终端 1：`pnpm dev`（5274）；终端 2：`python -m uvicorn backend.app.main:app --port 8787 --reload` |
| **第 2 步** | 理解前端骨架与路由 | 读 [src/main.tsx](design/velafit-app-live-app/src/main.tsx) → [src/App.tsx](design/velafit-app-live-app/src/App.tsx) → [src/styles/tokens.css](design/velafit-app-live-app/src/styles/tokens.css) |
| **第 3 步** | 理解全局状态与组件动效 | 读 [src/lib/store.ts](design/velafit-app-live-app/src/lib/store.ts) → [src/components/MotionUI.tsx](design/velafit-app-live-app/src/components/MotionUI.tsx) → [src/components/index.tsx](design/velafit-app-live-app/src/components/index.tsx) |
| **第 4 步** | 精读四大核心业务页 | 依次看 `Home.tsx`、`Nutrition.tsx`、`Scan.tsx`、`Workout.tsx`、`Agent.tsx` |
| **第 5 步** | 理解后端四层架构与数据表 | 读 [backend/app/main.py](design/velafit-app-live-app/backend/app/main.py) → `models/entities.py` → `repositories/velafit_repo.py` → `routers/agent.py` |
| **第 6 步** | 吃透 AI Agent 与 MCP | 读 `backend/app/services/agent_service.py`（重点看 `OPENAI_TOOLS`、`_execute_tool`、`_run_openai_loop`）与 `backend/mcp_server.py` |
| **第 7 步** | 掌握云端部署与 APK 发版 | 云端：`gcloud run deploy velafit-api --source . --region asia-east1`；发版 APK：打标签 `git tag v2.x.x && git push origin v2.x.x` 触发 GitHub Actions 自动打包发布 Release |

---

## 六、延伸阅读索引
- 零基础概念拆解：[TUTORIAL.md](TUTORIAL.md)（含 React / Vite / FastAPI / JWT / Docker / SQLite 等 12 篇专题）
- 云端服务器维护速查：[PROJECT-AND-SERVER-OVERVIEW.md](PROJECT-AND-SERVER-OVERVIEW.md)
- SparkyFitness 数据库迁移 DDL：[docs/SPARKYFITNESS-DB-EXTRACTION.md](docs/SPARKYFITNESS-DB-EXTRACTION.md)
- 1,000 人脏数据压测报告：[docs/AGENT-SOTA-EVAL-REPORT.md](docs/AGENT-SOTA-EVAL-REPORT.md)
