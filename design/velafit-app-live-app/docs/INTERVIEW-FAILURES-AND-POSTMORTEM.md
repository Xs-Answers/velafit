# VelaFit 项目踩坑记录、失败复盘与排障方法论（面试加分复盘）

> 面试官非常看重候选人**遇到真实故障时的定位思路与止损能力**。本文档忠实记录了 VelaFit 项目开发与云端部署过程中踩过的 7 个真实问题，按「现象 → 根因 → 排查过程 → 修复方案 → 可复用经验」结构整理。

---

## 坑 1：AI 拍照识图总是不准，永远返回固定的「鸡胸肉 + 西兰花 + 番茄」

- **现象**：在手机/前端拍照识别任意食物，结果既不准确又常常雷同；后端单独测文字却正常。
- **根因（双重叠加）**：
  1. **旧视觉模型名在账号下已下线**：代码里写死了 `qwen-vl-plus`，实际请求阿里云百炼 DashScope 时返回 `HTTP 404: Model not exist (model_not_found)`。
  2. **前端静默兜底掩盖了云端失败**：前端 `recognizeMealInput()` 捕获异常后静默回退到本地 `offline-food-matcher`，当没有文字备注时直接返回写死的默认示例餐，导致用户误以为是 AI 识别不准，实际根本没调通云端视觉模型。
- **排查过程**：
  1. 编写最小复现脚本，用 `FastAPI TestClient` 直接把本地真实图片转 Base64 发给 `POST /api/recognize`，打印原始状态码与响应体，立刻捕获到 `HTTP 404 model_not_found`。
  2. 直接调用 `GET /compatible-mode/v1/models` 拉取当前 API Key 账号下实际可用的模型列表，发现可用视觉模型为 `qwen3-vl-plus`、`qwen3.8-omni-flash`。
- **修复方案**：
  - 将视觉主模型更新为 `qwen3-vl-plus`，并增加候选模型自动降级链（`qwen3-vl-plus` → `qwen3.8-omni-flash` → `qwen3.8-flash`）。
  - 在 `Scan.tsx` 增加明显的离线降级提示条：当 `res.provider === 'local-db'` 时明确提示「未连上 GCloud 云端 AI 服务器，当前为离线兜底结果」，并引导去设置页配置/测试服务器地址。
- **可复用经验**：**永远不要在核心 AI 链路里静默吞掉错误并伪装成正常结果**；上线前必须用真实图片（而非仅用文本）跑通端到端测试。

---

## 坑 2：复杂熟菜被本地营养库模糊匹配覆盖，导致热量偏低失真

- **现象**：模型识别出红烧/油炒/带酱汁的熟菜后，后端用模糊子串匹配（`q in fn`）去查 `foods.json`，把高油熟菜错误映射成了生食材或低脂食材，导致总热量失真。
- **根因**：早期 `_match_food_from_db()` 只要名称有子串包含就强行用库里每 100g 热量覆盖大模型估算值，忽略了烹饪用油和酱汁热量。
- **修复方案**：
  - 收紧营养库匹配策略为**仅精确名或精确别名匹配**，且仅在视觉模型未给出有效热量时兜底；
  - 强化视觉 Prompt，要求模型根据实际烹调方式与油脂单独列出或计入热量，并校验 `4*carb + 4*protein + 9*fat` 的一致性。
- **可复用经验**：在「大模型 + 规则库」混合架构中，要明确边界——规则库适合标准化单一原料，复杂非标熟菜应优先相信多模态模型的上下文估算。

---

## 坑 3：Android APK 打包后无法连接本地代理，导致云端功能全部离线

- **现象**：开发期 `pnpm dev` 通过 `vite.config.ts` 的 `/api -> http://127.0.0.1:8787` 代理一切正常，但同步到 Capacitor Android APK 后，所有 `/api/*` 请求全部失败。
- **根因**：Capacitor Android WebView 运行在设备内部的 `https://localhost`，并没有 Vite 开发代理，且构建时 `VITE_API_BASE` 为空字符串，导致请求发给了手机本地而非云端服务器。
- **修复方案**：
  - 将 FastAPI 后端容器化部署至 Google Cloud Run，获得公网 HTTPS 域名；
  - 前端新增运行时可动态修改的 `getApiBase()` / `setApiBase()`（优先读取 `localStorage`，回退到构建期 `VITE_API_BASE`），并在设置页提供「GCloud AI 服务器地址 + 一键测试连接（`/api/health`）」，避免每次改服务器地址都重新打包 APK。
