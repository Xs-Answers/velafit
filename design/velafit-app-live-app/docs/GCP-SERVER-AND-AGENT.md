# VelaFit × Google Cloud 服务端架构与 AI Agent 接入指南

> 适用项目：`design/velafit-app-live-app`（React + Vite + Capacitor 9 Android APK）  
> 核心目标：把当前仅限本机 `127.0.0.1:8787` 的单文件识别服务升级为 **Google Cloud Serverless 生产架构**，打通 **用户图片直传**、**饮食/训练数据持久化**、**动作 GIF 云端加速瘦身**，并通过 **Vertex AI / Agent Engine** 接入真正可用的 **VelaFit AI 营养与训练教练 Agent**。

---

## 一、总体架构设计（兼顾 VelaFit 现有架构原则）

本方案严格延续 `HANDOFF.md` 中的核心架构决策：
1. **抗幻觉红线不变**：大模型与 Agent **永远不直接计算或编造 kcal**，只输出结构化的「食物名 + 克数 + 置信度」，通过 **Tool（函数调用）** 查询 `foods.json`（1,780 条营养库）由代码确定性计算热量与三大营养素。
2. **极简 Serverless，零闲置成本**：使用 **Cloud Run** 托管容器（无流量时缩容至 0），直接复用并平滑演进现有的 `server/` Node.js 代码，无需维护虚拟机（GCE）和 Nginx 证书续期。
3. **一次解决 APK 两大痛点**：
   - `/api/recognize` 从本机相对路径升级为 Cloud Run HTTPS 域名（解决 APK 内拍照卡死问题）；
   - 将 122.8 MB 动作演示 GIF 托管至 **Cloud Storage + Cloud CDN**，APK 体积直接从 167.8 MB 降至 ~25 MB。

```mermaid
flowchart LR
    subgraph Android["VelaFit Android App (Capacitor 9)"]
        Cam["拍照/相册<br/>压缩至 1024px WebP/JPEG"]
        UI["饮食 / 运动 / 洞察 / AI 教练"]
    end

    subgraph GCP["Google Cloud Platform"]
        Auth["Firebase Auth<br/>+ App Check (Play Integrity)"]
        CR["Cloud Run<br/>VelaFit API + Agent Orchestrator<br/>(Node.js 22 / TypeScript)"]
        GCS_U["Cloud Storage (私有桶)<br/>用户餐食原图 & 贴纸缩略图"]
        GCS_M["Cloud Storage (公开桶 + CDN)<br/>1,324 动作演示 GIF (122.8 MB)"]
        FS["Cloud Firestore<br/>用户档案 / 饮食 / 训练 / Agent记忆"]
        SM["Secret Manager<br/>API Keys / Signing Config"]

        subgraph AI["Vertex AI (同区域低延迟内网调用)"]
            Gem["Gemini 2.5 Flash / Pro<br/>多模态餐食识别 (直读 gs://)"]
            Agent["VelaFit Coach Agent<br/>(Google ADK / Vertex AI Agent Engine)"]
            Tools["确定性 Tools<br/>1. lookup_food_db (1780条)<br/>2. calc_nutrition<br/>3. query_user_logs<br/>4. build_workout_plan"]
        end
    end

    UI -->|"1. 鉴权 Token"| Auth
    Cam -->|"2. POST /api/uploads/sign"| CR
    CR -->|"3. 返回 V4 签名直传 URL"| Cam
    Cam -->|"4. PUT 图片直传 (不经 API 中转)"| GCS_U
    UI -->|"5. POST /api/recognize (传 gcsUri)"| CR
    CR -->|"6. 多模态识别"| Gem
    GCS_U -.->|"gs:// 内网零流量直读"| Gem
    UI -->|"7. POST /api/agent/chat (SSE 流式)"| CR
    CR --> Agent
    Agent <--> Tools
    Tools <--> FS
    CR <--> FS
    CR -.-> SM
    UI -->|"按需加载动作 GIF"| GCS_M
```

