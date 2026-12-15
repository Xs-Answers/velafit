# VelaFit Coach Agent & 企业级后端技术文档

> ⚠️ 本文有历史口径（如「7 个工具」）；当前实现为 11 个工具、分层 Agent 运行时。权威说明见 [AGENT-ARCHITECTURE-REDESIGN.md](AGENT-ARCHITECTURE-REDESIGN.md)。

> 版本：v2.0 · 适用范围：`design/velafit-app-live-app`（全栈工程）及独立服务端仓库 `velafit-server`（GCloud 部署专用）

---

## 一、系统概览

本次升级将 VelaFit 后端从单文件同步 SQLite 重构为**企业级异步四层架构**，并新增深度感知 App 数据的 **VelaFit Coach Agent**，完整打通以下能力：

1. **一句话三闭环（VelaFit Coach Agent）**
   - **一句话生成训练计划**：结合用户体重/目标/器械与 1,324 动作库生成 7 日分化课表，前端一键「应用到我的课表」并落库。
   - **一句话记录吃了什么**：解析自然语言餐次与口语份量（如「1碗牛肉面和2个水煮蛋」），查 1,780 条 `foods.json` 精准核算 kcal 与三大营养素（零大模型热量幻觉），事务写入 `meal_records` + `meal_items`。
   - **一句话记录当前信息与运动**：同步体重、目标体重、饮水增量、步数、睡眠、体脂、腰围以及刚完成的跑步/力量训练（按 MET × 体重 × 时长自动估算热量），实时返回 `statePatch` 更新首页与课表。
2. **企业级数据库框架（PostgreSQL 16 + SQLAlchemy 2.0 Async + Alembic + Redis）**
   - 10 张规范化表，全表通过 `user_id` 外键严格隔离每个用户数据；PostgreSQL 原生启用 `JSONB`，本地开发零配置无缝切 `sqlite+aiosqlite`。
   - Alembic 版本化数据库迁移（`0001_initial_schema`），容器启动自动 `alembic upgrade head`。
3. **JWT 双 Token 轻量登录 + 外接微信登录**
   - `Access Token`（2h 无状态 HS256 `PyJWT`）+ `Refresh Token`（30 天落库轮换，检测到旧 Token 重放自动吊销该用户全部设备会话）。
   - 微信开放平台 OAuth2（支持 Android App / Web 扫码 / 小程序），支持 `state` 防 CSRF、游客无缝绑定微信（100% 保留历史记录），并提供 `WECHAT_MOCK_ENABLED=true` 沙箱模式方便无资质阶段联调。

---

## 二、后端四层目录结构

```text
backend/
├─ alembic.ini
├─ alembic/
│  ├─ env.py
│  └─ versions/0001_initial_schema.py   # 10 张企业级规范化表迁移
├─ app/
│  ├─ main.py                           # FastAPI 入口、生命周期、X-Request-ID/耗时中间件
│  ├─ core/
│  │  ├─ config.py                      # Pydantic Settings 统一配置
│  │  ├─ database.py                    # SQLAlchemy 2.0 AsyncEngine / 连接池
│  │  ├─ redis.py                       # 异步 Redis（未配置时自动降级内存 TTL）
│  │  └─ security.py                    # PyJWT 双 Token + PBKDF2-SHA256
│  ├─ models/entities.py                # 10 张 SQLAlchemy 2.0 Mapped ORM 模型
│  ├─ schemas/dto.py                    # Pydantic v2 请求/响应 DTO
│  ├─ repositories/velafit_repo.py         # 数据访问层（按 user_id 严格隔离）
│  ├─ services/
│  │  ├─ auth_service.py                # 注册/登录/双Token轮换/登出/微信绑定
│  │  ├─ wechat_client.py               # 微信 OAuth2 客户端（含 Mock 沙箱）
│  │  ├─ nutrition_service.py           # 1,780 食物库检索 + Qwen-VL 识图 + AI 锐评
│  │  ├─ exercise_service.py            # 动作库检索 + 7 日个性化课表生成器
│  │  └─ agent_service.py               # VelaFit Coach Agent（7 工具 Function Calling + 离线 NLU）
│  └─ routers/
│     ├─ deps.py                        # Bearer JWT 解析与鉴权依赖
│     ├─ auth.py                        # /api/v1/auth/*
│     ├─ agent.py                       # /api/v1/agent/*
│     └─ core_api.py                    # /api/v1/health, foods, exercises, state, plogs, recognize, roast
└─ tests/test_enterprise_api.py         # 端到端异步测试套件
```

---

## 三、数据库表结构总览（10 张核心表）

