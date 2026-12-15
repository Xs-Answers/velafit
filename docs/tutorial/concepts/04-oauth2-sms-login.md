# 04 · 微信 OAuth2 授权登录与手机短信验证码登录

> 返回主教程：[TUTORIAL.md](../../../TUTORIAL.md)

---

## 一、一句话大白话理解

- **手机号短信登录**：服务器随机生成 6 位数字验证码发给你的手机（并在 Redis 记下来 5 分钟有效），你把 6 位数字填回来证明「这个手机号确实是你的」。
- **OAuth2（微信登录）**：你不想在每个 App 都重新注册密码，于是让微信当「公证人」——微信确认你是本人后发一张一次性临时票据 `code`，VelaFit 后端拿 `code` 去向微信换取你的唯一编号（`openid / unionid`），再给你签发 VelaFit 自己的 JWT。

---

## 二、为什么需要它们？

1. **降低注册流失率**：移动 App 用户最讨厌记账号密码，短信验证码和微信一键登录是国内 App 的标配。
2. **统一身份表设计（`user_oauth_identities`）**：
   - VelaFit 没有把 `phone`、`wechat_openid`、`password` 堆在 `users` 表里，而是独立拆出 `user_oauth_identities(user_id, provider, identifier, union_id)`。
   - **好处**：同一个 `user_id` 可以同时绑定「游客设备 + 手机号 + 微信 + 账号密码」，支持**游客一键转正**而 100% 保留历史饮食和训练数据！

---

## 三、短信验证码防刷与防爆破机制

```mermaid
flowchart TD
    A["用户点「获取验证码」"] --> B{"正则校验 11 位大陆手机号"}
    B -- 失败 --> E1["400 手机号格式错误"]
    B -- 通过 --> C{"Redis 检查 60s 冷却锁\nsms_cooldown:phone"}
    C -- 存在 --> E2["429 发送过于频繁"]
    C -- 不存在 --> D["生成 6 位安全随机码\n存入 Redis (TTL 300s, attempts=0)"]
    D --> F["用户提交验证码登录"]
    F --> G{"attempts >= 5 ?"}
    G -- 是 --> E3["销毁验证码防爆破 (429)"]
    G -- 否 --> H{"比对是否一致"}
    H -- 错 --> I["attempts + 1 返回 400"]
    H -- 对 --> J["立即删除验证码(一次性消费)\n签发双 Token JWT"]
```

---

## 四、在 VelaFit 项目里长什么样？

1. **短信服务**：`design/velafit-app-live-app/backend/app/services/sms_service.py`
   - 用 `secrets.randbelow(900000) + 100000` 生成密码学安全随机数（不用不安全的 `random.randint`）。
   - 采用**策略开关模式**：开发/个人阶段 `SMS_MOCK_ENABLED=true` 返回 `debugCode` 方便全流程测试；正式上线只需配 `SMS_WEBHOOK_URL`（对接阿里云/腾讯云短信网关）并关掉 Mock，业务代码一行不改。
2. **微信 OAuth2 客户端**：`design/velafit-app-live-app/backend/app/services/wechat_client.py`
   - 发起授权前生成随机 `state` 存入 Redis（10 分钟过期），回调时校验并立即删除，防止 **CSRF 跨站伪造攻击**。
   - 同时兼容 App、Web 扫码、小程序 `jscode2session` 三种场景。
3. **前端短信登录页**：`design/velafit-app-live-app/src/pages/Me.tsx`
   - 默认展示「短信登录」Tab，带 60 秒倒计时按钮与自动验证码填入提示。

---

## 五、面试常问 & 自测题

1. **为什么短信验证码必须「一次性消费」且限制错误次数？**
   - 答：6 位数字只有 100 万种组合，如果不限制错误次数（如 5 次自动作废），黑客并发暴力穷举几分钟就能撞出来；验证成功后立刻删除防止重放攻击。
2. **微信的 `openid` 和 `unionid` 有什么区别？**
   - 答：`openid` 是同一个用户在「单个应用」里的唯一 ID；`unionid` 是同一个用户在「同一个微信开放平台主体下所有应用（App + 小程序 + 公众号）」里的全局统一 ID。所以 VelaFit 优先按 `unionid` 查重，实现多端账号打通。

👉 继续学习下一概念：[05 · Redis 内存数据库与 ZSET 滑动窗口限流](05-redis-rate-limit.md)
