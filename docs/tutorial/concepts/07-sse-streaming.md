# 07 · SSE（Server-Sent Events）流式输出与前端 ReadableStream 消费

> 返回主教程：[TUTORIAL.md](../../../TUTORIAL.md)

---

## 一、一句话大白话理解

- **传统 HTTP 响应**：像寄快递——你下单后干等 6 秒，最后一次性收到一整箱货（用户会以为 App 卡死了）。
- **SSE（Server-Sent Events）**：像餐厅的**传送带**——下单后第 0.1 秒先送来「正在查你的档案…」，第 2 秒送来「已执行工具 `log_meal`」，紧接着把回复文字像打字机一样源源不断推过来，最后送来完整的操作卡片。

---

## 二、为什么用 SSE 而不是 WebSocket？

- **WebSocket** 是全双工（双向随时发消息），协议复杂、需要维护长连接心跳，适合多人实时聊天室或游戏。
- **SSE** 基于普通 HTTP（`Content-Type: text/event-stream`），**服务器单向往客户端推送事件**，天然兼容 HTTP/2、Cloud Run、Nginx/Caddy 反向代理和浏览器 `fetch`，是 AI 对话（ChatGPT / Gemini / DeepSeek）的绝对主流标准！

---

## 三、VelaFit 的 4 类 SSE 事件协议

```text
event: status
data: {"stage":"context","text":"正在读取你的档案、今日热量缺口与课表…"}

event: tool
data: {"name":"log_meal","ok":true}

event: delta
data: {"text":"已帮你记入午餐：牛肉面…"}

event: done
data: {"ok":true,"sessionId":"as_xxx","reply":"...","actions":[...],"statePatch":{...}}
```

---

## 四、在 VelaFit 项目里长什么样？

1. **后端流式生成器**：`design/velafit-app-live-app/backend/app/services/agent_service.py` 的 `chat_stream()`
   - 使用 Python 异步生成器 `async def chat_stream(...)` + `yield` 逐条吐出标准 SSE 文本。
   - 路由 `design/velafit-app-live-app/backend/app/routers/agent.py` 用 FastAPI `StreamingResponse(gen, media_type="text/event-stream")` 返回，并设置 `X-Accel-Buffering: no` 防止代理层攒包缓冲。
2. **前端流式消费 + 停止生成**：`design/velafit-app-live-app/src/lib/api.ts` 的 `streamAgentMessage()`
   - 浏览器原生的 `EventSource` 只支持 `GET` 且不能带 `Authorization` Header；所以我们用 **`fetch` + `res.body.getReader()` + `TextDecoder`** 解析 `POST` SSE 流！
   - 配合 `AbortController`，用户在 `Agent.tsx` 点击 **「停止生成」** 时可立即中断网络流。

---

## 五、面试常问 & 自测题

1. **为什么不用浏览器内置的 `new EventSource()` 来调 AI 对话接口？**
   - 答：因为 `EventSource` 规范限制只能发 `GET` 请求，既不能在请求体里传长文本 Prompt，也无法自定义 `Authorization: Bearer <JWT>` 请求头。用 `fetch` + `ReadableStream` 可以完美支持 `POST` + JWT + `AbortController`。

👉 继续学习下一概念：[08 · Agent Eval 自动化评测与并发压测](08-agent-eval-load-test.md)
