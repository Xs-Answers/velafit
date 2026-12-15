# VelaFit · 吃与练

把 iOS 上的 **VelaFit**（`com.ziheng.velafit` 1.3.1）重做成 Android / Web 应用，并把饮食记录、运动训练与 AI 教练合成一条完整链路。原 App 的会员与付费墙已全部移除，全部功能免费。

主工程在 [`design/velafit-app-live-app/`](design/velafit-app-live-app/)，设计稿在 [`design/velafit-app-live/`](design/velafit-app-live/)。

## 技术栈

- **前端**：React 18.3 + Vite 5.4 + TypeScript 5.6 + React Router 6 + framer-motion 15 + lucide-react；Capacitor 9 出 Android。
- **后端**：Python 3.12+ / FastAPI + SQLAlchemy 2.0 Async + Pydantic v2 + Alembic；本地 SQLite，生产 PostgreSQL 16 + Redis 7（可选，内存限流兜底）。
- **AI**：OpenAI 兼容接口（默认 DashScope `qwen-plus` 对话/工具调用、`qwen3-vl-plus` 餐食识别）；无 Key 时走本地确定性规则兜底。
- **部署**：`Dockerfile` + Docker Compose；线上跑在 Google Cloud Run（`asia-east1`，服务名 `velafit-api`）。

## 现在能做什么

**饮食**
- 1,780 条中文食物营养库（`public/data/foods.json`），按克数确定性计算热量与三大营养素。
- 拍照 / 一句话记录：Agent 解析食物与克数 → 查本地库 → 落库为早餐/午餐/晚餐/加餐。
- 饮食日历、按日餐次增删改、Plog 卡片与 AI 锐评。
- 食物搜索同时支持后端 `/api/foods?q=` 与本地包内 `foods.json` 离线兜底。

**运动**
- 1,324 个动作（中文名、分步说明、180×180 演示素材，素材用脚本本地化后不进 git）。
- 17 屏界面（首页、饮食、拍照、运动、训练中/休息/完成、动作详情、动作库、洞察、设置、饮食日历、计划编辑、引导四步）+ AI 教练页 `/agent`，共 18 条路由。
- 训练计划生成与手动编辑、训练日志、周/月视图。
- 本地存储 + FastAPI `/api/state` 同步；无后端时继续用 localStorage。

**AI 教练 Agent（`backend/app/agent/`，兼容入口 `services/agent_service.py`）**
- 11 个确定性工具：用户上下文、食物营养查询、记餐、更正餐次、记日常指标、记运动、动作搜索、生成训练计划、长期记忆、长周期趋势分析、每日目标更新；Pydantic 单一契约自动生成工具 schema。
- 分层运行时：`AgentRuntime` 统一 chat / SSE，`ToolExecutor` 是唯一写入口；发生模型失败时，只要尝试过写入就绝不重放本地 fallback。
- 请求幂等：`requestId` + `agent_turns` 回执（Alembic 0003），同 id 同内容回放，换内容返回 409；同轮相同写调用自动去重。
- 对话记录：Agent 页面按账号将最近会话保存在手机 `localStorage`，离线/重开仍可查看；历史抽屉优先读本机记录，再与服务端会话去重合并。
- 记忆系统：最近多轮会话 + 历史操作摘要 + 当日 meals/workouts + 长期记忆（伤病、过敏、忌口、器械、偏好）；规则兜底过滤问句/否定/假设，已有记忆不被自动覆盖。
- 图片识餐 → 本地食物库确定性算热量/营养 → 自动入库 → 生成营养点评、热量/蛋白缺口与后续行动建议；用户说「这是牛肉」这类纠正时通过 `update_meal` 更正原餐次并保留更正前后对比。
- 数据护栏：参数 schema 校验拦截异常体重/热量/运动时长等脏数据；计划预览只读，按伤病记忆过滤高危动作。
- SSE 为真实进度事件流 + 最终结果分片（不冒充 token 级流式）；MCP stdio Server（`backend/mcp_server.py`）复用同一批工具定义。
- 架构锐评与重构细节：[AGENT-ARCHITECTURE-REDESIGN.md](design/velafit-app-live-app/docs/AGENT-ARCHITECTURE-REDESIGN.md)。