| 表名 | 作用 | 关键约束 / 索引 |
| --- | --- | --- |
| `users` | 主账号表（UUID） | `PK(id)` |
| `user_oauth_identities` | 密码 / 游客 / 微信多端身份绑定 | `UQ(provider, identifier)`、`IX(union_id)`、`FK(user_id)` |
| `refresh_tokens` | JWT Refresh Token 轮换与吊销 | `UQ(token_hash)`、`IX(user_id, revoked_at)` |
| `user_profiles` | 身高/体重/目标/活动量/自定义目标 | `PK/FK(user_id)` |
| `meal_records` | 每餐饮食主表（含 Plog/锐评/汇总） | `UQ(user_id, record_date, meal_type)`、`IX(user_id, record_date)` |
| `meal_items` | 规范化食材明细表 | `FK(meal_record_id)` |
| `daily_metrics` | 每日步数/饮水/睡眠/体重/体脂/腰围 | `UQ(user_id, record_date)` |
| `workout_plans` | 训练计划表（支持历史与激活切换） | `IX(user_id, is_active)`、`days_json (JSONB)` |
| `workout_logs` | 训练与自由运动打卡记录 | `IX(user_id, record_date)` |
| `agent_sessions` / `agent_messages` | Agent 多轮会话与 Tool-Calling 审计日志 | `IX(user_id, updated_at)`、`IX(session_id, id)` |

---

## 四、VelaFit Coach Agent 工具清单（7 个确定性 Tools）

| 工具名 | 能力 | 落库表 |
| --- | --- | --- |
| `get_user_context` | 读取用户档案、今日摄入缺口、激活课表与近期训练 | 只读 |
| `search_food_nutrition` | 查 1,780 条食物库算精准热量与三大营养素 | 只读 |
| `log_meal` | 一句话记饮食并计算当日剩余热量 | `meal_records`, `meal_items` |
| `log_daily_metrics` | 一句话记体重/目标体重/饮水/步数/睡眠/体脂/腰围 | `daily_metrics`, `user_profiles` |
| `log_workout` | 一句话记运动（未填热量按 MET 自动估算） | `workout_logs` |
| `search_exercises` | 按部位/器械/关键词查动作库 | 只读 |
| `generate_workout_plan` | 一句话生成 7 日个性化训练计划 | `workout_plans` |

---

## 五、核心 API 接口速查

- **认证中心**
  - `POST /api/v1/auth/register` · `POST /api/v1/auth/login` · `POST /api/v1/auth/guest`
  - `POST /api/v1/auth/refresh`（双 Token 轮换） · `POST /api/v1/auth/logout` · `GET /api/v1/auth/me`
  - `GET /api/v1/auth/wechat/config` · `POST /api/v1/auth/wechat/login` · `POST /api/v1/auth/wechat/bind`
- **VelaFit Coach Agent**
  - `POST /api/v1/agent/chat`（返回 `reply`、`actions`、`statePatch`、`sessionId`）
  - `GET /api/v1/agent/sessions` · `GET /api/v1/agent/sessions/{sessionId}/messages`
  - `POST /api/v1/agent/apply-plan`
- **核心业务与识图**
  - `GET /api/v1/health` · `GET /api/v1/foods` · `GET /api/v1/exercises`
  - `GET/PUT /api/v1/state` · `GET/POST/DELETE /api/v1/plogs`
  - `POST /api/v1/recognize` · `POST /api/v1/roast`

---

## 六、前端集成（`/agent` 对话页 & 微信登录）

- **全屏对话页**：[Agent.tsx](file:///c:/Users/Answers/Desktop/VelaFit/design/velafit-app-live-app/src/pages/Agent.tsx)（路由 `/agent`），提供 Keep 风格欢迎页、4 张快捷场景卡片、Web Speech API 语音输入、历史会话抽屉、课表一键应用卡与餐食/指标同步卡，收到响应后自动把 `statePatch` 合并进 `velafitStore`。
- **登录升级**：[auth.ts](file:///c:/Users/Answers/Desktop/VelaFit/design/velafit-app-live-app/src/lib/auth.ts) 与 [Me.tsx](file:///c:/Users/Answers/Desktop/VelaFit/design/velafit-app-live-app/src/pages/Me.tsx) 新增 Refresh Token 存储与「微信一键登录 / 绑定微信账号」。

---

## 七、本地运行与验证

```bash
cd design/velafit-app-live-app

# 1. 安装后端依赖并执行 Alembic 迁移
pip install -r backend/requirements.txt
cd backend && python -m alembic upgrade head && cd ..

# 2. 运行端到端自动化测试（JWT / 微信 / 多用户隔离 / Agent 一句话三闭环）
python -m pytest backend/tests/test_enterprise_api.py -v

# 3. 启动前后端
pnpm dev:fastapi   # http://127.0.0.1:8787
pnpm dev           # http://127.0.0.1:5274/agent
```

GCloud 部署详见 [DEPLOY-GCLOUD.md](file:///c:/Users/Answers/Desktop/VelaFit/design/velafit-app-live-app/docs/DEPLOY-GCLOUD.md)。
