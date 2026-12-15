# VelaFit 项目成功实践、核心架构与技术栈复盘（求职 / 面试向）

> 本文档整理了 **VelaFit（吃与练 AI 饮食与运动记录 App）** 从前端交互重构、多模态 AI 食物热量识别、FastAPI 数据库与 JWT 鉴权，到 Google Cloud Run + Secret Manager 生产部署全过程中的成功实践与核心技术亮点，便于复盘与面试展示。

---

## 一、项目整体技术架构

```text
[ Android APK (Capacitor 9) / Mobile Web (React 18 + TypeScript + Vite) ]
        │  1. 运行时动态 API Base + Bearer JWT 自动携带
        │  2. Canvas 图像压缩 / Plog 与贴纸客户端 PNG 合成
        ▼  HTTPS (CORS + JSON)
[ Google Cloud Run: velafit-api (Docker + Python 3.12 + FastAPI + Uvicorn) ]
        ├── /api/auth/*      轻量 HS256 JWT 注册 / 登录 / 设备游客登录
        ├── /api/state       全量状态读写同步（防抖 500ms + 启动拉取）
        ├── /api/plogs       食物 Plog 关系型 CRUD
        ├── /api/recognize   通义千问 Qwen3-VL-Plus 多模态识图 + 热量/宏量估算
        ├── /api/roast       通义千问 Qwen-Plus 多风格结构化 JSON 锐评与回怼
        └── /api/foods       1,780 条食物营养库检索
        │
        ├──► [ SQLAlchemy ORM -> SQLite (velafit.db) / 可无缝切换 PostgreSQL ]
        └──► [ GCP Secret Manager (openai-api-key) -> 阿里云百炼 DashScope API ]
```

### 核心技术栈清单
- **前端与跨端**：React 18、TypeScript、React Router 6、Vite 5、Capacitor 9（Android 原生打包）、CSS Variables（Apple Liquid Glass 液态玻璃双主题）、HTML5 Canvas 2D。
- **后端与数据库**：Python 3.12、FastAPI、Uvicorn、SQLAlchemy 2.0、Pydantic v2、httpx（异步 HTTP 客户端）、SQLite（兼容 PostgreSQL/MySQL）。
- **鉴权与安全**：RFC 7519 标准 `HS256` JWT、`PBKDF2-HMAC-SHA256` 加盐密码哈希（120,000 轮迭代）、GCP Secret Manager + IAM 最小权限原则（`roles/secretmanager.secretAccessor`）。
- **AI 与多模态**：阿里云百炼 DashScope（OpenAI 兼容协议）、`qwen3-vl-plus`（视觉识图与份量热量估算）、`qwen-plus`（结构化 JSON 饮食锐评与多轮回怼）。
- **云原生与部署**：Docker（`python:3.12-slim`）、Google Cloud Run（无服务器弹性托管）、`gcloud` CLI 自动化部署。

---

## 二、核心工程亮点与成功经验（可直接用于简历 / STAR 面试）

### 1. Liquid Glass 悬浮单气泡导航与全局手势系统
- **设计目标**：对标 iOS 26 液态玻璃极简体验，减少底部导航对移动端内容区的遮挡，同时支持单手流畅切页与返回。
- **实现方案**：
  - **单图标气泡折叠/展开**（`src/components/index.tsx`、`src/styles/components.css`）：默认收起为左下角 `58px` 纯图标液态玻璃圆球，仅展示当前页图标；点击后平滑展开 4 键导航胶囊条，切换页面后自动收起并触发弹性轮换动效。外层栏使用 `pointer-events: none` 穿透，确保中间空白区域不阻挡页面滑动。
  - **分组 `+` 快捷浮层**：点击右下角 `+` 圆球弹出按「饮食 / 运动与记录」分组的毛玻璃卡片（左字右彩色圆标）。
  - **全局左滑返回上一页手势**（`src/App.tsx`）：封装 `SwipeLeftBackHandler`，结合水平位移阈值（`dx < -76px`）、横纵比判定（`|dx| > |dy| * 1.65`）与交互元素穿透检测（自动避让 `<input type="range">` 滑块、表单输入及横向滚动容器），滑动时在屏幕右侧渲染实时跟手胶囊提示。