- **可复用经验**：跨端 Hybrid App（Capacitor/Ionic）在设计网络层时，必须从第一天就区分「开发期同源代理」与「真机绝对 HTTPS 域名」，并预留运行时诊断入口。

---

## 坑 4：GCP Secret Manager 部署时的 API 启用与 IAM 权限阻塞

- **现象**：首次在 Google Cloud Run 挂载 API Key 时，直接创建 Secret 或让 Cloud Run 读取 Secret 会因未启用 Secret Manager API 或服务账号缺少权限而失败。
- **根因**：GCP 默认遵循最小权限原则，Cloud Run 的默认计算服务账号（`*-compute@developer.gserviceaccount.com`）默认没有读取 Secret Manager 的权限。
- **修复方案**：
  1. 先启用 Secret Manager API 并创建 Secret：`gcloud secrets create openai-api-key --data-file=-`；
  2. 显式绑定最小权限角色 `roles/secretmanager.secretAccessor` 给 Cloud Run 服务账号；
  3. 使用 `gcloud run services update velafit-api --update-secrets="OPENAI_API_KEY=openai-api-key:latest"` 滚动发布新 Revision。
- **可复用经验**：生产环境严禁把密钥写进 Dockerfile 或明文 `--set-env-vars`，使用 Secret Manager + 最小 IAM 绑定是云原生标准实践。

---

## 坑 5：`.env` 未提前写入 `.gitignore` 的密钥泄露风险

- **现象**：配置本地 `.env` 与 `backend/.env` 前检查 `.gitignore`，发现模板仓库漏掉了 `.env` 和 `*.db` 忽略规则；此外在调试阶段曾将明文 Key 粘贴在终端/聊天记录中。
- **修复方案**：
  - 第一时间在 `.gitignore` 中补充 `.env`、`backend/.env`、`backend/*.db`，阻断 git 误提交；
  - 线上统一改用 GCP Secret Manager 托管，并规划在项目公开前于百炼控制台轮换新 Key。
- **可复用经验**：任何项目引入密钥前的第 0 步永远是核对 `.gitignore` 并建立 `.env.example` 模板。

---

## 坑 6：快速重构引发的 TypeScript 类型错位与变量名遗漏

- **现象**：
  1. 在 `store.ts` 中写 `snapshot.cloudSyncEnabled`，`tsc --noEmit` 报错 `Property 'cloudSyncEnabled' does not exist on type 'VelaFitState'`（实际挂在 `snapshot.profile.cloudSyncEnabled` 下）；
  2. 在 `Nutrition.tsx` 中误用 `searchParams`（该文件内 `useSearchParams()` 解构变量名为 `params`）；
  3. 在 `Me.tsx` 替换顶部账号卡片按钮时残留了旧按钮的半截 JSX。
- **修复方案**：坚持每次改动后立即执行 `pnpm run build`（内含 `tsc --noEmit && vite build`），依靠 TypeScript 静态类型检查在编译期 100% 暴露并秒级修复。
- **可复用经验**：严格保留 `tsc --noEmit` 作为构建前置门禁，绝不跳过类型检查直接出包。

---

## 坑 7：CSS 局部替换残留孤立属性触发 Vite 压缩告警

- **现象**：`vite build` 虽然退出码为 0，但终端打印了 `warnings when minifying css: Expected identifier but found whitespace (z-index: 43;)`。
- **根因**：替换 `.tb-quick-backdrop` 样式块时，旧样式末尾的 6 行属性未被完整匹配删除，成为无选择器的孤立 CSS 声明。
- **修复方案**：根据构建告警定位到 `src/styles/components.css` 对应行号，清理孤立声明后重新构建，达到 **0 error、0 warning**。
- **可复用经验**：构建成功（exit 0）不等于无隐患，必须关注打包器输出的所有 Warning，尤其是 CSS/JS minifier 语法告警。

---

## 坑 8：GCP ADC 登录未勾选 `cloud-platform` 权限 Scope 导致认证失败

- **现象**：执行 `gcloud auth application-default login` 时报错 `https://www.googleapis.com/auth/cloud-platform scope is required but not consented`，后续 `set-quota-project` 也因 ADC 未建立而失败。
- **根因**：浏览器 OAuth 授权页中未勾选全部必需权限复选框（特别是 `cloud-platform`），且首次登录默认绑定到了其他历史配额项目。
- **修复方案**：重新执行 `gcloud auth application-default login` 并在授权页勾选全部权限，随后执行 `gcloud auth application-default set-quota-project velafit-fitness` 显式切换配额项目。
- **可复用经验**：本地调试 GCP SDK / CLI 时，务必确认「当前活跃账号」「活跃项目（`core/project`）」和「ADC 配额项目（`quota-project`）」三者一致。

