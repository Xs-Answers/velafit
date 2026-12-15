# 01 · HTTP、RESTful API 与 FastAPI 异步四层架构

> 返回主教程：[TUTORIAL.md](../../../TUTORIAL.md)

---

## 一、一句话大白话理解

- **HTTP**：手机 App（点菜的顾客）和云服务器（后厨）之间沟通用的**标准点菜语言**。
- **RESTful API**：按「名词 + 动作」整理好的**标准菜单**（`GET` 查、`POST` 增、`PUT/PATCH` 改、`DELETE` 删）。
- **FastAPI**：Python 里写后厨接口最现代、最快的**框架**，自带数据校验（Pydantic）和自动接口文档（`/docs`）。
- **异步（`async / await`）**：服务员把点菜单交给后厨后，**不傻等菜炒好**，立刻去招待下一桌客人；菜好了再回来端菜。

---

## 二、为什么需要它？

没有后端 API，App 里的数据只能存在手机本地（换手机就丢、没法调用云端大模型 Key、没法保护敏感密钥）。
而如果把所有后端代码都写在一个几百行的文件里，后期加功能就会变成「牵一发动全身」的屎山代码。因此企业级项目普遍采用 **四层架构**。

---

## 三、核心原理图解（VelaFit 企业级四层架构）

```mermaid
flowchart LR
    C["手机 App / 浏览器\n(HTTP 请求)"] --> R["1. Router 路由层\nrouters/*.py\n接收请求/校验参数/鉴权"]
    R --> S["2. Service 业务层\nservices/*.py\n编排逻辑/调大模型/算热量"]
    S --> Repo["3. Repository 数据访问层\nrepositories/velafit_repo.py\n封装 SQL 查询与 user_id 隔离"]
    Repo --> M["4. Model 模型层\nmodels/entities.py\n映射 PostgreSQL 表结构"]
    M --> DB[("PostgreSQL 16")]
```

---

## 四、在 VelaFit 项目里长什么样？

打开这几个文件对着看（从外到内）：
1. **入口与中间件**：`design/velafit-app-live-app/backend/app/main.py`
   - 挂载了 `CORSMiddleware`（允许手机 WebView 和网页跨域访问）。
   - 注册了 `request_id_and_timing` 中间件：给每个请求自动打上 `X-Request-ID` 和 `X-Process-Time-Ms` 响应头，排查线上慢请求非常有用。
2. **数据校验 DTO**：`design/velafit-app-live-app/backend/app/schemas/dto.py`
   - 用 Pydantic v2 定义请求体，例如 `SmsSendRequest(phone: str = Field(min_length=11, max_length=20))`——前端传错类型时 FastAPI 自动拦截并返回 `422`。
3. **路由层**：`design/velafit-app-live-app/backend/app/routers/`
   - `auth.py`（登录注册）、`agent.py`（AI 教练）、`core_api.py`（饮食/状态/识图/素材代理）、`dashboard.py`（数据看板）。
4. **依赖注入（`Depends`）**：`design/velafit-app-live-app/backend/app/routers/deps.py`
   - 路由函数只要写 `uid: str = Depends(resolve_user_id)`，FastAPI 就会自动先去校验 JWT Token 并提取出当前用户 ID，业务代码完全不用重复写鉴权逻辑。

---

## 五、面试常问 & 自测题

1. **为什么 FastAPI 用 `async def` 性能更高？**
   - 答：因为后端 90% 的耗时都在 **I/O 等待**（等 PostgreSQL 返回、等 Redis 返回、等 Qwen 大模型返回）。`async/await` 在等待 I/O 时把 CPU 让给其他并发请求，单进程就能扛住高并发。
2. **四层架构各层的职责边界是什么？**
   - 答：Router 管 HTTP 协议与入参校验；Service 管核心业务规则；Repository 管数据库读写与租户隔离；Model 只定义表结构。

👉 继续学习下一概念：[02 · PostgreSQL、SQLAlchemy 2.0 Async 与 Alembic 迁移](02-postgresql-sqlalchemy-alembic.md)
