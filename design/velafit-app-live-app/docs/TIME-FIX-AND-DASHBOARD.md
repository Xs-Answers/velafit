# VelaFit 系统时间同步修复 & 云端实时数据看板文档

> 更新日期：2026-12-13 · 适用仓库：`velafit-health`（全栈）& `velafit-server`（GCloud 独立服务端）

---

## 一、App 时间与系统日期不同步问题修复

### 1.1 根因分析
此前原型阶段在 [src/lib/store.ts](file:///c:/Users/Answers/Desktop/VelaFit/design/velafit-app-live-app/src/lib/store.ts) 中硬编码了静态基准日期：
- `TODAY_DATE = '2026-09-18'`
- `BASE_WEEK_DATES = ['2026-09-14', ..., '2026-09-20']`
- [FitnessProgramModals.tsx](file:///c:/Users/Answers/Desktop/VelaFit/design/velafit-app-live-app/src/components/FitnessProgramModals.tsx) 标题写死了 `9 月 2026`

导致 App 启动后首页一直显示「9 月 14 日 / 9 月 18 日」而非手机当前真实系统日期。

### 1.2 修复方案
1. **动态获取本地系统日期**：新增 `toLocalDateStr(new Date())` 生成 `TODAY_DATE`，不再写死。
2. **动态生成当前自然周（周一 → 周日）**：新增 `buildCurrentWeekDates()` 自动计算包含 `TODAY_DATE` 的本周 7 天，自动标注「今天」「昨天」及周几。
3. **自动迁移旧缓存日期**：在 `loadPersistedState()` 与 `hydrateFromDatabase()` 中自动检测旧的 `2026-09-*` 缓存日期，无需清除 App 数据即可无缝切换回今天。
4. **健身日历动态年月**：`FitnessProgramModals.tsx` 标题改为实时读取 `new Date().getMonth() + 1` 与 `getFullYear()`。

---

## 二、云端实时数据看板（Web Dashboard）

已在 FastAPI 服务端内置企业级实时数据看板，直接从 Cloud SQL **PostgreSQL 16** 聚合查询，提供浏览器免登录/可选 Token 访问：

- **网页访问地址**：
  - `https://velafit-api-835458249533.asia-east1.run.app/dashboard`（根路径 `/` 也可直达）
- **JSON 数据源接口**：
  - `GET /api/v1/admin/overview`

### 2.1 看板核心模块
1. **顶部实时 KPI 卡片**：总用户数、饮食入库总条数、运动打卡与训练计划数、Agent 总对话轮次、云端 Qwen 命中次数与平均响应耗时（ms）。
2. **近 7 日活跃趋势图**：按北京时间（UTC+8）展示近 7 天饮食、身体指标、运动打卡的堆叠柱状图。
3. **登录渠道分布**：统计 `phone`（手机短信）、`wechat_*`（微信）、`password`（密码）、`guest`（游客）账号占比。
4. **注册用户与多账号隔离明细表**：支持按昵称/手机号/UserID 实时搜索，查看每个用户的体重目标、餐食数、运动数、Agent 轮次与注册时间。
5. **VelaFit Coach Agent 调用审计流**：实时展示最近 20 次 Agent 调用的模型（`qwen-plus` vs 兜底）、耗时（ms）、触发的确定性工具（`log_meal`、`log_daily_metrics`、`generate_workout_plan`）与回复摘要。
6. **最近饮食入库流水**：实时展示入库菜品、kcal、蛋白质与来源（`agent` / `plog` / `sync`），每 15 秒自动刷新。

### 2.2 访问安全加固（可选）
默认开放以便你随时在浏览器/面试演示打开；若需要加访问密码，在 Cloud Run 注入 `DASHBOARD_TOKEN` 即可：

```bash
gcloud run services update velafit-api \
  --project=velafit-fitness \
  --region=asia-east1 \
  --update-env-vars="DASHBOARD_TOKEN=换成你的管理口令"
```

启用后访问：`https://velafit-api-835458249533.asia-east1.run.app/dashboard?token=换成你的管理口令`。