---

## 坑 9：GCP 项目未绑定结算账号（Billing）引发全链路 403 / `FAILED_PRECONDITION`

- **现象**：运行 `deploy-gcp.ps1` 时，开启 Cloud Run / Cloud Build / Artifact Registry API、创建 GCS 桶全部报错 `UREQ_PROJECT_BILLING_NOT_FOUND` 与 `403 billing account disabled`，连带导致默认服务账号尚未生成（`Service account ... does not exist`）。
- **根因**：新项目 `velafit-fitness` 未关联结算账号，且个人免费/标准结算账号下已绑定的项目数达到上限。
- **修复方案**：安装 `gcloud` `beta` 组件，通过 `gcloud beta billing projects list` 查出占用配额的闲置项目，先 `unlink` 解绑旧项目，再 `gcloud beta billing projects link velafit-fitness --billing-account=<ACCOUNT_ID>` 绑定成功。
- **可复用经验**：GCP 的大部分 Serverless API 与默认计算服务账号都是在「首次绑定 Billing + 启用 API」后才自动初始化的，部署脚本出错时应优先看最先抛出的前置条件错误。

---

## 坑 10：Cloud Run 源码构建 `PERMISSION_DENIED`（默认服务账号缺少构建与 API 消费权限）

- **现象**：`gcloud run deploy --source .` 上传源码后在 Building Container 阶段失败，提示 `Build failed because the default service account is missing required IAM permissions` 以及 `roles/serviceusage.serviceUsageConsumer`。
- **根因**：新版 GCP Cloud Build / Cloud Run 默认使用 Compute Engine 默认服务账号执行容器构建，但该账号默认未授予构建角色与 Service Usage Consumer 角色。
- **修复方案**：显式授予两条最小权限绑定后重试即构建部署成功：
  - `roles/run.builder`
  - `roles/serviceusage.serviceUsageConsumer`
- **可复用经验**：云上 CI/CD 报错 `PERMISSION_DENIED` 时，直接看报错信息里提到的「具体服务账号 + 缺失的 role」，按需授权并等待 1~2 分钟 IAM 传播即可。

---

## 坑 11：组织策略拦截 `allUsers` 绑定 `roles/run.invoker`，导致接口无法公开访问

- **现象**：部署完 Cloud Run 后，为 `velafit-api` 绑定 `--member="allUsers" --role="roles/run.invoker"` 报错 `FAILED_PRECONDITION: One or more users named in the policy do not belong to a permitted customer, perhaps due to an organization policy`。
- **根因**：GCP 组织级策略（Domain Restricted Sharing）禁止向 `allUsers` 授予 IAM 角色。
- **修复方案**：改用 Cloud Run 原生开关 `gcloud run services update velafit-api --region=asia-east1 --no-invoker-iam-check`，直接放行无 IAM 鉴权的 HTTPS 请求（再由应用层自己的轻量 JWT 负责业务鉴权）。
- **可复用经验**：企业/组织级 GCP 账号常有 `iam.allowedPolicyMemberDomains` 限制，了解 `--no-invoker-iam-check` 能快速打通公开移动端 API。

---

## 坑 12：PowerShell 与 Bash 语法混用 + `pnpm` 下 `npx cap sync` 找不到模块

- **现象**：
  1. 在 Windows PowerShell 5.1 中执行 `export OPENAI_API_KEY=...` 或带提示符的 `$ gcloud ...` 直接报命令不存在；
  2. 在 `pnpm` 管理的项目中运行 `npx cap sync android` 报 `MODULE_NOT_FOUND`（无法解析 `.pnpm` 符号链接路径下的 `@capacitor/cli`）。
- **修复方案**：
  - PowerShell 下使用 `$var = "..."` 赋值与管道传值；
  - `pnpm` 仓库统一使用 `pnpm exec cap sync android`（或 `pnpm exec cap copy android`）替代 `npx`，成功在 1.2s 内完成 Android 资源同步。
- **可复用经验**：`pnpm` 采用严格非扁平 `node_modules` 结构，调用本地 CLI 工具应始终用 `pnpm exec` 而非 `npx`。

---

## 坑 13：Secret Manager API 未启用引发的连锁 404 与 Cloud Run 启动权限失败