---

## 二、为什么放弃 Base64 直传，改用 Cloud Storage 签名直传？

当前 `server/index.mjs` 采用把图片转成 Base64 塞进 JSON 请求体的方式（上限 8 MB）。在移动端弱网和生产环境有三个硬伤：
- Base64 体积膨胀 **33%**，手机移动网络上传慢且容易超时；
- 图片没有持久化，刷新后食物贴纸丢失，无法在「饮食日历」和「我的相册」回顾历史餐食；
- 图片流经业务服务器内存，高并发下容易 OOM。

### 推荐链路：GCS V4 Signed URL 直传 + Vertex AI `gs://` 原生读取

1. **客户端压缩**：App 端用 Canvas / 原生插件将照片压到长边 `1024px`、WebP/JPEG 质量 `0.82`（约 120–250 KB），同时本地生成 `180×180` 圆形食物贴纸预览实现「零等待」UI 展示。
2. **申请上传凭证**：客户端携带用户 Token 调用 `POST /api/uploads/sign`，服务端校验配额后生成 5 分钟有效的 **GCS V4 Signed URL**（限定 `Content-Type` 与最大文件大小 `<= 5 MB`）。
3. **客户端直传 GCS**：客户端直接 `PUT` 到该 Signed URL，图片安全落入私有桶 `gs://velafit-user-media/u/{uid}/meals/{yyyy-mm}/{uuid}.jpg`。
4. **通知后端识别 / 落库**：客户端调用 `POST /api/recognize`，只传 `{ gcsUri, meal, note }`（请求体不足 200 字节！）。
5. **Vertex AI 直读 `gs://`**：Google Cloud 上 **Vertex AI Gemini 支持直接传 `fileData: { fileUri: "gs://...", mimeType: "image/jpeg" }`**，模型在 GCP 骨干网内直接读图，无需后端再下载转码，延迟降低 40%+。
6. **历史查看**：前端展示历史餐食贴纸时，后端批量返回带 1 小时有效期的只读 Signed URL（或通过 Cloud CDN Signed Cookie 加速）。

---

## 三、Google Cloud 基础设施搭建步骤（可直接执行）

> 区域选择建议：如果主要面向国内/亚洲用户，优先选择 `asia-east1`（台湾）或 `asia-northeast1`（东京）或 `asia-southeast1`（新加坡）；Vertex AI Gemini 模型在 `us-central1` 和 `global` 端点覆盖最全，Cloud Run 可放 `asia-east1`，Vertex AI 调用 `global` 端点。

### 1. 初始化项目与启用必要 API

```bash
# 安装并登录 Google Cloud CLI 后执行
export PROJECT_ID="velafit-fitness-prod"
export REGION="asia-east1"

gcloud projects create $PROJECT_ID --name="VelaFit Fitness"
gcloud config set project $PROJECT_ID
gcloud config set run/region $REGION

# 绑定结算账号后，一次性开启所需服务
gcloud services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  storage.googleapis.com \
  firestore.googleapis.com \
  aiplatform.googleapis.com \
  secretmanager.googleapis.com \
  firebase.googleapis.com
```

### 2. 创建 Cloud Storage 存储桶（用户图桶 + 动作素材桶）

