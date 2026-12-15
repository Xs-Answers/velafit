# SparkyFitness 数据库架构提取与 VelaFit 服务器部署迁移方案

> 参考开源项目：[CodeWithCJ/SparkyFitness](https://github.com/CodeWithCJ/SparkyFitness)（PostgreSQL 16 + 原生 SQL Migrations + RLS 行级隔离）  
> 目标：提取 SparkyFitness 最核心的数据库设计哲学与表结构，映射并扩展到 VelaFit 后端（FastAPI + SQLAlchemy Async + PostgreSQL / SQLite），便于直接部署到云服务器。

---

## 一、SparkyFitness 数据库核心设计哲学（值得 VelaFit 吸收的 5 大原则）

1. **日记快照化（Self-Contained Diary Snapshots）**：
   - `food_entries` 和 `exercise_entries` 不强依赖外键级联删除，引用基础库 `food_id` / `exercise_id` 采用 `ON DELETE SET NULL`，同时把名称、热量、三大营养素、组次重量快照保存在记录行内。
   - 好处：即使用户删除或修改了基础食物库/动作库，历史 2 个月甚至数年的饮食/训练日记永远不会损坏或漂移。
2. **预设例程（Workout Presets）与实际打卡（Exercise Entries）彻底分离**：
   - 课表模板（`workout_presets` + `workout_preset_exercises`）负责计划排期与渐进超负荷目标；
   - 实际打卡（`exercise_entries` + `exercise_entry_sets`）记录真实完成的重量、次数、RPE、心率与时长，支持计划 vs 实际对比分析。
3. **时间序列身体指标（Check-In Measurements）**：
   - 将体重、体脂、腰围、睡眠、饮水、静息心率、步数统一按 `(user_id, entry_date)` 唯一约束存储，并支持自定义维度扩展。
4. **穿戴设备与外部数据源统一接入（External Data Providers）**：
   - 通过 `external_data_providers` 统一管理 Apple Health / Google Health Connect / Garmin / Strava / Oura 的同步游标与幂等去重键（`external_id`）。
5. **PostgreSQL 行级安全（Row-Level Security, RLS）**：
   - 所有业务表以 `user_id` 为租户隔离键，部署到生产 PostgreSQL 时通过 `CREATE POLICY` 强制行级隔离，杜绝越权读写。

---

## 二、SparkyFitness 核心表结构提取与 VelaFit 映射

| SparkyFitness 表 | 核心职责 | VelaFit 现有对应表 | 本次升级动作 |
| :--- | :--- | :--- | :--- |
| `auth.users` / `user_profiles` | 用户账号、偏好、单位制、目标 | `users` + `user_profiles` | 保留并增强 JSONB 偏好字段 |
| `foods` + `food_variants` | 食物基础库 + 份量换算 | `public/data/foods.json`（1,780 条中文食物） | 保留本地确定性查表，避免 LLM 幻觉 |
| `food_entries` | 每日餐次快照（含 `meal_type`、`ON DELETE SET NULL`） | `meal_records` + `meal_items` | 已实现快照化，新增异常热量校验护栏 |
| `exercises` | 动作基础库（肌群/器械/示范图） | `public/data/exercises.json`（1,792 条） | 保留，新增伤病部位标签过滤 |
| `workout_presets` + `workout_preset_exercises` | 预设训练例程与课表 | `workout_plans` (`days_json`) | 保留并支持计划-校验护栏 |
| `exercise_entries` + `sets` | 运动与力量训练打卡明细 | `workout_logs` | 增强 `avg_hr` / `total_volume_kg` 与脏数据过滤 |
| `check_in_measurements` | 每日体重、饮水、步数、睡眠、腰围 | `daily_metrics` | 增加合理区间护栏（防 `680kg` 等录错） |
| `user_goals` | 历史生效的每日热量/三大营养素/运动目标 | `user_goal_history` + `user_profiles.custom_*` | 已落地带 `effective_date` 的目标版本表（迁移 0002） |
| `ai_service_settings` / `chat_history` | AI 服务配置、会话与长期记忆 | `agent_sessions` + `agent_messages` | **新增 `user_memories` 长期记忆表（P0）** |
| `external_data_providers` | 穿戴设备/Health Connect 同步状态与游标 | `external_data_providers` | 已落地（迁移 0002） |

---

## 三、服务器部署用 PostgreSQL 16 增量迁移 DDL

> 可直接保存到服务器并在 PostgreSQL 16 中执行（与 VelaFit 现有 `entities.py` 完全兼容，采用 `CREATE TABLE IF NOT EXISTS` 幂等写法）。

```sql
-- ============================================================================
-- VelaFit × SparkyFitness 融合架构 · PostgreSQL 16 服务器增量迁移脚本
-- ============================================================================

-- 1. P0：用户长期记忆表（伤病禁忌 / 器械条件 / 饮食偏好 / 习惯，对标 WHOOP My Memory）
CREATE TABLE IF NOT EXISTS user_memories (
    id              SERIAL PRIMARY KEY,
    user_id         VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category        VARCHAR(32) NOT NULL,  -- injury | allergy | preference | equipment | goal | lifestyle
    memory_key      VARCHAR(96) NOT NULL,  -- 归一化键，如 knee_injury / lactose_intolerance / home_dumbbells
    content         TEXT NOT NULL,         -- 人类可读记忆内容，如 "右膝半月板不适，避免深蹲和跳跃"
    confidence      DOUBLE PRECISION NOT NULL DEFAULT 0.9,
    source          VARCHAR(24) NOT NULL DEFAULT 'agent', -- agent | user | system
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_user_memory_key UNIQUE (user_id, category, memory_key)
);
CREATE INDEX IF NOT EXISTS ix_user_memories_user_active ON user_memories (user_id, is_active);

-- 2. SparkyFitness 风格：历史目标版本表（记录用户在不同阶段的热量/宏量目标，避免改目标后历史达标率漂移）
CREATE TABLE IF NOT EXISTS user_goal_history (
    id              SERIAL PRIMARY KEY,
    user_id         VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    effective_date  VARCHAR(16) NOT NULL,  -- YYYY-MM-DD
    kcal_limit      INTEGER NOT NULL,
    carb_g          INTEGER NOT NULL,
    protein_g       INTEGER NOT NULL,
    fat_g           INTEGER NOT NULL,
    steps_goal      INTEGER NOT NULL DEFAULT 8000,
    water_ml_goal   INTEGER NOT NULL DEFAULT 2000,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_goal_history_user_date UNIQUE (user_id, effective_date)
);

-- 3. SparkyFitness 风格：外部穿戴设备与健康平台同步表（Health Connect / Garmin / Apple Health / Oura）
CREATE TABLE IF NOT EXISTS external_data_providers (
    id              SERIAL PRIMARY KEY,
    user_id         VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider        VARCHAR(32) NOT NULL,  -- health_connect | apple_health | garmin | strava | oura
    is_enabled      BOOLEAN NOT NULL DEFAULT TRUE,
    last_synced_at  TIMESTAMP NULL,
    sync_cursor     JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_provider_user UNIQUE (user_id, provider)
);

-- 4. SparkyFitness 风格：PostgreSQL Row-Level Security (RLS) 策略模板
--    （部署多租户云端 PostgreSQL 时启用，并在连接池中执行 SET LOCAL app.current_user_id = '<uid>'）
ALTER TABLE user_memories ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'user_memories' AND policyname = 'user_memories_isolation'
    ) THEN
        CREATE POLICY user_memories_isolation ON user_memories
            USING (user_id = current_setting('app.current_user_id', true));
    END IF;
END $$;
```

---

## 四、服务器部署与验证清单

1. **云端数据库迁移**：将本文件随 `backend/` 同步至服务器，执行 `alembic upgrade head` 或直接运行上述 SQL 迁移脚本；SQLite 本地开发环境下 FastAPI 启动时会自动通过 `Base.metadata.create_all` 创建 `user_memories` 表。
2. **环境变量配置**（`backend/.env`）：
   - `DATABASE_URL=postgresql+asyncpg://...`（生产）或默认 SQLite（开发）
   - `OPENAI_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1`
   - `OPENAI_MODEL=qwen-plus` / `OPENAI_VISION_MODEL=qwen3-vl-plus`
   - `OPENAI_API_KEY=<Qwen DashScope Key>`
3. **MCP 服务启动（P2）**：
   - 服务器或本地可通过 `python backend/mcp_server.py` 启动标准 MCP Server，将 VelaFit 的食物查表、运动记录、14 天趋势分析与长期记忆安全暴露给外部 AI 客户端。

---

## 五、落地状态（2026-12-14）

已把 SparkyFitness 的核心数据模型实际接入 VelaFit 后端（SQLite + PostgreSQL 通用）：

- **SQLAlchemy 模型**：`UserGoalHistory` → `user_goal_history`、`ExternalDataProvider` → `external_data_providers`，定义在 `backend/app/models/entities.py`。
- **Alembic 迁移**：`backend/alembic/versions/0002_sparkyfitness_tables.py`（`down_revision = 0001_initial_schema`），应用启动时 `alembic upgrade head` 自动建表；两表均按 `user_id` 级联删除、带唯一约束与查询索引，JSON 列在 PostgreSQL 下使用 JSONB。
- **Repository 层**：`list_goal_history` / `upsert_goal_history` / `list_external_providers` / `upsert_external_provider`（`backend/app/repositories/velafit_repo.py`）。
- **REST 接口**（`backend/app/routers/core_api.py`，`/api/...` 与 `/api/v1/...` 双前缀）：
  - `GET/PUT /api/v1/goal-history`
  - `GET /api/v1/external-providers`
  - `PUT /api/v1/external-providers/{provider}`
- **RLS 说明**：当前连接池没有为每个请求设置 `SET LOCAL app.current_user_id`，因此迁移中**没有**启用 PostgreSQL RLS（直接启用会让正常查询读不到数据）。当前租户隔离由仓储层的 `user_id` 条件保证；契约里的 `CREATE POLICY` 模板保留在第三节，待接入会话级变量后可单独启用。
- **回归测试**：`backend/tests/test_sparkyfitness_tables.py` 覆盖两表的新增/更新/列表与跨用户隔离。
- **生产落地验证**：2026-12-14 部署 Cloud Run Revision `velafit-api-00021-xz5` 时启动日志确认执行 `0001_initial_schema -> 0002_sparkyfitness_tables`；线上实测 `PUT/GET /api/v1/goal-history`、`PUT/GET /api/v1/external-providers` 返回 200，跨用户查询隔离通过。