**账号与同步**
- JWT 双 Token（access + refresh 轮换）、游客、账号密码、微信 OAuth（可 mock）、手机验证码（可 mock）。
- 多端用户隔离、限流（Redis ZSET 滑动窗口，无 Redis 时内存兜底）。

## 目录

```
design/velafit-app-live/           # 设计包（17 屏静态 HTML + tokens/css）
design/velafit-app-live-app/       # ★ 主工程
  src/                          # React 前端（18 条路由，一屏一文件）
  backend/                      # FastAPI 后端（生产使用）
    app/                        # main / routers / services / models / repositories / core
    alembic/                    # 数据库迁移
    evals/                      # Agent 评测与压测脚本
    tests/                      # pytest 测试
    mcp_server.py               # MCP stdio Server
  server/                       # 旧版 Node 后端（保留，独立端口 8788）
  public/data/                  # foods.json（跟踪）+ exercises.json（生成物，忽略）
  scripts/                      # 数据生成、APK、部署脚本
  android/                      # Capacitor 原生工程
docs/                           # 架构、评测、教程、面试资料
data/raw/                       # 食物 CSV 原始数据
PROJECT-AND-SERVER-OVERVIEW.md  # 架构、Agent、Server 运维总览
HANDOFF.md                      # 历史交接说明（部分内容为早期记录）
TUTORIAL.md                     # 零基础全栈教程
```

## 本地跑起来

后端（先装依赖，建议独立虚拟环境）：

```bash
cd design/velafit-app-live-app
python -m pip install -r backend/requirements.txt
pnpm dev:api            # FastAPI → http://127.0.0.1:8787
```

前端（另开终端）：

```bash
cd design/velafit-app-live-app
pnpm install
pnpm dev                # http://127.0.0.1:5274（/api 代理到 8787）
```

可选数据生成（动作库 JSON 与媒体不进仓库）：

```bash
node scripts/build-exercises.mjs
pnpm fetch:media
```

说明：
- 旧版 Node 后端仍在 `server/index.mjs`，用 `pnpm dev:node-api` 启动，默认端口 **8788**，不要与 FastAPI 的 8787 同时混用。
- 本地不配 `.env` 也能跑：AI 走本地规则兜底；JWT 未配置 `JWT_SECRET` 时每次进程启动随机生成（重启后旧 Token 失效），生产请通过环境变量配置。
- 后端环境变量见 `design/velafit-app-live-app/backend/.env.example`，前端构建变量见 `design/velafit-app-live-app/.env.example`（`VITE_API_BASE`、`VITE_MEDIA_CDN`）。

## 验证

```bash
cd design/velafit-app-live-app

# 前端类型检查
node_modules/.bin/tsc --noEmit -p tsconfig.json

# 后端测试（需先安装 backend/requirements.txt）
python -m pytest backend/tests -q

# 30 条 Agent 本地评测
python -m backend.evals.agent_eval --mode local

# 生产构建（tsc + vite build）
pnpm build
```

## 线上与运维

- 健康检查：`https://velafit-api-835458249533.asia-east1.run.app/api/v1/health`
- 部署与运维命令、线上环境变量名见 [`PROJECT-AND-SERVER-OVERVIEW.md`](PROJECT-AND-SERVER-OVERVIEW.md)。
- 仓库内不保存任何明文 API Key / 数据库密码 / JWT_SECRET；本地密钥放在被 gitignore 的 `.env` 文件里。

## 许可与第三方

- 本仓库代码：MIT（未附 LICENSE 前以仓库声明为准）。
- 动作库数据来自 [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset)（MIT 数据 / 素材归 Gym visual，界面保留署名，仅 180×180 分发）。
- VelaFit / Calmate / Nosh 的原始安装包与提取资源不在仓库内，也不随本仓库分发。
