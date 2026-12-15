#!/usr/bin/env bash
# VelaFit 一键部署至 Google Cloud Run（自动开启 API、建桶配 CORS、授权限、构建并输出 HTTPS 地址）
# 用法：
#   ./scripts/deploy-gcp.sh <PROJECT_ID> [REGION] [SERVICE_NAME] [BUCKET_NAME]
# 示例：
#   ./scripts/deploy-gcp.sh my-velafit-project asia-east1

set -euo pipefail

PROJECT_ID="${1:-${GOOGLE_CLOUD_PROJECT:-}}"
REGION="${2:-asia-east1}"
SERVICE_NAME="${3:-velafit-api}"
BUCKET_NAME="${4:-${PROJECT_ID}-velafit-uploads}"
VERTEX_LOCATION="${VERTEX_LOCATION:-global}"
AI_MODEL="${AI_MODEL:-gemini-2.5-flash-lite}"
AI_ESCALATE_MODEL="${AI_ESCALATE_MODEL:-gemini-2.5-flash}"
FIRESTORE_ENABLED="${FIRESTORE_ENABLED:-false}"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "用法: $0 <PROJECT_ID> [REGION=asia-east1] [SERVICE_NAME=velafit-api] [BUCKET_NAME]" >&2
  exit 1
fi

if ! command -v gcloud >/dev/null 2>&1; then
  echo "错误：未找到 gcloud CLI，请先安装 Google Cloud SDK 并执行 gcloud auth login。" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "========================================"
echo " VelaFit GCP Cloud Run 一键部署"
echo " Project : ${PROJECT_ID}"
echo " Region  : ${REGION}"
echo " Service : ${SERVICE_NAME}"
echo " Bucket  : gs://${BUCKET_NAME}"
echo "========================================"

echo ""
echo "[1/5] 切换 gcloud 项目..."
gcloud config set project "${PROJECT_ID}" >/dev/null

echo ""
echo "[2/5] 开启必需的 Google Cloud APIs..."
APIS=(
  "run.googleapis.com"
  "cloudbuild.googleapis.com"
  "artifactregistry.googleapis.com"
  "aiplatform.googleapis.com"
  "storage.googleapis.com"
  "iamcredentials.googleapis.com"
)
if [[ "${FIRESTORE_ENABLED}" == "true" ]]; then
  APIS+=("firestore.googleapis.com")
fi
gcloud services enable "${APIS[@]}" --project "${PROJECT_ID}"

echo ""
echo "[3/5] 检查并创建 GCS 用户上传桶 + 配置 CORS..."
if ! gcloud storage buckets describe "gs://${BUCKET_NAME}" --project "${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud storage buckets create "gs://${BUCKET_NAME}" \
    --project "${PROJECT_ID}" \
    --location "${REGION}" \
    --uniform-bucket-level-access
else
  echo "  已存在桶 gs://${BUCKET_NAME}，跳过创建。"
fi

CORS_TMP="$(mktemp)"
trap 'rm -f "${CORS_TMP}"' EXIT
cat >"${CORS_TMP}" <<'EOF'
[
  {
    "origin": ["*"],
    "method": ["GET", "PUT", "HEAD", "OPTIONS"],
    "responseHeader": ["Content-Type", "Authorization", "x-goog-resumable"],
    "maxAgeSeconds": 3600
  }
]
EOF
gcloud storage buckets update "gs://${BUCKET_NAME}" --cors-file "${CORS_TMP}" --project "${PROJECT_ID}"

echo ""
echo "[4/5] 为 Cloud Run 默认服务账号授予 Vertex AI / GCS / V4 签名权限..."
PROJECT_NUMBER="$(gcloud projects describe "${PROJECT_ID}" --format='value(projectNumber)')"
SA_EMAIL="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
ROLES=(
  "roles/aiplatform.user"
  "roles/storage.objectAdmin"
  "roles/iam.serviceAccountTokenCreator"
)
if [[ "${FIRESTORE_ENABLED}" == "true" ]]; then
  ROLES+=("roles/datastore.user")
fi
for ROLE in "${ROLES[@]}"; do
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="${ROLE}" \
    --quiet >/dev/null
done

echo ""
echo "[5/5] 部署 Cloud Run 服务 (${SERVICE_NAME})..."
ENV_VARS="GOOGLE_CLOUD_PROJECT=${PROJECT_ID},VERTEX_LOCATION=${VERTEX_LOCATION},USER_MEDIA_BUCKET=${BUCKET_NAME},AI_PROVIDER=vertex,AI_MODEL=${AI_MODEL},AI_ESCALATE_MODEL=${AI_ESCALATE_MODEL},FIRESTORE_ENABLED=${FIRESTORE_ENABLED}"

(
  cd "${APP_ROOT}"
  gcloud run deploy "${SERVICE_NAME}" \
    --project "${PROJECT_ID}" \
    --region "${REGION}" \
    --source . \
    --allow-unauthenticated \
    --port 8080 \
    --memory 512Mi \
    --cpu 1 \
    --min-instances 0 \
    --max-instances 5 \
    --set-env-vars "${ENV_VARS}"
)

SERVICE_URL="$(gcloud run services describe "${SERVICE_NAME}" --project "${PROJECT_ID}" --region "${REGION}" --format='value(status.url)')"

echo ""
echo "========================================"
echo " 部署完成！"
echo " Cloud Run HTTPS : ${SERVICE_URL}"
echo " 健康检查        : ${SERVICE_URL}/api/health"
echo " 前端配置建议    : VITE_API_BASE=${SERVICE_URL}"
echo "========================================"
