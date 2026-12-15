# VelaFit 企业级全栈与 AI Coach Agent 生产交付总览

> 交付日期：2026-12-13 · 云端线上版本：Cloud Run `velafit-api-00019-56h`（`asia-east1`）  
> 关联仓库：`Xs-Answers/velafit-health`（全栈 + Android） · `Xs-Answers/velafit-server`（独立服务端部署仓）

---

## 一、核心架构与线上运行状态（全绿合龙）

线上健康检查 `GET https://velafit-api-835458249533.asia-east1.run.app/api/v1/health` 实测：

```json
{
  "ok": true,
  "service": "velafit-enterprise-fastapi",
  "version": "2.0.0",
  "database": "postgresql",
  "redisConnected": true,
  "requireAuth": true,
  "aiConfigured": true
}
```

| 层级 | 生产技术栈与实测状态 |
| --- | --- |
| **前端 / 移动端** | React 18 + TypeScript + Vite 5 + Capacitor 9 Android；路由级 `React.lazy` 代码分包；系统实时日期同步；首页常驻 AI 教练入口；SSE 流式停止/重试 |
| **后端 API** | FastAPI 全异步四层架构（`Router → Service → Repository → ORM`）+ Pydantic v2 + `X-Request-ID` / 耗时中间件 |
| **企业级数据库** | Google Cloud SQL **PostgreSQL 16**（Private IP `10.16.0.3`，Direct VPC Egress）+ SQLAlchemy 2.0 Async (`asyncpg`) + **Alembic** 迁移（10 张多用户严格隔离表 + 原生 `JSONB`） |
| **分布式缓存与限流** | **Upstash Redis**（GCP 东京节点 `rediss://` TLS）+ Redis `ZSET` 原子滑动窗口限流（`20 req/60s` 保护 LLM、`15 req/60s` 保护视觉识图、`10 req/10min` 保护短信） |
| **认证与安全** | 手机短信验证码登录（60s 冷却 + 5 分钟 TTL + 防爆破）+ 账号密码 + 微信 OAuth2 + 游客转正；双 Token JWT（Access 2h + Refresh 30d 轮换重放吊销）；`REQUIRE_AUTH=true`；全部密钥托管于 **GCP Secret Manager** |
| **AI Coach Agent** | `qwen-plus` ReAct Function Calling + 7 个确定性工具（查 1,780 食物库零幻觉、查 1,324 动作库、MET 估算、PostgreSQL 事务写库）+ **SSE 流式推送**（`status → tool → delta → done`）+ `statePatch` 前端增量同步 |
| **静态素材与 CDN** | 2,648 个动作图/GIF（131.24 MB）上传至私有 GCS 桶 `gs://velafit-fitness-velafit-uploads/media/`，经 Cloud Run `/api/v1/media/*` 认证代理 + 1 年不可变缓存分发 |
| **可观测与运维** | 内置实时 Web 数据看板（`/dashboard?token=...`，由 `DASHBOARD_TOKEN` 保护）+ 双仓库 GitHub Actions CI（Alembic + Pytest + 30 条 Eval） |

---

## 二、核心量化优化成果（可直接用于简历）

| 指标维度 | 优化前 | 优化后（实测） | 提升幅度 |
| --- | --- | --- | --- |
| **前端首屏主包 JS (`index.js`)** | 626.02 KB | **106.97 KB**（gzip 34.99 KB） | **-82.9%** |
| **Android 安装包体积 (`app-debug.apk`)** | 167.94 MB | **36.31 MB**（动作 GIF 迁至私有 GCS 代理） | **-78.4%** |
| **Agent 30 条 6 场景 Eval 通过率** | 93.3%（28/30） | **100.0%（30/30）** | **+6.7 pp** |
| **线上 `qwen-plus` 抽样 Eval 准确率** | 未量化 | **100.0%（6/6）** · 热量零幻觉 **100%** | 全链路可验证 |
| **线上 20 并发压测（食物检索）** | 未压测 | **103.6 QPS** · 错误率 **0.0%** · P50 149ms | 零错误稳定 |
| **线上 20 并发压测（PG16 健康/看板）** | 未压测 | **75.5 / 37.3 QPS** · 错误率 **0.0%** | 连接池零超时 |
| **`PUT /api/state` 写库模式** | 全量 DELETE+INSERT | **按唯一键增量 Upsert** | 消除全表锁与写入放大 |
| **GitHub Actions CI 流水线** | 手工测试 | **全自动跑绿（17s）** | Alembic + Pytest + Eval |

---

## 三、GCP Secret Manager 托管密钥清单（零明文进仓库）

| Secret 名称 | 挂载环境变量 | 用途 |
| --- | --- | --- |
| `qwen-api-key` | `OPENAI_API_KEY` | 阿里云百炼 `qwen-plus` / `qwen3-vl-plus` |
| `qwen-base-url` | `OPENAI_BASE_URL` | DashScope OpenAI 兼容端点 |
| `velafit-database-url` | `DATABASE_URL` | Private IP Cloud SQL PostgreSQL 16 连接串 |
| `velafit-redis-url` | `REDIS_URL` | Upstash Redis TLS (`rediss://`) 连接串 |
| `velafit-jwt-secret` | `JWT_SECRET` | 64 位强随机 JWT 签发密钥 |
| `velafit-dashboard-token` | `DASHBOARD_TOKEN` | 云端数据看板 `/dashboard?token=...` 访问口令 |

---

## 四、专项文档索引

- 整体后端与 10 表数据库设计：[AGENT-AND-BACKEND.md](AGENT-AND-BACKEND.md)
- Agent 构建原理、Qwen 实证与短信登录：[AGENT-ARCHITECTURE-DEEPDIVE.md](AGENT-ARCHITECTURE-DEEPDIVE.md)
- 系统日期修复与云端数据看板：[TIME-FIX-AND-DASHBOARD.md](TIME-FIX-AND-DASHBOARD.md)
- 30 条 Agent Eval 评测报告与简历 STAR 写法：[AGENT-EVAL-REPORT.md](AGENT-EVAL-REPORT.md)
- 20 并发压测报告与 P1/P2 工程化清单：[LOAD-TEST-REPORT.md](LOAD-TEST-REPORT.md)
- GCloud 部署手册：[DEPLOY-GCLOUD.md](DEPLOY-GCLOUD.md)