```bash
# 1) 用户私有图片桶（餐食照片、头像、体态打卡图）
gcloud storage buckets create gs://${PROJECT_ID}-user-media \
  --location=$REGION \
  --uniform-bucket-level-access \
  --public-access-prevention

# 配置跨域 CORS（允许 Capacitor WebView https://localhost 与本地开发域直传）
cat > cors.json <<'EOF'
[
  {
    "origin": ["https://localhost", "capacitor://localhost", "http://127.0.0.1:5274"],
    "method": ["PUT", "GET", "HEAD", "OPTIONS"],
    "responseHeader": ["Content-Type", "x-goog-content-length-range"],
    "maxAgeSeconds": 3600
  }
]
EOF
gcloud storage buckets update gs://${PROJECT_ID}-user-media --cors-file=cors.json

# 2) 动作演示 GIF 公开只读桶（把 APK 里的 122.8 MB videos 搬上云）
gcloud storage buckets create gs://${PROJECT_ID}-exercise-media \
  --location=$REGION \
  --uniform-bucket-level-access

gcloud storage buckets add-iam-policy-binding gs://${PROJECT_ID}-exercise-media \
  --member="allUsers" \
  --role="roles/storage.objectViewer"

# 上传本地已拉取的动作素材，并设置 1 年强缓存
gcloud storage cp -r design/velafit-app-live-app/public/media/videos/* \
  gs://${PROJECT_ID}-exercise-media/videos/ \
  --cache-control="public, max-age=31536000, immutable"
```

### 3. 初始化 Firestore 数据库（Native 模式）

```bash
gcloud firestore databases create --location=$REGION --type=firestore-native
```

推荐集合结构（直接对齐 VelaFit 四屏自洽要求）：

| 集合路径 | 核心字段 | 对应页面 |
| --- | --- | --- |
| `users/{uid}` | `profile`（性别/身高/当前体重/目标体重/活动量）、`dailyLimits`（kcal/碳水/蛋白/脂肪目标）、`settings`（单位/主题/图标） | 引导 4 屏、我的、首页 |
| `users/{uid}/meals/{mealId}` | `date`（YYYY-MM-DD）、`mealType`（早餐/午餐/晚餐/加餐）、`photoGcsUri`、`items[]`（foodId/name/grams/kcal/macros）、`totals`、`note`、`createdAt` | 饮食、首页、饮食日历、洞察 |
| `users/{uid}/workouts/{sessionId}` | `date`、`planId`、`title`、`durationSec`、`totalVolumeKg`、`kcalBurned`、`intensity(1-5)`、`exercises[]`（每组重量/次数） | 运动、训练中/完成、首页、洞察 |
| `users/{uid}/plans/{planId}` | `name`、`mode`（fixed/cycle）、`defaultRestSec`、`days[7]`（动作列表与目标组次） | 运动、计划编辑器 |
| `users/{uid}/metrics/{yyyy-mm-dd}` | `weightKg`、`waterMl`、`steps`、`sleepMin`（可由 Android Health Connect 同步写入） | 首页、数据洞察 |
| `users/{uid}/agentSessions/{sid}` | `messages[]`、`summary`、`updatedAt` | AI 饮食洞察 / 智能教练 |

### 4. 配置最小权限服务账号（Service Account）

```bash
gcloud iam service-accounts create velafit-api-sa --display-name="VelaFit Cloud Run API"

SA_EMAIL="velafit-api-sa@${PROJECT_ID}.iam.gserviceaccount.com"

# 允许生成 Signed URL（需要 Service Account Token Creator）与读写用户图片桶
gcloud projects add-iam-policy-binding $PROJECT_ID --member="serviceAccount:${SA_EMAIL}" --role="roles/iam.serviceAccountTokenCreator"
gcloud storage buckets add-iam-policy-binding gs://${PROJECT_ID}-user-media --member="serviceAccount:${SA_EMAIL}" --role="roles/storage.objectAdmin"

# 允许读写 Firestore 与调用 Vertex AI
gcloud projects add-iam-policy-binding $PROJECT_ID --member="serviceAccount:${SA_EMAIL}" --role="roles/datastore.user"
gcloud projects add-iam-policy-binding $PROJECT_ID --member="serviceAccount:${SA_EMAIL}" --role="roles/aiplatform.user"
```

---

## 四、服务端核心代码改造（基于现有 `server/` 演进）

