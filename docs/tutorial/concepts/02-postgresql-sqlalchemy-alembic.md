# 02 · PostgreSQL、SQLAlchemy 2.0 Async 与 Alembic 迁移

> 返回主教程：[TUTORIAL.md](../../../TUTORIAL.md)

---

## 一、一句话大白话理解

- **PostgreSQL**：目前企业界最受欢迎的开源**关系型数据库**，像一个超级严谨、支持多人同时读写且断电不丢数据的「云端大账本」。
- **JSONB**：PostgreSQL 独有的超强字段类型——既能像传统表格一样严谨建索引，又能在一个格子里灵活存复杂 JSON（比如一套 7 天的训练课表）。
- **ORM（SQLAlchemy 2.0 Async）**：翻译官。让你用 **Python 类和对象** 操作数据库，不用手拼容易出错且有 SQL 注入风险的字符串。
- **Alembic**：数据库的 **Git 版本控制工具**。每次加表、加字段都写成一个迁移脚本，可以一键升级（`alembic upgrade head`），也能随时回滚。

---

## 二、为什么需要它？

- **为什么不用 SQLite 上线？** SQLite 只是本地一个文件，Cloud Run 容器重启或扩缩容后文件就会消失，且并发写入会锁表。所以开发期用 SQLite 方便，**生产必须切到云端 PostgreSQL**。
- **为什么用 10 张表而不是 1 张大表？** 把用户、身份认证、餐食、食材明细、身体指标、训练计划、Agent 对话拆开（规范化设计），并用 `user_id` 做外键隔离，统计报表快、查数据不互相干扰、绝对不会越权看到别人数据。

---

## 三、VelaFit 的 10 张核心表关系图

```mermaid
erDiagram
    users ||--o{ user_oauth_identities : "多端登录方式"
    users ||--o{ refresh_tokens : "刷新令牌"
    users ||--|| user_profiles : "身体档案"
    users ||--o{ meal_records : "每餐主表"
    meal_records ||--o{ meal_items : "食材明细"
    users ||--o{ daily_metrics : "每日体重/饮水/步数"
    users ||--o{ workout_plans : "训练课表"
    users ||--o{ workout_logs : "运动打卡"
    users ||--o{ agent_sessions : "AI会话"
    agent_sessions ||--o{ agent_messages : "AI消息与工具审计"
```

---

## 四、在 VelaFit 项目里长什么样？

1. **双引擎无缝切换**：`design/velafit-app-live-app/backend/app/core/database.py`
   - 本地开发默认用 `sqlite+aiosqlite:///./velafit_v2.db`（零安装秒启动）。
   - 线上 GCloud 注入 `DATABASE_URL=postgresql+asyncpg://...` 后自动开启连接池（`pool_size=10, max_overflow=20, pool_pre_ping=True`）。
2. **PostgreSQL JSONB 兼容写法**：`design/velafit-app-live-app/backend/app/models/entities.py`
   ```python
   JsonType = JSON().with_variant(JSONB(), "postgresql")
   ```
   这一行是企业级技巧：连 PostgreSQL 时自动用高性能二进制 `JSONB`，本地跑 SQLite 测试时自动回退为普通 `JSON`。
3. **增量 Upsert 替代全删全插**：`design/velafit-app-live-app/backend/app/routers/core_api.py`
   - 早期版本每次同步会 `DELETE` 整表再 `INSERT`，高并发会锁表；现在改为按 `(user_id, record_date, meal_type)` 逐条对比更新，大幅降低写入放大。
4. **Alembic 迁移脚本**：`design/velafit-app-live-app/backend/alembic/versions/0001_initial_schema.py`
   - 每次 Docker 容器启动都会先执行 `alembic upgrade head`，保证表结构永远和代码版本一致。

---

## 五、面试常问 & 自测题

1. **连接池 `pool_pre_ping=True` 是干嘛的？**
   - 答：数据库空闲久了可能会主动断开 TCP 连接，`pool_pre_ping=True` 会在每次从池里借连接前先发一个极轻量的心跳检测，如果断了就自动重连，避免线上偶发 `ConnectionClosedError`。
2. **为什么要给 `(user_id, record_date)` 建联合索引？**
   - 答：App 99% 的查询都是「查某用户某天的数据」，联合索引让数据库直接走 B+ 树定位，不需要全表扫描。

👉 继续学习下一概念：[03 · JWT 双 Token 登录与安全加密](03-jwt-refresh-token.md)
