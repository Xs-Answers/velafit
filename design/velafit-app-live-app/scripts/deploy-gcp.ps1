<#
.SYNOPSIS
  VelaFit 一键部署至 Google Cloud Run（自动开启 API、创建 GCS 直传桶并配置 CORS、授予 IAM 权限、构建并输出 HTTPS 地址）。
.EXAMPLE
  .\scripts\deploy-gcp.ps1 -ProjectId "my-velafit-project" -Region "asia-east1"
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$ProjectId,

  [string]$Region = 'asia-east1',
  [string]$ServiceName = 'velafit-api',
  [string]$BucketName = '',
  [string]$VertexLocation = 'global',
  [string]$AiModel = 'gemini-2.5-flash-lite',
  [string]$AiEscalateModel = 'gemini-2.5-flash',
  [switch]$EnableFirestore
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
  throw '未找到 gcloud CLI，请先安装 Google Cloud SDK 并执行 gcloud auth login。'
}

$AppRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
if (-not $BucketName) {
  $BucketName = "$ProjectId-velafit-uploads"
}
$FirestoreFlag = if ($EnableFirestore) { 'true' } else { 'false' }

Write-Host "========================================" -ForegroundColor Cyan
Write-Host " VelaFit GCP Cloud Run 一键部署" -ForegroundColor Cyan
Write-Host " Project : $ProjectId"
Write-Host " Region  : $Region"
Write-Host " Service : $ServiceName"
Write-Host " Bucket  : gs://$BucketName"
Write-Host "========================================" -ForegroundColor Cyan

Write-Host "`n[1/5] 切换 gcloud 项目..." -ForegroundColor Yellow
gcloud config set project $ProjectId | Out-Null

Write-Host "`n[2/5] 开启必需的 Google Cloud APIs..." -ForegroundColor Yellow
$apis = @(
  'run.googleapis.com',
  'cloudbuild.googleapis.com',
  'artifactregistry.googleapis.com',
  'aiplatform.googleapis.com',
  'storage.googleapis.com',
  'iamcredentials.googleapis.com'
)
if ($EnableFirestore) {
  $apis += 'firestore.googleapis.com'
}
gcloud services enable @apis --project $ProjectId

Write-Host "`n[3/5] 检查并创建 GCS 用户上传桶 + 配置 CORS..." -ForegroundColor Yellow
$bucketExists = $true
try {
  gcloud storage buckets describe "gs://$BucketName" --project $ProjectId 2>$null | Out-Null
} catch {
  $bucketExists = $false
}
if (-not $bucketExists) {
  gcloud storage buckets create "gs://$BucketName" `
    --project $ProjectId `
    --location $Region `
    --uniform-bucket-level-access
} else {
  Write-Host "  已存在桶 gs://$BucketName，跳过创建。"
}

$corsTempFile = Join-Path ([System.IO.Path]::GetTempPath()) "velafit-gcs-cors-$([guid]::NewGuid().ToString('N')).json"
@'
[
  {
    "origin": ["*"],
    "method": ["GET", "PUT", "HEAD", "OPTIONS"],
    "responseHeader": ["Content-Type", "Authorization", "x-goog-resumable"],
    "maxAgeSeconds": 3600
  }
]
'@ | Set-Content -Path $corsTempFile -Encoding UTF8

try {
  gcloud storage buckets update "gs://$BucketName" --cors-file $corsTempFile --project $ProjectId
} finally {
  if (Test-Path $corsTempFile) { Remove-Item $corsTempFile -Force }
}

Write-Host "`n[4/5] 为 Cloud Run 默认服务账号授予 Vertex AI / GCS / V4 签名权限..." -ForegroundColor Yellow
$projectNumber = (gcloud projects describe $ProjectId --format='value(projectNumber)').Trim()
$saEmail = "$projectNumber-compute@developer.gserviceaccount.com"
$roles = @(
  'roles/aiplatform.user',
  'roles/storage.objectAdmin',
  'roles/iam.serviceAccountTokenCreator'
)
if ($EnableFirestore) {
  $roles += 'roles/datastore.user'
}
foreach ($role in $roles) {
  gcloud projects add-iam-policy-binding $ProjectId `
    --member="serviceAccount:$saEmail" `
    --role=$role `
    --quiet | Out-Null
}

Write-Host "`n[5/5] 部署 Cloud Run 服务 ($ServiceName)..." -ForegroundColor Yellow
$envVars = @(
  "GOOGLE_CLOUD_PROJECT=$ProjectId",
  "VERTEX_LOCATION=$VertexLocation",
  "USER_MEDIA_BUCKET=$BucketName",
  "AI_PROVIDER=vertex",
  "AI_MODEL=$AiModel",
  "AI_ESCALATE_MODEL=$AiEscalateModel",
  "FIRESTORE_ENABLED=$FirestoreFlag"
) -join ','

Push-Location $AppRoot
try {
  gcloud run deploy $ServiceName `
    --project $ProjectId `
    --region $Region `
    --source . `
    --allow-unauthenticated `
    --port 8080 `
    --memory 512Mi `
    --cpu 1 `
    --min-instances 0 `
    --max-instances 5 `
    --set-env-vars $envVars
} finally {
  Pop-Location
}

$serviceUrl = (gcloud run services describe $ServiceName --project $ProjectId --region $Region --format='value(status.url)').Trim()

Write-Host "`n========================================" -ForegroundColor Green
Write-Host " 部署完成！" -ForegroundColor Green
Write-Host " Cloud Run HTTPS : $serviceUrl" -ForegroundColor Green
Write-Host " 健康检查        : $serviceUrl/api/health"
Write-Host " 前端配置建议    : VITE_API_BASE=$serviceUrl"
Write-Host "========================================" -ForegroundColor Green
