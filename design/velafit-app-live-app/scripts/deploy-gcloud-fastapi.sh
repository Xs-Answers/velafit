#!/usr/bin/env bash
# 一键部署 VelaFit FastAPI + Qwen-VL 食物识别后端到 Google Cloud Run
# 用法:
#   export OPENAI_API_KEY="你的Qwen_API_Key"
#   export JWT_SECRET="你的随机JWT密钥"
#   bash scripts/deploy-gcloud-fastapi.sh <GCP_PROJECT_ID> [asia-east1] [velafit-api]

set -euo pipefail

PROJECT_ID="${1:?请提供 GCP PROJECT_ID}"
REGION="${2:-asia-east1}"
SERVICE_NAME="${3:-velafit-api}"

if [ -z "${OPENAI_API_KEY:-}" ]; then
  echo "请先 export OPENAI_API_KEY=你的通义千问Key" >&2
  exit 1
fi

gcloud run deploy "${SERVICE_NAME}" \
  --project "${PROJECT_ID}" \
  --region "${REGION}" \
  --source . \
  --allow-unauthenticated \
  --memory 1Gi \
  --cpu 1 \
  --timeout 60 \
  --set-env-vars "OPENAI_API_KEY=${OPENAI_API_KEY},OPENAI_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1,OPENAI_MODEL=qwen-plus,OPENAI_VISION_MODEL=qwen3-vl-plus,JWT_SECRET=${JWT_SECRET:-velafit-prod-jwt-secret},REQUIRE_AUTH=false"

echo "✅ 部署完成！将上面输出的 Service URL 填入 App「设置 -> GCloud AI 服务器地址」或构建环境变量 VITE_API_BASE 即可。"
