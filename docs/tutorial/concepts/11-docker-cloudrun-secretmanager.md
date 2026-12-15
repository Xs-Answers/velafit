# 11 · Docker 容器化、Google Cloud Run、VPC 私有网络与 Secret Manager

> 返回主教程：[TUTORIAL.md](../../../TUTORIAL.md)

---

## 一、一句话大白话理解

- **Docker**：把你的 Python 代码、依赖库、系统环境全装进一个**标准集装箱（镜像）**。在我电脑上能跑，运到 Google Cloud 上一模一样也能跑，彻底告别「在我电脑上是好的」。
- **Google Cloud Run（Serverless 容器）**：免运维的云端码头。你把集装箱交给它，有用户访问时自动开机接客、人多时自动多开几个集装箱、没人时自动缩容省钱，还免费送你 `https://` 安全证书。
- **VPC Private IP（私有网络）**：企业级安全策略禁止数据库暴露公网 IP（防止黑客扫描暴力破解）。我们给 Cloud SQL（PostgreSQL 16）分配了**内网专属 IP（`10.16.0.3`）**，只有同一个 VPC 内网里的 Cloud Run 才能连上它，公网完全不可见！
- **Secret Manager（密钥保险箱）**：严禁把数据库密码、Qwen API Key、JWT 密钥写死在代码或 Git 里！全部放进 GCP 保险箱，Cloud Run 启动时安全挂载为环境变量。

---

## 二、VelaFit 云端生产拓扑图

```mermaid
flowchart TB
    Phone["小米 13 Ultra / 浏览器"] -->|HTTPS| CR["Google Cloud Run\nvelafit-api (asia-east1)"]
    CR -->|读取密钥| SM["GCP Secret Manager\nqwen-api-key / velafit-database-url\nvelafit-redis-url / velafit-jwt-secret\nvelafit-dashboard-token"]
    CR -->|Direct VPC Egress 内网| PG[("Cloud SQL PostgreSQL 16\nPrivate IP: 10.16.0.3")]
    CR -->|TLS rediss://| RD[("Upstash Redis\nTokyo asia-northeast1")]
    CR -->|ADC 内网令牌| GCS[("Private GCS Bucket\n2,648 动作素材")]
    CR -->|HTTPS| Qwen["DashScope Qwen-Plus / Qwen3-VL"]
```

---

## 三、在 VelaFit 项目里长什么样？

1. **生产镜像构建文件**：`design/velafit-app-live-app/Dockerfile`（以及独立仓库 `velafit-server/Dockerfile`）
   - 基于轻量 `python:3.12-slim`；
   - 内置 `HEALTHCHECK` 健康探针；
   - 启动命令先自动执行 `alembic upgrade head` 升级表结构，再启动 `uvicorn`。
2. **GCE 虚拟机备用方案**：`docker-compose.yml` + `Caddyfile`
   - 如果未来想迁到普通 Linux 虚拟机，一条 `docker compose up -d --build` 就能拉起 `FastAPI + PostgreSQL 16 + Redis 7 + Caddy 自动 HTTPS` 全家桶。

---

## 四、面试常问 & 自测题

1. **为什么把后端单独拆出一个 `velafit-server` 仓库，而不是直接拿整个 `VelaFit` 仓库去部署？**
   - 答：主仓库包含前端、设计稿和 Android 工程（几百 MB），而 Cloud Run 每次构建只需要后端代码和 `foods.json`（不到 2 MB）。独立仓库让镜像构建时间缩短、CI/CD 职责清晰、权限可控。

👉 继续学习下一概念：[12 · Git 协作与 GitHub Actions CI/CD 自动化流水线](12-github-actions-cicd.md)
