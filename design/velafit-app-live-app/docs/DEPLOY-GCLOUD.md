# VelaFit Enterprise Backend · Google Cloud (GCloud) 部署指南

本文档涵盖 **GCE 虚拟机（Docker Compose 全家桶）** 与 **Cloud Run（Serverless 容器）** 两种生产部署方案。

---

## 方案 A：GCE 虚拟机 + Docker Compose（推荐 · 最省钱可控）

包含：`FastAPI (uvicorn 2 workers)` + `PostgreSQL 16` + `Redis 7` + `Caddy (自动 HTTPS)`，容器启动时自动执行 `alembic upgrade head`。

### 1. 在 GCloud VM 安装 Docker

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
```

### 2. 配置生产环境变量

在 `design/velafit-app-live-app/` 下创建 `.env`：

```env
POSTGRES_DB=velafit
POSTGRES_USER=velafit
POSTGRES_PASSWORD=换成强随机密码
JWT_SECRET=换成64位随机密钥
REQUIRE_AUTH=false

# 微信开放平台（未申请前保持 WECHAT_MOCK_ENABLED=true）
WECHAT_APP_ID=
WECHAT_APP_SECRET=
WECHAT_WEB_APP_ID=
WECHAT_WEB_APP_SECRET=
WECHAT_REDIRECT_URI=https://api.your-domain.com/me
WECHAT_MOCK_ENABLED=true

# 大模型 API（填任意一个即可，不填则自动走本地确定性引擎）
OPENAI_API_KEY=sk-xxx
OPENAI_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
OPENAI_MODEL=qwen-plus
OPENAI_VISION_MODEL=qwen3-vl-plus
```

### 3. 一键启动与验证

```bash
cd design/velafit-app-live-app
docker compose up -d --build
curl http://127.0.0.1:8080/api/v1/health
```

> 若绑定了域名，取消 `Caddyfile` 中的域名注释并放行 GCP 防火墙 `80/443` 端口，Caddy 会自动申请并续期 Let's Encrypt HTTPS 证书。

---

## 方案 B：Google Cloud Run + Cloud SQL / 外部 PostgreSQL

```bash
cd design/velafit-app-live-app

gcloud run deploy velafit-api \
  --source . \
  --region asia-east1 \
  --allow-unauthenticated \
  --set-env-vars "DATABASE_URL=postgresql+asyncpg://user:pass@host:5432/velafit,JWT_SECRET=你的强密钥,WECHAT_MOCK_ENABLED=true,OPENAI_API_KEY=sk-xxx"
```

---

## App / 前端连接你的 GCloud 服务器

1. **构建期配置**：在 `design/velafit-app-live-app/.env` 设置 `VITE_API_BASE=https://你的GCloud域名`，执行 `pnpm build && npx cap sync android`。
2. **运行期热切**：打开 App →「设置」→「云端服务器地址」，输入 `https://你的GCloud域名` 点击「测试连接」→「保存并启用」。
