# 03 · JWT 双 Token 登录（Access + Refresh 轮换与重放吊销）

> 返回主教程：[TUTORIAL.md](../../../TUTORIAL.md)

---

## 一、一句话大白话理解

- **JWT（JSON Web Token）**：像游乐园门口盖的**防伪手章**。你登录成功时服务器给你盖一个章，里面写着「你是谁 + 什么时候过期」，并用服务器私密印章（`JWT_SECRET`）签了名。以后你玩每个项目（调每个 API）只要亮手章就行，保安不用每次回总台查花名册。
- **双 Token（Access + Refresh）**：
  - **Access Token（短期通行证，2 小时）**：日常调接口用，过期快，就算丢了危害时间短。
  - **Refresh Token（长期续期卡，30 天）**：存数据库里，Access 过期后拿它去换一张新的 Access + 新的 Refresh，用户一个月不用重新输密码。

---

## 二、为什么需要它？

1. **为什么不用单 Token 设 30 天？** 如果黑客偷走了 30 天的无状态 JWT，服务器想强制踢他下线都做不到（因为 JWT 不查库）。
2. **Token Rotation（轮换防重放）怎么防盗号？**
   - 每次用旧 Refresh Token 换新 Token 时，旧的立刻作废（写上 `revoked_at`）。
   - 如果黑客拿着已经被用过的旧 Refresh Token 再来刷新，服务器立刻警觉「有人重放攻击！」，直接把该用户**所有设备的 Refresh Token 全部吊销**，强制重新登录。

---

## 三、核心流程图解

```mermaid
sequenceDiagram
    actor User as 手机 App
    participant API as FastAPI 认证中心
    participant DB as PostgreSQL (refresh_tokens)

    User->>API: 登录（手机号/密码/微信）
    API->>DB: 存 Refresh Token 的 SHA-256 哈希
    API-->>User: 返回 accessToken(2h) + refreshToken(30d)
    User->>API: 调业务接口（Header: Authorization: Bearer <accessToken>）
    API-->>User: 本地 HS256 验签通过，直接返回数据（无状态极速）
    Note over User,API: 2 小时后 accessToken 过期
    User->>API: POST /api/v1/auth/refresh { refreshToken }
    API->>DB: 校验未过期且未被吊销 → 吊销旧 Token → 存新 Token
    API-->>User: 返回全新 accessToken + 全新 refreshToken
```

---

## 四、在 VelaFit 项目里长什么样？

1. **密码哈希与 JWT 签发**：`design/velafit-app-live-app/backend/app/core/security.py`
   - 密码绝不明文存库！使用 `PBKDF2-HMAC-SHA256`（18 万次迭代 + 16 字节随机盐 `salt`）。
   - Refresh Token 在数据库里也**不存明文**，只存 `SHA-256` 哈希（就算数据库泄露，黑客也拿不到原始 Token）。
   - 使用标准库 `PyJWT` 签发与校验，生产环境的 `JWT_SECRET` 是 64 位强随机字符串，托管在 GCP Secret Manager（`velafit-jwt-secret`）。
2. **重放检测代码**：`design/velafit-app-live-app/backend/app/services/auth_service.py` 的 `refresh()` 方法。
3. **前端自动携带 Token**：`design/velafit-app-live-app/src/lib/auth.ts`
   - 每次请求通过 `getAuthHeaders()` 自动附加 `Authorization: Bearer <token>`。

---

## 五、面试常问 & 自测题

1. **JWT 里的 Payload 能存密码或身份证号吗？**
   - 答：**绝对不能！** JWT 的 Header 和 Payload 只是 Base64URL 编码（不是加密），任何人都能解码看到内容；JWT 签名只保证「没被篡改」，不保证「内容保密」。
2. **为什么开启 `REQUIRE_AUTH=true` 后，旧手机需要重新登录一次？**
   - 答：因为同时轮换了 64 位新 `JWT_SECRET`，旧密钥签发的 Token 验签会返回 `401`，重新登录后拿到新密钥签发的 Token 即可恢复正常。

👉 继续学习下一概念：[04 · 微信 OAuth2 授权与手机短信验证码登录](04-oauth2-sms-login.md)