- **现象**：第一次执行 `gcloud secrets create` 时因 `secretmanager.googleapis.com` 未启用失败；在后续命令里才点 `y` 启用 API，导致 `add-iam-policy-binding` 报 Secret `404 not found`，进而让 `gcloud run services update --update-secrets` 报 `Permission denied on secret`。
- **修复方案**：按严格顺序重新执行三步：
  1. `gcloud secrets create`（或 `versions add`）创建 Secret 版本；
  2. `gcloud secrets add-iam-policy-binding` 授予 Cloud Run 服务账号 `roles/secretmanager.secretAccessor`；
  3. `gcloud run services update --update-secrets` 挂载并发布新 Revision。
- **可复用经验**：云资源编排有严格依赖 DAG（启用 API → 创建资源 → 授予 IAM → 挂载服务），前一步失败必须先修前一步，不要带着失败状态继续执行后续命令。

---

## 坑 14：云端容器镜像版本与环境变量名错位（仍提示「未配置 AI KEY」且 `/api/state` 报 404）

- **现象**：在 Cloud Run 上通过 `gcloud run services update` 成功挂载了 `OPENAI_API_KEY`、`OPENAI_BASE_URL` 并更新了 `AI_PROVIDER=openai`、`MODEL_NAME=qwen-plus`，但 App 依然提示「未配置 AI KEY」，且查看日志发现 `PUT /api/state` 持续返回 `404`。
- **根因（通过 `gcloud run services logs read` 精准定位）**：
  1. 日志打印 `VelaFit API listening on http://0.0.0.0:8080` 与 `provider=openai model=qwen-plus escalate=gemini-2.5-flash foods=1780 exercises=23` —— 这说明线上 Cloud Run 运行的仍是**旧版 Node.js 镜像**（`server/index.mjs`），尚未用新版 FastAPI `Dockerfile` 重新构建镜像！
  2. 旧版 Node.js 服务端读取的 Key 环境变量名是 `AI_API_KEY` / `AI_BASE_URL`（不是 `OPENAI_API_KEY`），且其同步路由叫 `/api/sync`（没有 `/api/state` 和 `/api/roast`），所以一方面 `hasKey` 仍为 `false`（显示未配置 Key），另一方面前端请求的 `/api/state` 全部 404。
- **修复方案**：
  - 使用已更新为 FastAPI 的 `Dockerfile` 重新源码构建部署一次镜像：
    ```powershell
    gcloud run deploy velafit-api --source . --region=asia-east1 --no-invoker-iam-check --update-secrets="OPENAI_API_KEY=qwen-api-key:latest,OPENAI_BASE_URL=qwen-base-url:latest" --update-env-vars="OPENAI_MODEL=qwen-plus,OPENAI_VISION_MODEL=qwen3-vl-plus"
    ```
- **可复用经验**：`gcloud run services update` **只会更新配置，不会重新构建代码镜像**；排查云端接口 404 或环境变量不生效时，第一时间看 `gcloud run services logs read` 的启动日志，确认线上跑的到底是不是最新镜像。

---

## 坑 15：PowerShell 管道写入 GCP Secret Manager 自动附带 `\r\n`，导致云端请求报 `Invalid non-printable ASCII character in URL, '\r'`

- **现象**：Cloud Run 新版 FastAPI 已部署成功且 `/api/health` 显示 `aiConfigured: true`，但拍照识别依然降级为示例餐；直接调用线上 `POST /api/recognize` 返回 `HTTP 502`：`Invalid non-printable ASCII character in URL, '\r' at position 49`。
- **根因**：Windows PowerShell 中 `$qwenBaseUrl | gcloud secrets create ... --data-file=-` 会自动在字符串末尾追加 `\r\n`（CRLF）；后端代码读取 `OPENAI_BASE_URL` 时只调用了 `.rstrip("/")` 而未先 `.strip()`，导致 URL 末尾残留 `\r\n`，被 `httpx` 判定为非法 URL 字符拒绝发包。
- **修复方案**：
  - 后端所有环境变量读取统一做 `.strip().rstrip("/")` 清洗（同时防护 `OPENAI_BASE_URL`、`OPENAI_API_KEY`、`OPENAI_MODEL`、`OPENAI_VISION_MODEL`）；
  - PowerShell 写入 Secret 时最佳实践应使用 `[System.Text.Encoding]::UTF8.GetBytes($val)` 或无换行方式避免写入 CRLF。
- **可复用经验**：**永远对来自环境变量与 Secret Manager 的外部配置做 `.strip()` 防御性清洗**，跨平台（Windows 写 Secret → Linux 容器读 Secret）时 CRLF 是极其隐蔽的高频线上坑。