在 `design/velafit-app-live-app/server/` 中引入官方轻量 SDK：
- `@google-cloud/storage`（生成 V4 Signed URL）
- `@google-cloud/firestore`（业务数据持久化）
- `@google/genai`（统一支持 Vertex AI 与 Gemini Developer API，且原生支持多模态 + Function Calling）
- `firebase-admin`（验证客户端 Firebase ID Token，支持匿名登录转正式账号，做到「打开即用、零门槛」）

### 1. 图片直传签名接口（`POST /api/uploads/sign`）

```js
import { Storage } from '@google-cloud/storage'
import { randomUUID } from 'node:crypto'

const storage = new Storage()
const USER_BUCKET = process.env.USER_MEDIA_BUCKET

export async function signMealPhotoUpload(uid, contentType = 'image/jpeg') {
  const allowed = ['image/jpeg', 'image/webp', 'image/png']
  if (!allowed.includes(contentType)) throw new Error('不支持的图片格式')

  const ext = contentType.split('/')[1] === 'jpeg' ? 'jpg' : contentType.split('/')[1]
  const ym = new Date().toISOString().slice(0, 7)
  const objectPath = `u/${uid}/meals/${ym}/${randomUUID()}.${ext}`
  const file = storage.bucket(USER_BUCKET).file(objectPath)

  const [uploadUrl] = await file.getSignedUrl({
    version: 'v4',
    action: 'write',
    expires: Date.now() + 5 * 60 * 1000, // 5 分钟有效
    contentType,
    extensionHeaders: {
      'x-goog-content-length-range': '1024,5242880' // 限制 1KB ~ 5MB
    }
  })

  return {
    uploadUrl,
    gcsUri: `gs://${USER_BUCKET}/${objectPath}`,
    objectPath,
    expiresInSec: 300
  }
}
```

### 2. Vertex AI 级联识别（直读 `gs://` + 低置信度自动升级）

填补 `HANDOFF.md` 中「级联升级未接」的缺口：先用 `gemini-2.5-flash-lite`（极速低价）识别，若 `confidence < 0.55` 或存在 `unmatched` 食材，自动升级到 `gemini-2.5-flash` 重跑并带入多菜盘拆解提示词。

```js
import { GoogleGenAI } from '@google/genai'

// 在 Cloud Run 上自动使用挂载的 Service Account（ADC），无需明文 API Key！
const ai = new GoogleGenAI({
  vertexai: true,
  project: process.env.GOOGLE_CLOUD_PROJECT,
  location: process.env.VERTEX_LOCATION ?? 'global'
})

async function recognizeMealFromGcs({ gcsUri, mimeType = 'image/jpeg', note, model }) {
  const parts = []
  if (gcsUri) parts.push({ fileData: { fileUri: gcsUri, mimeType } })
  parts.push({ text: note ? `补充说明：${note}` : '识别画面中所有食物并拆分食材与克数。' })

  const resp = await ai.models.generateContent({
    model,
    contents: [{ role: 'user', parts }],
    config: {
      systemInstruction: SYSTEM_PROMPT, // 沿用 server/providers.mjs 的抗幻觉提示词，严禁模型报热量
      temperature: 0.2,
      responseMimeType: 'application/json'
    }
  })
  return { text: resp.text, usage: resp.usageMetadata ?? {} }
}

export async function recognizeWithCascade(payload) {
  // 第一档：极速低价模型
  const fast = await recognizeMealFromGcs({ ...payload, model: 'gemini-2.5-flash-lite' })
  const fastParsed = parseAndMatchLocalFoodDb(fast.text) // 沿用 server/lib.mjs 查 1,780 条食物库

  const lowConfidence = fastParsed.items.some((i) => (i.confidence ?? 0) < 0.55)
  const hasUnmatched = fastParsed.unmatched.length > 0

  if (!lowConfidence && !hasUnmatched && fastParsed.items.length > 0) {
    return { ...fastParsed, model: 'gemini-2.5-flash-lite', escalated: false }
  }

  // 第二档：置信度低或未命中食物库 → 自动升级强模型
  const strong = await recognizeMealFromGcs({ ...payload, model: 'gemini-2.5-flash' })
  const strongParsed = parseAndMatchLocalFoodDb(strong.text)
  return { ...strongParsed, model: 'gemini-2.5-flash', escalated: true }
}
```

