# 08 · Agent Eval 自动化评测与并发压测（QPS / P50 / P95 / P99）

> 返回主教程：[TUTORIAL.md](../../../TUTORIAL.md)

---

## 一、一句话大白话理解

- **Agent Eval（自动化评测）**：给 AI 出一套**30 道标准化期末考卷**，每次改完 Prompt 或工具代码就自动批卷，算出客观分数（准确率、零幻觉率、耗时），而不是凭感觉说「我测了两句觉得还行」。
- **并发压测（Load Testing）**：模拟 20 个人**在同一瞬间疯狂点你的 App**，测试服务器每秒能扛多少次请求（**QPS**）、有没有报错、以及最慢的那 5% 请求要等多久（**P95 / P99**）。

---

## 二、核心指标大白话解释

| 指标 | 大白话含义 | VelaFit 实测成绩 |
| --- | --- | --- |
| **QPS**（Queries Per Second） | 服务器每秒能处理多少个请求 | 食物检索 **103.6 QPS** / PG 健康 **75.5 QPS** |
| **P50（中位数延迟）** | 一半用户的响应时间比这个快 | 食物检索 **149 ms** / 看板 **402 ms** |
| **P95 / P99（长尾延迟）** | 95% / 99% 的用户响应时间比这个快（比平均值更能暴露卡顿！） | 食物检索 P95 **278 ms** / P99 **288 ms** |
| **Zero-Hallucination Rate** | 热量零幻觉率（每道菜的 kcal 是否 100% 符合 `per100 × 克数 / 100`） | **100.0%** |

---

## 三、在 VelaFit 项目里长什么样？

1. **30 条 6 场景 Agent 评测套件**：`design/velafit-app-live-app/backend/evals/agent_eval.py`
   - 覆盖：生成计划（6 条）、记饮食（8 条）、记指标（6 条）、记运动（4 条）、复合多意图（4 条）、闲聊防误触发（2 条）。
   - 真实案例：首轮跑出 `28/30 (93.3%)`，精准定位出 `P06`（「宿舍徒手塑形…」）和 `D05`（「目标体重改成 62kg」）两个边界 Bug，修完复跑立刻达到 **`30/30 (100.0%)`**！
   - 完整报告：`design/velafit-app-live-app/docs/AGENT-EVAL-REPORT.md`。
2. **异步并发压测脚本**：`design/velafit-app-live-app/backend/evals/load_test.py`
   - 用 `asyncio.Semaphore(20)` + `httpx.AsyncClient` 模拟 20 并发打线上 Cloud Run + PostgreSQL 16，实测 **0.0% 错误率**。
   - 完整报告：`design/velafit-app-live-app/docs/LOAD-TEST-REPORT.md`。

---

## 四、面试常问 & 自测题

1. **为什么压测看 P95 / P99 比看平均耗时（Avg）更重要？**
   - 答：平均值会被大量快请求拉低，掩盖偶发的数据库锁等待、GC 卡顿或冷启动超时；P99 代表最倒霉的 1% 用户的真实体验，直接反映系统稳定性上限。

👉 继续学习下一概念：[09 · React 18、TypeScript、Vite 与路由分包瘦身](09-react-vite-code-splitting.md)
