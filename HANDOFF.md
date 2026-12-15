# 交接文档 · VelaFit（吃 + 练）

> 接手方：Antigravity。这份文档假设你**没有**任何上文记忆，读完应该能：跑起来、改对地方、不踩已知的坑。
> 生成时间：2026-09；**2026-12 更新**：当前主线是 React 18 + FastAPI 后端（18 条路由，含 `/agent`），线上跑在 GCP Cloud Run。架构、Agent 与运维细节以根目录 `PROJECT-AND-SERVER-OVERVIEW.md` 为准；本文中标为「历史记录」的章节仅作背景参考。
> 工作区：`C:\Users\Answers\Desktop\VelaFit`

---

## 一、这是什么

一个从 iOS 安装包逆向还原出来的健身饮食 App：**17 屏界面 + 可运行的 React 应用 + 拍照识别热量 + 可安装的 Android APK**。
原 App 是 `com.ziheng.velafit` 1.3.1，本项目只还原界面与业务逻辑，**全部功能免费**（原产品的会员/订阅/付费墙已全部移除，不要加回去）。

三样交付物：

| 交付物 | 位置 | 形态 |
| --- | --- | --- |
| 设计包 | `design/velafit-app-live/` | 17 屏静态 HTML，可在设计台里逐屏微调 |
| 应用 | `design/velafit-app-live-app/` | React 18 + Vite 5 + TS 前端（18 条路由：17 屏 + `/agent`）+ FastAPI 后端（`backend/`） |
| Android 包 | `design/velafit-app-live-app/android/` | Capacitor 9 原生工程，已出过 167.8 MB 的 debug APK（历史数字） |

后端说明：当前生产与默认本地后端是 FastAPI（`backend/`，端口 8787）；旧版 Node 后端 `server/index.mjs` 仍保留，用 `pnpm dev:node-api` 单独启动，默认端口 8788。

---

## 二、30 秒上手

```bash
# 1) 后端 FastAPI（端口 8787；不配 key 走本地规则兜底）
cd design/velafit-app-live-app
python -m pip install -r backend/requirements.txt
pnpm dev:api                  # → http://127.0.0.1:8787/api/v1/health（等价 pnpm dev:fastapi）

# 2) 前端（Vite，端口 5274；/api 代理到 8787）
pnpm install
pnpm dev                      # → http://127.0.0.1:5274

# 3) 生成缺失的数据（重要，见第六节）
pnpm build:foods              # 食物营养库 → public/data/foods.json
node scripts/build-exercises.mjs   # 动作库 → public/data/exercises.json
pnpm fetch:media              # 动作素材 → public/media/

# 4) 验证
python -m pytest backend/tests -q
python -m backend.evals.agent_eval --mode local
node_modules/.bin/tsc --noEmit -p tsconfig.json
pnpm build

# 5) 打 APK（需要 JDK 21 + Android SDK，见第七节坑 1–4）
pnpm build && npx cap sync android
cd android && gradlew.bat assembleDebug --no-daemon
```

环境变量（FastAPI 后端，全部可选；完整模板见 `backend/.env.example`）：

| 变量 | 作用 | 示例 |
| --- | --- | --- |
| `OPENAI_API_KEY` / `AI_API_KEY` | 大模型密钥（不配则本地兜底） | `sk-xxx` |
| `OPENAI_BASE_URL` / `AI_BASE_URL` | OpenAI 兼容端点 | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| `OPENAI_MODEL` / `AI_AGENT_MODEL` | 对话模型 | `qwen-plus` |
| `OPENAI_VISION_MODEL` | 视觉模型 | `qwen3-vl-plus` |
| `DATABASE_URL` | 数据库连接串 | 默认本地 SQLite；生产 PostgreSQL |
| `JWT_SECRET` | JWT 签名密钥 | 不设置时进程启动随机生成；生产必须显式设置 |
| `REQUIRE_AUTH` | 是否强制登录 | 本地 `false`；线上 `true` |
| `PORT` | 服务端口 | 默认 `8787` |

旧版 Node 后端用 `pnpm dev:node-api` 启动（端口 8788，环境变量名是 `AI_API_KEY` / `AI_BASE_URL` 等），不再作为默认开发入口。

---