---

## 五、通过 Google Cloud 接入 AI Agent（VelaFit 吃+练智能教练）

单纯的「拍照识别」只是一个单轮 API；通过 **Google Cloud Vertex AI + Agent Development Kit (ADK)**，可以把 VelaFit 升级成真正懂用户数据的全能 Agent，一次性盘活目前 4 处写死的「假 AI」入口：

| App 内场景 | 现状 | 接入 Agent 后的真实体验 |
| --- | --- | --- |
| 饮食页「AI 饮食洞察」卡片 | 写死的一段话 | 每日实时读取当日已摄入宏量与晚间剩余预算，给出具体到「清蒸鱼 150g + 杂粮饭半碗」的晚餐方案 |
| 拍照识别「多菜/模糊追问」 | 单轮返回，错了只能重拍 | Agent 主动反问「汤喝完了吗？米饭大概是半碗还是满碗？」，用户语音/文字回复一句即重算 |
| 运动页「生成智能训练计划」 | 死按钮（跳回 `/workout`） | 用户说「每周 4 练、在家只有哑铃、想改善圆肩」，Agent 调用动作库（1,324 条）直接生成结构化周计划写入 PlanEditor |
| 洞察页「周报 / 月报分析」 | 三段写死文案 | Agent 拉取近 7/30 天体重曲线、训练容量与热量缺口，自动诊断平台期与肌群失衡 |

### 两种 Google Cloud Agent 落地路线选择

| 方案 | 适用阶段 | 架构特点 |
| --- | --- | --- |
| **路线 A：Cloud Run 内置 Tool-Calling Agent（推荐首发）** | 个人/小团队 MVP，1 周上线 | 直接在 Node.js Cloud Run 服务里用 `@google/genai` 的 Function Calling 循环 + Firestore 存会话记忆；零额外学习成本、SSE 流式输出极快、与现有 `foods.json`/`exercises.json` 同进程共享内存 |
| **路线 B：Google ADK + Vertex AI Agent Engine（托管 Agent）** | 中后期多 Agent 协同、需要评估与观测 | 使用 Python/TypeScript **Google ADK** 定义多智能体（`NutritionAgent` + `CoachAgent` + `SupervisorAgent`），一键部署到 **Vertex AI Agent Engine**，原生获得 Sessions、Memory Bank、Cloud Trace 全链路追踪与自动评估 |

### 路线 A 核心 Tool 定义（Node.js + `@google/genai`）

```js
import { Type } from '@google/genai'

export const VELAFIT_AGENT_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'search_food_nutrition',
        description: '从 VelaFit 本地 1,780 条权威食物库查询每 100g 热量和三大营养素，并按克数精确计算',
        parameters: {
          type: Type.OBJECT,
          properties: {
            foodName: { type: Type.STRING, description: '食物中文名，如 鸡胸肉、牛肉面' },
            grams: { type: Type.NUMBER, description: '估算或用户指定的克数' }
          },
          required: ['foodName', 'grams']
        }
      },
      {
        name: 'get_user_daily_status',
        description: '读取用户指定日期的已摄入热量、碳水/蛋白/脂肪、剩余预算、饮水与今日训练状态',
        parameters: {
          type: Type.OBJECT,
          properties: {
            date: { type: Type.STRING, description: 'YYYY-MM-DD 格式日期' }
          },
          required: ['date']
        }
      },
      {
        name: 'search_exercises',
        description: '从 1,324 条动作库按目标肌群和器械检索标准动作，返回合法的 exerciseId 列表',
        parameters: {
          type: Type.OBJECT,
          properties: {
            bodyPart: { type: Type.STRING, description: '部位：back/chest/upper legs/shoulders/waist 等' },
            equipment: { type: Type.STRING, description: '器械：barbell/dumbbell/body weight/cable 等' },
            limit: { type: Type.NUMBER }
          }
        }
      },
      {
        name: 'save_workout_plan',
        description: '将生成的结构化每周训练计划保存为草稿或直接应用到用户的训练计划表',
        parameters: {
          type: Type.OBJECT,
          properties: {
            planName: { type: Type.STRING },
            mode: { type: Type.STRING, enum: ['fixed', 'cycle'] },
            defaultRestSec: { type: Type.NUMBER },
            daysJson: { type: Type.STRING, description: '7 天安排的 JSON 字符串' }
          },
          required: ['planName', 'mode', 'daysJson']
        }
      }
    ]
  }
]
```