### 2. 多模态 AI 拍照识图算热量闭环（Qwen3-VL-Plus + 1,780 营养库）
- **实现流程**：
  1. **拍照直达**：首页、饮食页、`+` 菜单的「拍照识别」入口统一跳转 `/scan?source=camera`，自动唤起相机并提供即时拍照启动台。
  2. **端侧预压缩**：`compressImageFile()` 使用 `createImageBitmap` + Canvas 将照片压缩至最长边 `1024px`、JPEG `0.82` 质量，大幅降低移动网络上传体积与首字延迟。
  3. **云端高精度视觉识别**（`backend/main.py` -> `POST /api/recognize`）：
     - 视觉模型采用 `qwen3-vl-plus`，并内置多模型降级链（`qwen3-vl-plus` → `qwen3.8-omni-flash` → `qwen3.8-flash`）。
     - Prompt 明确要求结合烹饪方式（清炒/红烧/油炸/酱汁）、餐具比例估算克数与热量，且强制满足 `kcal ≈ 4*carb + 4*protein + 9*fat` 营养一致性约束。
     - **实测效果**：对复杂沙拉碗真图成功识别出 7 项细分食材（含黑橄榄、混合杂蔬粒、3g 拌入橄榄油），总热量估算 `364 kcal`，准确度高。
  4. **纠错修改与自然语言重算闭环**（`src/pages/Scan.tsx`）：
     - 支持点击照片锚点/食材胶囊调克数（`-50g/-10g/+10g/+50g` 步进、滑块、整餐 `0.5x/1.5x` 缩放）、1,780 营养库替换/补加、手动编辑营养值，以及完整的 **撤销操作栈（Undo History）**。
     - 复刻柔光「食物描述」卡片：用户修改自然语言描述后可一键重新触发 `qwen-plus` 重新拆解估算。

### 3. Nosh 手绘卡通 Plog 与 AI 食物锐评交互引擎
- **Nosh 风格手绘 Plog 卡片与贴纸导出**：
  - 结合 `Nosh` 手绘粗线条涂鸦视觉（四角取景框角标、粗笔星芒、双弧涂鸦、奶油手账描边与和纸胶带）与 `VelaFit` 极简白边抠图贴纸视图，支持一键切换。
  - 在饮食页新增 **全天饮食 Plog 工作室**（`src/components/DailyPlogStudio.tsx`），提供 **小票出纸风（Printing…）/ 金属夹便签风 / 风景氛围手绘风 / Nosh 卡通风** 4 套模板；全部使用 **HTML5 Canvas 2D 纯客户端合成高清 PNG**，零服务端渲染成本，秒级导出分享图与透明底白边食物贴纸。
- **AI 食物锐评与多轮回怼闭环**（`src/lib/plogRoast.ts` + `POST /api/roast`）：
  - 支持 **毒舌锐评 / 硬核教练 / 温柔夸夸** 3 种人设切换，后端通过 `response_format: { type: "json_object" }` 约束 `qwen-plus` 稳定输出 `{ score, badge, text, tip }` 结构化 JSON。
  - 支持「换一条」「印到 Plog 上」「一键回怼/辩解（AI 二次反击）」。
  - **脏状态联动（Stale Detection）**：用户一旦修改食材或份量，锐评区自动提示「营养已变更 · 点击重新锐评」，保证点评与真实营养数据严格一致。

### 4. FastAPI 关系型数据库持久化 + 轻量 JWT 鉴权
- **数据库建模**（`backend/models.py`）：将原本仅存在浏览器 `localStorage` 的数据落库为 5 张规范关系表：
  - `user_accounts`（用户账号与游客标识）
  - `user_states`（档案、课表、扩展配置）
  - `meal_plogs`（每日各餐 Plog、食材 JSON、画风、标签、锐评 JSON 及冗余汇总热量/碳蛋脂字段，便于 SQL 统计分析）
  - `daily_metrics`（每日步数、饮水、睡眠、体重）
  - `workout_logs`（训练打卡日志）
- **轻量零依赖标准 JWT**（`backend/auth.py`）：基于 Python 标准库实现 RFC 7519 `HS256` JWT 与 `PBKDF2-HMAC-SHA256` 密码哈希，提供注册、登录、设备游客一键登录与 `Bearer Token` 自动隔离不同用户数据。
- **端云协同同步策略**（`src/lib/store.ts`）：前端保留 `localStorage` 作为离线优先缓存（Offline-First），启动时异步从数据库 Hydrate 恢复，本地状态变更采用 **500ms 防抖写入** `PUT /api/state`，兼顾弱网/离线体验与多端数据持久性。