## 三、目录地图

```
VelaFit/                                     ← 工作区根（就是仓库根）
├─ design/
│  ├─ velafit-app-live/                      设计包：17 屏静态稿（视觉唯一真相）
│  │   ├─ *.html                          17 屏，含多状态（详见第五节）
│  │   ├─ tokens.css / app.css / components.css
│  │   ├─ icons.svg
│  │   └─ handoff/HANDOFF.md              设计包自己的交接说明（更细的屏级说明）
│  └─ velafit-app-live-app/                  ★ 主工程
│     ├─ src/pages/                       页面（17 屏 + Agent 页）
│     ├─ src/components/                  Statusbar / Tabbar / MotionUI / 业务组件
│     ├─ src/lib/                         api / store / auth / native / exercises
│     ├─ backend/                         ★ FastAPI 后端（生产使用）
│     │   ├─ app/                         main / routers / services / models / repositories / core
│     │   ├─ tests/                       pytest
│     │   ├─ evals/                       Agent 评测与压测
│     │   ├─ alembic/                     数据库迁移
│     │   └─ mcp_server.py                MCP stdio Server
│     ├─ server/                          旧版 Node 后端（保留，独立端口 8788）
│     ├─ scripts/                         数据与素材生成、APK、部署脚本
│     ├─ docs/                            各阶段设计/评测/部署文档
│     ├─ android/                         Capacitor 原生工程
│     └─ public/                          data/（foods 跟踪、exercises 生成物）、media/（素材，gitignore）
├─ data/raw/                              食物 CSV 原始数据（food_bank.csv 等）
├─ docs/                                  架构、评测、教程、面试资料
├─ PROJECT-AND-SERVER-OVERVIEW.md         当前架构 / Agent / 云端运维总览
├─ .github/workflows/android-debug-apk.yml  CI 出 APK
├─ .github/workflows/ci-backend.yml      CI 跑 pytest + Agent 评测
├─ TUTORIAL.md                            零基础全栈教程
└─ HANDOFF.md                             ← 你在看的这页
```

