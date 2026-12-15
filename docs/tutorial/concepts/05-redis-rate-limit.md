# 05 · Redis 内存数据库与 ZSET 滑动窗口限流

> 返回主教程：[TUTORIAL.md](../../../TUTORIAL.md)

---

## 一、一句话大白话理解

- **Redis**：放在内存里的**超高速公用白板**（读写只要 1 毫秒以内），还能给每条记录设「自动擦除倒计时（TTL）」。
- **滑动窗口限流**：像景区检票口规定「**任意连续 60 秒内，同一个人最多进 20 次**」，防止恶意脚本把你花钱买的 Qwen 大模型 Token 瞬间刷光。

---

## 二、为什么必须用云端 Redis，而不能用 Python 内存字典？

你的后端部署在 Google Cloud Run 上，Cloud Run 会根据流量**自动启动多个容器实例**（比如实例 A 和实例 B）：
- 如果验证码和限流计数存在 Python 内存字典里：用户在实例 A 获取了验证码，提交登录时请求落到实例 B，实例 B 根本查不到验证码！
- 接入 **Upstash Redis** 后，所有 Cloud Run 实例都读写同一块云端公用白板，验证码、限流计数、OAuth `state` 跨实例 100% 一致。

---

## 三、Redis ZSET 滑动窗口算法图解

为什么不用简单的「固定窗口计数（比如每分钟清零）」？因为固定窗口在 `00:59` 发 20 次 + `01:01` 发 20 次，2 秒内就能绕过限流打进 40 次（**边界突刺问题**）。

VelaFit 用的是企业级 **Redis 有序集合（`ZSET`）滑动窗口**：把每次请求的时间戳当作 `score` 存进 `ZSET`：

```mermaid
flowchart LR
    Req["收到新请求 (now)"] --> Step1["1. ZREMRANGEBYSCORE\n清理 (now - 60s) 之前的过期记录"]
    Step1 --> Step2["2. ZCARD\n统计当前 60s 窗口内总次数"]
    Step2 --> Check{"次数 >= 20 ?"}
    Check -- 是 --> Block["拒绝！返回 HTTP 429\n附带 Retry-After 秒数"]
    Check -- 否 --> Step3["3. ZADD 写入本次时间戳\n4. EXPIRE 设置键过期自动清理\n放行请求！"]
```

---

## 四、在 VelaFit 项目里长什么样？

1. **Redis 客户端与滑动窗口实现**：`design/velafit-app-live-app/backend/app/core/redis.py`
   - 支持加密连接 `rediss://`（Upstash TLS），内置 `socket_timeout=3` 和自动降级（本地没开 Redis 时自动回退内存 `deque` 滑动窗口，保证开发和测试零门槛）。
   - 使用 `client.pipeline(transaction=True)` 把多条 Redis 命令打包发一次网络请求，既快又保证原子性。
2. **FastAPI 限流依赖**：`design/velafit-app-live-app/backend/app/routers/deps.py`
   - `rate_limit("agent_chat", 20, 60)` 挂载在 `/api/v1/agent/chat` 和 `/stream`；
   - `rate_limit("recognize", 15, 60)` 挂载在拍照识图 `/api/v1/recognize`；
   - `rate_limit("sms_send", 10, 600)` 挂载在发短信 `/api/v1/auth/sms/send`。
   - 每次响应自动返回标准头：`X-RateLimit-Limit`、`X-RateLimit-Remaining`。

---

## 五、面试常问 & 自测题

1. **Redis ZSET 做限流时，为什么 `member` 不能直接用时间戳字符串？**
   - 答：高并发下同一毫秒可能到达多个请求，ZSET 的 member 必须唯一，重复的 member 会覆盖旧值导致漏计数。所以 VelaFit 拼接了 `f"{now}:{uuid.uuid4().hex[:8]}"` 保证绝对唯一。
2. **线上 Redis 如果突然挂了，你的服务会跟着雪崩吗？**
   - 答：不会！`StateCache` 里包裹了异常捕获与内存降级逻辑，Redis 不可用时自动降级到本地内存窗口，保证核心业务高可用。

👉 继续学习下一概念：[06 · AI Agent、ReAct 循环、Function Calling 与抗幻觉设计](06-ai-agent-function-calling.md)