### 路线 B：Google ADK 多 Agent 架构示例（Python，部署至 Vertex AI Agent Engine）

若需要独立的 AI 教练微服务，可用 Google ADK 定义子 Agent 分工：

```python
# agent/velafit_coach/agent.py
from google.adk.agents import Agent

nutrition_agent = Agent(
    name="nutrition_specialist",
    model="gemini-2.5-flash",
    description="负责餐食图片分析、份量追问、营养缺口计算与饮食搭配建议",
    instruction=(
        "你是 VelaFit 营养师。严禁自己心算热量，必须调用 search_food_nutrition 工具获取精确数值。"
        "结合用户当日剩余预算给出可执行、符合中餐习惯的建议。"
    ),
    tools=[search_food_nutrition, get_user_daily_status, log_meal_record],
)

trainer_agent = Agent(
    name="workout_coach",
    model="gemini-2.5-flash",
    description="负责制定周期训练计划、替换不适动作、分析训练容量与肌群平衡",
    instruction=(
        "你是 VelaFit 力量与体能教练。推荐动作时必须调用 search_exercises 返回库中真实存在的动作 ID，"
        "不得编造动作 ID。"
    ),
    tools=[search_exercises, get_workout_history, save_workout_plan],
)

root_agent = Agent(
    name="velafit_root_coach",
    model="gemini-2.5-flash",
    description="VelaFit 吃+练总教练，统一路由饮食与训练问题并综合体态趋势",
    sub_agents=[nutrition_agent, trainer_agent],
)
```

一键部署到 Vertex AI Agent Engine：

```bash
pip install google-adk google-cloud-aiplatform[adk,agent_engines]
adk deploy agent_engine \
  --project=$PROJECT_ID \
  --region=us-central1 \
  --staging_bucket=gs://${PROJECT_ID}-adk-staging \
  --display_name="velafit-coach-agent" \
  agent/velafit_coach
```

Cloud Run API 只需调用 Agent Engine 的 REST/SDK 端点，以 **SSE（Server-Sent Events）** 流式转发给 Android App，前端即可像 ChatGPT/Gemini 一样逐字流式吐字，并渲染结构化的「食物卡片 / 一键导入训练计划按钮」。

---

## 六、Cloud Run 容器化与一键部署

### 1. `Dockerfile`（放在 `design/velafit-app-live-app/server/Dockerfile`）

```dockerfile
FROM node:22-slim
WORKDIR /app

# 只拷贝服务端所需文件与两份权威 JSON 数据底座
COPY server/package.json server/pnpm-lock.yaml* ./
RUN npm install --omit=dev

COPY server/ ./server/
COPY public/data/foods.json ./public/data/foods.json
COPY public/data/exercises.json ./public/data/exercises.json

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

CMD ["node", "server/index.mjs"]
```

> 注意：`server/index.mjs` 第 126 行目前监听 `'127.0.0.1'`，部署到 Cloud Run **必须改为 `'0.0.0.0'`** 且监听 `process.env.PORT ?? 8080`，否则容器健康检查会失败。

### 2. 一键构建并发布到 Cloud Run

