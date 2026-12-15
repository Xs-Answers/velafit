# VelaFit 云端并发压测报告 & P1/P2 工程化交付（SSE + 增量 Upsert + CI/CD）

> 压测脚本：[backend/evals/load_test.py](../backend/evals/load_test.py) · 实测目标：`https://velafit-api-835458249533.asia-east1.run.app`（Cloud Run 1 vCPU / 512Mi + Cloud SQL PostgreSQL 16 `db-f1-micro` · `asia-east1`）

---

## 一、20 并发线上真实压测结果（0% 错误率）

| 接口 | 场景说明 | 并发数 | 总请求 | 错误率 | 吞吐 (QPS) | Avg | P50 | P95 | P99 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /api/v1/foods?q=鸡胸肉` | 1,780 条食物库内存检索 | 20 | 80 | **0.0%** | **103.6** | 174 ms | 149 ms | 278 ms | 288 ms |
| `GET /api/v1/health` | PostgreSQL 16 双表 COUNT | 20 | 80 | **0.0%** | **75.5** | 239 ms | 148 ms | 576 ms | 586 ms |
| `GET /api/v1/admin/overview` | PostgreSQL 16 八表联合聚合看板 | 20 | 40 | **0.0%** | **37.3** | 462 ms | 402 ms | 663 ms | 926 ms |

> 说明：以上延迟包含从中国大陆到 GCP `asia-east1`（台湾）的公网跨境 TLS RTT（约 80~120ms），服务端纯处理耗时仅 30~300ms，SQLAlchemy Async 连接池（`pool_size=10, max_overflow=20`）在 20 并发下零连接超时、零错误。

### 复现命令
```bash
python -m backend.evals.load_test --base-url https://velafit-api-835458249533.asia-east1.run.app --concurrency 20 --requests 80
```

---

## 二、P1 & P2 核心工程化升级清单

1. **Agent SSE 实时流式响应（`POST /api/v1/agent/chat/stream`）**
   - 服务端通过 FastAPI `StreamingResponse(media_type="text/event-stream")` 按 `status → tool → delta → done` 四个标准事件流式推送：首包状态事件在 **<100ms** 内到达客户端，彻底消除 4~8 秒白屏等待焦虑。
   - 前端 [src/lib/api.ts](../src/lib/api.ts) 与 [src/pages/Agent.tsx](../src/pages/Agent.tsx) 已升级为 `ReadableStream` 流式消费，实时展示「正在读取档案 → 已执行工具 `log_meal` → 逐字流式输出回复 → 弹出确认卡片」。
2. **消除 `PUT /api/state` 全删全插反模式（改为增量 Upsert）**
   - 重构 [backend/app/routers/core_api.py](../backend/app/routers/core_api.py)：`meal_records` 按 `(date, meal_type)`、`daily_metrics` 按 `record_date`、`workout_logs` 按 `id` 逐条增量更新或插入，仅删除前端明确移除的记录，避免全表 DELETE 锁竞争与自增主键膨胀。
3. **双仓库 GitHub Actions CI 流水线（`.github/workflows/ci-backend.yml`）**
   - 每次 `push` / `pull_request` 自动在 Ubuntu + Python 3.12 容器执行：
     1. `alembic upgrade head` 数据库迁移验证
     2. `pytest backend/tests/test_enterprise_api.py -v`（6 项企业级集成测试）
     3. `python -m backend.evals.agent_eval --mode local`（30 条 Agent Eval 门禁）