**另一个工作区**（不在本仓库）：`C:\Users\Answers\Desktop\VELAFIT-ipa\` —— IPA 样本、解包、抽取产物、还原报告、
以及私密仓库 `Xs-Answers/velafit-ipa`。**APK 是从 `VelaFit` 这个目录打出来的**，不是从那里。
只有当你要重新抽取原始素材/文案时才需要它，日常开发不用碰。

---

## 四、当前状态（以下「能用 / 缺口」为 2026-09 历史快照）

### 能用（已验证）

| 功能 | 状态 | 证据 |
| --- | --- | --- |
| 17 屏界面与路由 | ✅ | `src/App.tsx` 17 条路由 |
| 首页「按天/按周/按月」同屏切换 + `?period=` 深链 | ✅ | 9 个状态，截图验证 |
| 饮食页 7 天切换 + 食物贴纸 + 添加面板（文字/拍照/结果） | ✅ | 截图验证 |
| 运动页 7 天切换（训练日/休息日） | ✅ | 截图验证 |
| 洞察页按周/按月/按年 | ✅ | 3 个状态 |
| 动作库 1,324 条 + 中文名 + 详情动图 | ✅ | 分页与搜索可用 |
| 识别 API（mock 模式） | ✅ | 牛肉面 480 g → 720 kcal，端到端 1 ms |
| APK 构建链 | ✅ | `app-debug.apk` 167.8 MB，`app.velafit.fitness`，minSdk 26 |
| 设计稿 ↔ 应用像素一致 | ✅ | 17 屏里 16 屏 **0.0%**，动作库 1.0%（仅缩略图未加载） |

### 半成品 / 有明确缺口

| 项 | 现状 | 缺什么 |
| --- | --- | --- |
| APK 里的拍照识别 | ❌ 不可用 | 后端地址还是相对路径 `/api/recognize`，APK 里没有 Vite 代理，必须换成线上绝对地址 |
| 识别结果持久化 | ❌ 内存态 | 保存只进 React state，刷新即丢；需要落库 |
| 份量编辑 | ⚠️ 死按钮 | 结果卡上的「改份量」没有交互，需要接克数滑杆并重算 |
| 食材重选 | ⚠️ 死按钮 | 「换食材」应接食物库搜索（1,780 条已在库，缺一个 `/api/foods?q=`） |
| 级联升级 | ⚠️ 未接 | 低置信度自动换强模型重跑，代码里有 `PRICE` 表但没触发逻辑 |
| 多菜盘 | ❌ 未做 | 现在整盘当一个整体识别；多菜需要检测+分割（见 `docs/AI-FRAMEWORK.md`） |
| CI 出包 | ⚠️ 可跑但内容空 | `exercises.json` 未进 git，CI 打出来的包动作库 0 条 |

---

## 五、架构决策（**不要推翻**，每条都有原因）

1. **设计包是视觉唯一真相。** 改样式先改 `design/velafit-app-live/*.html`，再同步到应用。反向改会让两层漂移。
2. **一屏 N 态用状态表达，不复制文件。** 设计包用 `<html data-state="...">` + `<meta name="dsh-states">`，
   应用用 React state + 深链参数。新增「按月/按年/某一天」时**加状态，不加页面**。
3. **模型只出「食物名 + 克数 + 置信度」，热量本地算。** 这是抗幻觉的核心设计：
   模型换厂商、涨价、胡说都不影响热量数字（热量 = 每 100 g × 克数，1,780 条食物库）。
   **不要**为了省事让模型直接返回 kcal。
4. **页面级 CSS 作用域**：每页一个 `.css`，选择器统一加 `.p-<slug>` 前缀。新增页面照做，别用全局选择器。
5. **数字必须自洽**：首页摄入 = 饮食页四餐之和 = 洞察页日均来源；运动页训练日 = 计划编辑器安排。
   改任何一处，四屏一起改。
6. **第三方素材不进 git**：字体、动作图片/GIF、生成的动作库 JSON 全部 gitignore，用脚本本地生成。
7. **不吃掉 44 px / 对比度 / nowrap 这些约束**：它们是自动体检的检查项，破了就会被判不合格。
8. **设计包默认状态必须与历史基线一致**：新增交互只能通过「新状态」或「新元素」加，不能改默认态的像素。
9. **后端刻意不引框架**：`node:http` 单文件 200 行，限流/缓存/错误都在里面。加依赖前先问值不值。
10. **全部功能免费**：没有会员、订阅、价格、试用、权限锁。不要在 UI 里加任何付费相关文案。

---

## 六、数据与生成物（**最容易踩的坑**）

| 文件 | 在 git 里？ | 体积 | 生成方式 | 缺了会怎样 |
| --- | --- | --- | --- | --- |
| `public/data/exercises.json` | ❌ | 1.6 MB | `node scripts/build-exercises.mjs` | 动作库 0 条，空白页 |
| `public/data/foods.json` | ✅ | 358 KB | `pnpm build:foods` | 识别结果匹配不到食物，全进 `unmatched` |
| `public/media/images` | ❌ | 8.5 MB | `pnpm fetch:media` | 缩略图空白 |
| `public/media/videos` | ❌ | 122.8 MB | `pnpm fetch:media` | 详情页无动图 |
| `public/assets/fonts/` | ❌ | ~34 MB | 从 IPA 抽取（在 VELAFIT-ipa 工作区） | 字体回退系统栈，观感变差 |
| `android/local.properties` | ❌ | — | 手写 `sdk.dir=...` | Gradle 报 SDK 找不到 |

`build-exercises.mjs` 与 `build-foods.mjs` 依赖仓库根 `data/raw/` 下的原始 CSV/JSON
（`food_bank.csv`、`nutrients_data_cn.csv` 已进 git；外部动作数据集体积较大，未进 git，需要时按脚本说明自行获取）。

---

## 七、已经付过学费的坑（按领域，都是实测）

### Android / APK

1. **`platforms;android-37` 不存在** —— SDK 仓库里叫 `platforms;android-37.0`（还有 37.1 / 37.2）。
2. **`compileSdk` 不能降到 36** —— `androidx.core:core-ktx:1.19.1` 强制 ≥ 37，否则 `checkDebugAarMetadata` 直接失败。
3. **Gradle wrapper 下载 TLS 超时** —— 已改成 `distributionUrl=file\:///C:/Android/cache/gradle-9.8.2-bin.zip`；
   换机器用腾讯镜像 `https://mirrors.cloud.tencent.com/gradle/gradle-9.8.2-bin.zip`（实测 17 MB/s）。
   注意 `validateDistributionUrl` 必须是 `true`，别被正则一起改掉。
4. **`google()` Maven 直连超时** —— `android/build.gradle` 两处 `repositories` 已前置阿里云镜像。
5. **cmdline-tools 解压后目录名必须是 `latest`**。
6. **APK 里没有 Vite 代理** —— `/api/recognize` 必须换线上绝对地址，否则拍照识别卡在「识别中」。
7. **119 MB 的 GIF 决定了包体积** —— 167.8 MB 里 122.8 MB 是动作演示 GIF；瘦身就临时移走 `public/media/videos`（→ 约 45 MB）。

### 前端

8. **`flex gap` 会被 wrapper 吃掉** —— 多张卡片包进一个 `div` 后父级 gap 只算一次，页面高度会少一截（曾差 48 px）。
9. **数字列宽不够会折行** —— 34 px 放不下「576 组」，改 46 px + `white-space: nowrap`。
10. **批量替换 `<a>` → `<Link>`** 要同步改闭合标签，否则编译失败（踩过）。
11. **CSS 变量作用域**：`.p-nutrition a.add-line` 写成 `.add-line` 会命中不到，点击区掉到 31 px。

### 后端 / AI

12. **CSV 列序**：`food_bank.csv` 的碳水/脂肪/蛋白质在第 7/8/9 列（脂肪在蛋白质前），别按直觉取。
13. **`nutrients_data_cn.csv` 无表头**，能量单位是 kJ，**要 ÷ 4.184** 换 kcal。
14. **主名不能整格取**：`"牛肉面, 红烧牛肉面, …"` 要按逗号切开，第一段当主名，全部分段进别名数组。
15. **改了 `foods.json` 要重启 API**（`lib.mjs` 在 import 时读一次），否则会看到旧数据；同图哈希缓存也会骗你。

### 设计/验证

16. **无头浏览器里页面比窗口宽**是本地 Edge 的伪问题，以 390×844 的正规比对为准。
17. **静态快照会丢 `data-state`** —— 三屏会渲染成同一份（曾 12%/20% 差异），快照时要写回状态属性。

---

## 八、验证协议（改完必须做）

| 场景 | 动作 | 判定 |
| --- | --- | --- |
| 改了设计包任一屏 | 跑设计台体检（12 类：截断/重叠/点击区/对比度/溢出/图片/跳转） | 「修好 N 个，新出 0 个」 |
| 改了应用某屏 | 与设计稿逐像素比对 | 差异 **< 3%**；默认态应保持在 0.0%~0.1% |
| 改了数字/文案 | 四屏交叉核对 | 聚合 = 明细之和 |
| 改了 API / Agent | `python -m pytest backend/tests -q` + `python -m backend.evals.agent_eval --mode local` | 测试全绿、30 条评测通过、ItemNames / Zero-Hallucination 100% |
| 改了前端 | `node_modules/.bin/tsc --noEmit -p tsconfig.json` + `pnpm build` | 类型检查退出码 0、构建成功 |
| 改了 MCP | `python -m pytest backend/tests/test_mcp_stdio.py -q` | stdio 握手 / tools/list / tools/call 通过 |
| 准备打 APK | `aapt2 dump badging app-debug.apk` | 包名/label/minSdk 符合预期 |

**不要用「看起来对」结案。** 这套项目的所有历史 bug 都是「看起来对但量出来不对」。

---

## 九、Git 现状（**动手前先读这条**）

```
当前分支：main                        ← 默认分支（最新提交以 git log -1 为准）
origin：https://github.com/Xs-Answers/velafit-health.git   ← 已恢复，private
archive/legacy-and-fitness：ef31cbc  ← 历史归档（1,583 个文件），2026-12 精简前的全部内容都在这里
```

**要翻历史文件时**（`design/app`、`design/shots`、`design/velafit-fitness-app`、`design/_archive`、`_archive/` 全部只存在于归档分支）：

```bash
# 看一眼归档里的某个文件
git show ef31cbc:design/shots/home.png > /tmp/home.png

# 把归档整个挂到旁边的目录（不影响当前工作区）
git worktree add ../VelaFit-archive ef31cbc
```

数据源已经从归档恢复回仓库根 `data/raw/`（`food_bank.csv`、`nutrients_data_cn.csv`），
`scripts/build-foods.mjs` 与 `scripts/build-exercises.mjs` 的默认路径已指向那里，见 `data/raw/README.md`。

提交风格：`feat(scope): 中文摘要` / `fix(scope): …` / `docs(scope): …`，正文列要点与实测数字。
提交身份用 `git -c user.name="YSN" -c user.email="ys@local"`。

---

## 十、未完成清单（2026-09 历史记录，按优先级，带验收标准）

| # | 任务 | 验收标准 |
| --- | --- | --- |
| 1 | 把识别后端地址改成可配置（`VITE_API_BASE`），APK 里能真拍照识别 | 装 APK 后拍照 → 出结果卡与贴纸 |
| 2 | 结果落库（先用 localStorage，再换后端） | 刷新页面数据还在 |
| 3 | 份量滑杆 + 重算 | 改克数 → kcal 与四餐合计同步变 |
| 4 | `/api/foods?q=` 搜索 + 换食材 | 能替换 unmatched 项 |
| 5 | 级联升级（置信度低换强模型） | 日志里能看到第二次调用 |
| 6 | APK 瘦身（GIF 按需拉取） | APK < 50 MB 且详情页仍有动图 |
| 7 | 把 `exercises.json` 补进仓库或 CI 重生成 | CI 打出来的 APK 动作库非空 |
| 8 | 多菜盘检测分割 | 一盘三菜能分开列 |
| 9 | 首页/饮食/运动/洞察四屏的周期状态再统一（现在是三套参数：`day` / `period`） | 统一为一个 `?range=` |

---

## 十一、边界与合规

- **不碰 FairPlay**：原 App 主二进制 `cryptid=1` 全段加密，本项目从未尝试解密代码，只还原界面与业务逻辑。
- **第三方素材不进仓库**：字体（Apple SF / 钉钉）、动作演示图（© Gym visual，限 180×180 且需署名）、
  数据集派生 JSON 全部 gitignore，用脚本本地生成。
- **保留来源标注**：动作详情图上有「动作库 #0027 · 动作库英文名」标签，改这块时不要删来源。
- **不要引入付费**：原产品的 3 个内购 SKU 已移除，本项目定位是「全免费」。

---

## 十二、文档索引（按需要读）

| 想了解 | 读这个 |
| --- | --- |
| 识别架构、模型选型、成本、还差什么 | `design/velafit-app-live-app/docs/AI-FRAMEWORK.md` |
| 动作素材怎么本地化、部署到服务器 | `design/velafit-app-live-app/docs/MEDIA.md` |
| APK 怎么打、四个坑、签名 | `design/velafit-app-live-app/docs/BUILD-APK.md` |
| 每屏的设计说明与建议路由 | `design/velafit-app-live/handoff/HANDOFF.md` |
| 逆向拿到了什么、边界在哪 | `C:\Users\Answers\Desktop\VELAFIT-ipa\VELAFIT-还原报告.md` |
| 技术亮点与面试讲法 | `docs/interview/README.md`（+ 五个子目录） |
| 后端接口契约与生产化清单 | `docs/interview/backend/README.md` |

---

## 十三、给接手方的几条约定

1. **先跑起来再改**：`pnpm dev` + `pnpm dev:api`，确认 5274 / 8787 两个端口通，再动代码。
2. **一次只改一类问题**：结构 → 尺寸 → 观感 → 一致性。每批改完跑验证，新出问题就回退。
3. **批量脚本先干跑**：本项目的两次翻车（正则改坏 Gradle 配置、`<Link>` 闭合标签）都是批量替换没逐条验证。
4. **不确定的值标「未验证」**，不要编一个看起来合理的数字。
5. **缺参数用占位符继续推进**（`TARGET` / `TOKEN` / `API_BASE`），不要因为一个值缺失卡住整个交付。
6. **改完更新文档**：数据/命令/坑有变化就同步 `docs/` 下对应那篇，别只留在 commit message 里。