### 5. Google Cloud Run + Secret Manager 生产部署实战
- **无服务器容器化**（`Dockerfile`）：基于 `python:3.12-slim` 构建轻量镜像，仅拷贝 `backend/` 与 `public/data/foods.json`，监听 Cloud Run 注入的 `${PORT:-8080}`。
- **完整的 GCP 基础设施与 IAM 编排**：
  - **ADC 认证与配额项目绑定**：`gcloud auth application-default login` + `gcloud auth application-default set-quota-project velafit-fitness`。
  - **结算账号（Billing）命令行治理**：通过 `gcloud beta billing accounts list`、`projects unlink`、`projects link` 释放闲置项目配额并绑定目标项目。
  - **细粒度 IAM 最小权限配置**：为默认计算服务账号按需授予 `roles/run.builder`（源码构建容器）、`roles/serviceusage.serviceUsageConsumer`（消费项目 API 与配额）、`roles/storage.objectAdmin`（GCS 上传桶）、`roles/iam.serviceAccountTokenCreator`（V4 签名 URL）以及 `roles/secretmanager.secretAccessor`（读取密钥）。
  - **绕过组织策略的公开访问配置**：面对 GCP 组织策略拦截 `allUsers` 的 `roles/run.invoker` 绑定，使用 `gcloud run services update velafit-api --region=asia-east1 --no-invoker-iam-check` 成功开启公开访问。
- **密钥安全管理（面试高分点）**：
  - 不将 API Key 硬编码进镜像或明文环境变量，而是存入 **GCP Secret Manager**（`qwen-api-key`、`qwen-base-url`）；
  - 使用 `gcloud run services update velafit-api --region=asia-east1 --update-secrets="OPENAI_API_KEY=qwen-api-key:latest,OPENAI_BASE_URL=qwen-base-url:latest"` 动态挂载到线上 Revision，实现密钥轮换零代码改动。
- **线上可观测性与日志排障**：熟练使用 `gcloud run services logs read velafit-api --region=asia-east1 --limit=50` 实时验证容器启动参数、当前生效的 `provider/model` 与 HTTP 状态码（如 `GET 200 /api/health`、`OPTIONS 204`、`PUT 404`）。
- **App 内动态云端切换**：在设置页提供「GCloud AI 服务器地址」运行时配置与 `/api/health` 连通性测试，无需重新打包 APK 即可切换测试/生产后端。

---

## 三、面试高频追问与参考回答要点

1. **为什么 AI 识图和锐评要放在后端（Cloud Run）而不是前端直接调用？**
   - 安全层面：防止大模型 API Key 暴露在前端 JS/APK 反编译产物中导致盗刷；
   - 架构层面：后端可统一做模型降级链（`qwen3-vl-plus` → 备选模型）、Prompt 迭代（无需发版即可调优识别精度）、营养库二次校验、限流与日志监控。
2. **如何保证前端状态频繁变化（如拖动克数滑块）时不会打爆后端数据库？**
   - 克数滑块拖动过程只更新内存状态并做 500ms 防抖（Debounce）合并同步，仅在用户停顿后发送一次 `PUT /api/state`，同时通过 `isHydratingFromDb` 标志位避免拉取回填触发循环写回。
3. **为什么同时保留 `localStorage` 和 FastAPI 数据库？**
   - 移动端（尤其是 Android WebView）存在弱网或冷启动场景，本地缓存保证首屏 0ms 秒开与离线可用，云端数据库保证跨设备同步与数据不丢失，形成 Offline-First 体验。
4. **如何解决全局「左滑返回」与页面内横向滚动/滑块的冲突？**
   - 在 `touchstart` 阶段沿 DOM 祖先链向上检测：若命中 `INPUT`/`TEXTAREA` 或 `overflow-x: auto|scroll` 且 `scrollWidth > clientWidth` 的横向滚动容器，直接标记 `blocked = true` 放行原生交互；同时通过 `|dx| > |dy| * 1.65` 过滤垂直滚动误触。