```bash
cd design/velafit-app-live-app

gcloud run deploy velafit-api \
  --source . \
  --region $REGION \
  --service-account $SA_EMAIL \
  --allow-unauthenticated \
  --memory 512Mi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 10 \
  --concurrency 40 \
  --set-env-vars="GOOGLE_CLOUD_PROJECT=${PROJECT_ID},VERTEX_LOCATION=global,USER_MEDIA_BUCKET=${PROJECT_ID}-user-media,EXERCISE_CDN_BASE=https://storage.googleapis.com/${PROJECT_ID}-exercise-media"
```

部署完成后会得到固定 HTTPS 地址，例如：  
`https://velafit-api-xxxxxxxx-de.a.run.app`

### 3. Android App 前端对接（彻底解决 APK 无法识别的问题）

在 `design/velafit-app-live-app/.env.production` 中配置：

```bash
VITE_API_BASE=https://velafit-api-xxxxxxxx-de.a.run.app
VITE_MEDIA_CDN=https://storage.googleapis.com/velafit-fitness-prod-exercise-media
```

并在 `src/lib/api.ts` 封装统一请求层（自动附加 Firebase Auth Token + App Check Token）：

```ts
const API_BASE = import.meta.env.VITE_API_BASE ?? ''

export async function uploadAndRecognizeMeal(blob: Blob, meal: string, note = '') {
  // 1) 申请 GCS 签名 URL
  const signRes = await fetch(`${API_BASE}/api/uploads/sign`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await getIdToken()}` },
    body: JSON.stringify({ contentType: blob.type || 'image/jpeg' })
  }).then((r) => r.json())

  // 2) 直传 Google Cloud Storage
  const putRes = await fetch(signRes.uploadUrl, {
    method: 'PUT',
    headers: { 'content-type': blob.type || 'image/jpeg' },
    body: blob
  })
  if (!putRes.ok) throw new Error('图片上传失败，请检查网络')

  // 3) 触发 Vertex AI 识别 + 本地营养库对齐 + Firestore 落库
  return fetch(`${API_BASE}/api/recognize`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await getIdToken()}` },
    body: JSON.stringify({ gcsUri: signRes.gcsUri, meal, note })
  }).then((r) => r.json())
}
```

---

## 七、安全防护与成本预算（个人开发者防账单爆炸清单）

### 必做安全 4 件套
1. **Firebase App Check（Play Integrity）**：防止别人反编译你的 APK 拿走 Cloud Run URL 刷爆你的 Vertex AI 额度。
2. **用户级配额 + 全局限流**：除了每 IP 限流，增加 Firestore/Redis 的 `uid` 每日识别次数上限（例如免费版每用户每日 30 次拍照 + 50 次 Agent 对话），保护免费定位不被脚本滥用。
3. **GCS 生命周期规则**：未保存的临时识别图片打上 `tmp/` 前缀，配置 7 天自动过期删除；已保存餐食图 90 天后自动转 Nearline 低频存储。
4. **GCP Billing Budget Alert**：在 Google Cloud Console 设置 \$5 / \$15 / \$30 三级预算告警邮件，防止异常死循环烧钱。

### 月度成本估算（1,000 日活 / 个人与种子用户阶段）

| 服务 | 免费额度 / 单价 | 种子阶段（100 DAU）预估月费 |
| --- | --- | --- |
| **Cloud Run** | 每月 200 万次请求 + 18 万 vCPU 秒免费 | **\$0** |
| **Cloud Storage** | 5 GB 标准存储免费（美国区），亚洲区约 \$0.023/GB | **\$0.2 – \$1** |
| **Firestore** | 每天 5 万读 / 2 万写 / 1 GB 存储免费 | **\$0** |
| **Vertex AI Gemini 2.5 Flash-Lite / Flash** | 单次食物识图 ~\$0.0002–0.0006；Agent 对话 ~\$0.0005/轮 | **\$2 – \$6** |
| **合计** | 全部 Serverless 按量计费 | **约 \$3 – \$8 / 月** |
