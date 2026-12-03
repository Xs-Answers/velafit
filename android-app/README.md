# Orea Health · 吃与练

一个**能从数据库跑到手机**的全栈健康 App：饮食记录（条码 / 营养成分表 / 语音 Agent）+ 训练计划与动作库 + 统计与 AI 周报。
前端 Vue3 + Vite + Capacitor，后端 Node + Fastify，数据库 SQLite（`node:sqlite`，零原生依赖）。

> 这是「Orea（iOS）」重做成 Android 的可改版项目，也是我用来展示全栈能力的一份作品：
> 数据库设计、数据清洗、领域规则（GB 28050）、Agent 解析、前端结构与设计系统，都在这一个仓库里。

| 首页 | 记一餐 | 统计 | 训练 |
|---|---|---|---|
| ![home](docs/screenshots/home.jpg) | ![capture](docs/screenshots/capture.jpg) | ![stats](docs/screenshots/stats.jpg) | ![workout](docs/screenshots/workout.jpg) |

**已在 Android 上跑通**（Android 14 模拟器，Pixel 5 / x86_64 / WHPX）：

| 首页 | 记一餐 | 统计 | 周报 |
|---|---|---|---|
| ![android home](docs/screenshots/android-home.png) | ![android capture](docs/screenshots/android-capture.png) | ![android stats](docs/screenshots/android-stats.png) | ![android report](docs/screenshots/android-report.png) |

APK：`dist-apk/orea-debug-2026-12-03.apk`（4.21 MB，`com.orea.healthmerge`，debug 签名）。
主链路在设备上做过端到端断言（`scripts/e2e-android.mjs`，走 CDP 驱动真实 WebView）：**9/9 通过** —— 搜索记一餐 → 首页刷新 → 统计 → 周报 → 训练 → 动作库。
构建过程与踩到的坑记在 [`docs/ANDROID-BUILD.md`](docs/ANDROID-BUILD.md)。

---

## 1. 这个项目能做什么

**饮食**
- **扫码**：EAN-13 / UPC-A / EAN-8 / GTIN-14 校验位校验 → 本地库 → 缓存 → Open Food Facts，三层降级；命中的商品会缓存进本地库，离线也能再扫。
- **营养表**：把包装上的「营养成分表」文字贴进来（OCR 可接 Tesseract.js），按 GB 28050 的 1+4 结构解析，自动处理「每 100g / 每 100ml / 每份」，用 17/37/17/8 能量系数交叉校验，输出**置信度与警告**（能量不自洽、糖 > 碳水、NRV% 对不上……）。
- **语音 / 文字**：「中午吃了一碗米饭和一份鸡胸肉」→ 拆句 → 数量单位（一碗=250g）→ 餐次推断 → 食物候选 → 需要确认时给出候选，确认后入账。
- **记录与统计**：日/周视图、7 个指标、日均按「有记录的天数」算（避免漏记一天拉低平均）。

**训练**
- **动作库**：自有 468 个 + 接入开源库 [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) 的 **1324 个动作**（每个带 180×180 循环 GIF 与中文分步说明），共 1792 个；支持中文子串检索（FTS5 trigram + 短词 LIKE 兜底）、部位/难度/来源筛选、示范对象（男/女/通用）切换。
- **自己加动作**：`/library/new` 可以加动作并配图片 / GIF / 视频，**全部存在本机**（元数据 localStorage + 素材 IndexedDB），也能给内置动作「换一份我的示范」，按示范对象分开存。
- **运动记录**：41 个运动项目（有氧 / 健身房 / 户外 / 其他），「＋」→ 选项目 → 填卡路里、距离、起止时间 → 保存；没填卡路里就按 MET × 体重 × 时长估。周视图 + **月历视图**（每天显示项目图标），消耗/时长/次数会同时算上力量训练。
- **分化计划**：三分化（推/拉/腿）、五分化、自由分化；两种排法——① 自己从动作库挑动作排 7 天 ② 用样例计划（Agent 之后要生成的那类，进来就能改）③ 在当前计划上改；保存即设为当前计划。
- **训练记录**：逐组勾选、重量次数、强度 1–5、总容量统计、连续天数。

**周报**
- 规则生成：**一周记录 ≥4 天且 ≥10 个食物**才出周报；文案从数据里挑「本周最值得说的一件事」（蛋白质不足 / 周末超支 / 热量过低 / 记录稳定），每条结论都能追到数字——不是让 LLM 自由发挥。

---

## 2. 技术结构与取舍

```
apps/
├─ api/                        Node 26 · Fastify 5 · node:sqlite（无 native 依赖）
│  ├─ src/domain/              纯函数：label(GB28050) / energy / barcode / planner / report / search / dates
│  ├─ src/db/                  schema.sql · client · migrate · seed · repo/*
│  ├─ src/agent/               nlu（数量单位餐次）· agent（意图+候选+置信度+入账）
│  ├─ src/routes/              foods/entries/stats/workout/me/agent
│  ├─ scripts/smoke.ts         端到端冒烟：25 个断言全绿
│  ├─ test/                    44 个单测（label/barcode/energy/planner/nlu）
│  └─ data/                    orea.db + raw/（三个数据集）
└─ web/                        Vue 3.5 · Vite 6 · Pinia · Vue Router · Capacitor 6
   ├─ src/styles/tokens.css    ★ 唯一设计来源（风格 A：冷灰蓝 + 信息密度 + 等宽数字）
   ├─ src/api/client.ts        带类型的 API 客户端
   ├─ src/stores/app.ts        当日状态（首页/记录/统计共用）
   ├─ src/pages/*              10 个页面
   └─ android/                 Capacitor 原生工程（cap add android 生成）
```

**几个刻意的选择**

| 选择 | 为什么不选另一条 |
|---|---|
| `node:sqlite` 而不是 better-sqlite3 / Prisma | 零原生依赖、零构建、`git clone && pnpm i` 就能跑；WAL + FTS5 + trigram 全都能用。 |
| API 直接跑 `.ts`（Node 原生类型剥离） | 后端不需要构建步骤，`node --watch src/index.ts` 就是开发模式；`vue-tsc`/`tsc --noEmit` 负责类型检查。 |
| 领域规则写成纯函数 | 标签解析、目标计算、计划生成都能单测；44 个测试里没有一个是「集成测试假装成单测」。 |
| Agent 用确定性规则而不是全靠 LLM | 食物必须在库里找到、克数必须在合理区间、置信度不够就要求确认。没配 API Key 也能完整跑；配了也只是在最后一层做重排。 |
| 周报用规则生成 | 每条结论可追溯到本周数字，不会出现「AI 说你这周很棒」这种没法验证的句子。 |
| 前端不引 UI 库 | 设计变量 + 组件（RingProgress / MacroBar / FoodRow / Icon）自己写，像素可控，设计稿 → 代码能对得上。 |

---

## 3. 数据库（12 张表，SQL 在 `apps/api/src/db/schema.sql`）

| 表 | 作用 |
|---|---|
| `foods` | 每 100g 规范表，记录 `energy_basis`（label_kcal / label_kj / atwater / dataset） |
| `food_aliases` | 别名，检索加权（主名 1.0 / 中文别名 0.8 / 英文 0.5） |
| `foods_fts` | FTS5 trigram，中文任意 ≥3 字子串可命中 |
| `barcode_products` | 条码缓存 + 溯源（provider / raw_json / fetched_at / error） |
| `label_scans` | 每次标签解析的原文、基准、警告、置信度 |
| `users` | 档案 + 目标（热量/三大营养素/饮水/步数） |
| `food_entries` | 饮食记录（**冗余存营养快照**，食物库改版不影响历史） |
| `weight_entries` / `water_entries` | 体重 / 饮水 |
| `exercises` + `exercises_fts` | 动作库 + 检索 |
| `muscles` / `equipments` / `body_parts` | 动作库分类法 |
| `workout_plans` / `workout_sessions` | 计划（`days_json`）与训练记录（`sets_json`） |
| `weekly_reports` | 周报（幂等，同一周重复生成会覆盖） |
| `agent_turns` | Agent 每次交互的 transcript / intent / 引擎 / 耗时 |

**数据来源与许可**

| 来源 | 用途 | 许可 |
|---|---|---|
| `apps/api/data/raw/food_bank.csv`（505 条，含中英别名） | 基础食物库 | 项目自带 |
| `apps/api/data/raw/nutrients_data_cn.csv`（1356 条） | 中国食物成分表口径（kJ/100g） | 公开数据 |
| `apps/api/data/raw/BreakdownData.json` | 468 动作 + 分类法 | 项目自带（从原始 App 资源提取） |
| [Open Food Facts](https://world.openfoodfacts.org/) | 条码商品（按需查询 + 缓存） | ODbL |
| [USDA FoodData Central](https://fdc.nal.usda.gov/) | 英文食物（接口已就绪，未灌库） | CC0 |

---

## 4. 跑起来

```bash
# 0) 环境：Node ≥ 22.6（本项目在 26.14 上验证）
pnpm install

# 1) 建库 + 灌数据（含 19 条示例饮食 / 体重 / 饮水 / 1 次训练）
pnpm db:migrate
pnpm db:seed --demo

# 2) 起服务（Fastify :8787）
pnpm dev:api

# 3) 另开一个终端起前端（Vite :5173，已把 /api 代理到 8787）
pnpm dev:web
```

打开 http://localhost:5173 ，底栏五个入口：**首页 / 记录 / ＋ / 统计 / 我的**；训练在首页卡片和「我的」里进。

**出 APK**

工具链：JDK 17 + Android SDK（platform-tools / platforms;android-34 / build-tools;34.0.0）。
本机装在 `C:\Users\Answers\android-toolchain`，导出 `local.properties` 的 `sdk.dir` 指向它：

```bash
pnpm build                                       # 前端产物
pnpm --filter @orea/web exec cap sync android    # 同步进 android/
cd apps/web/android && ./gradlew assembleDebug    # → app/build/outputs/apk/debug/app-debug.apk
```

完整步骤（含国内镜像加速与三个必踩的坑）见 [`docs/ANDROID-BUILD.md`](docs/ANDROID-BUILD.md)。
真机联调三步：`pnpm dev:api` → 手机与电脑同一 Wi-Fi → App 里「我的 → 开发连接」填 `http://<电脑IP>:8787` 并点「测试连接」。

---

## 5. 怎么验证它真的能用（都是真跑过的命令）

```bash
pnpm test                        # 44 个单测
cd apps/api && node scripts/smoke.ts   # 25 个端到端断言（需先起 API）
cd apps/web && pnpm build        # vue-tsc + vite build
```

真实输出见 [`docs/VERIFICATION.md`](docs/VERIFICATION.md)：单测 44/44、冒烟 25/25、`vue-tsc` 0 错误、生产构建 1.12s、8 屏 × 3 尺寸的设计检查 0 问题。

---

## 6. 还没做的（诚实清单）

- **拍照识别**：这一版做的是「条码 + 营养表文本 + 语音/文字」；图像识别需要一个视觉模型（或端侧 TFLite），接口位已留（`food_entries.photo_url`、`label_scans.ocr_text`）。OCR 可以前端接 Tesseract.js，本仓库未内置。
- **Health Connect / 蓝牙体脂秤 / 小组件**：Capacitor 插件位已留（`apps/web/src/api/` 之外的单例桥接），未实现原生侧。
- **USDA 灌库**：`importers` 里只留了接口与字段映射，批量导入需要自己的 API Key。
- **账号体系**：现在单用户（`users.id = 1`），多用户/云同步需要接后端鉴权（`[SUPABASE_URL]` 占位）。
- **AI 周报的 LLM 版**：现在是规则生成；接模型只需要替换 `domain/report.ts` 的文本合成，`signals` 已经算好了。

---

## 7. 目录速查

| 想改什么 | 去哪里 |
|---|---|
| 配色 / 字号 / 圆角 / 间距 | `apps/web/src/styles/tokens.css` |
| 界面文案 | 各页面里的中文（本项目未抽 i18n 层，单语言直写） |
| 食物/动作数据 | `apps/api/data/raw/*`，改完 `pnpm db:reset && pnpm db:seed --demo` |
| 营养标签规则 | `apps/api/src/domain/label.ts`（含 GB 28050 参考值与校验） |
| 目标 / 宏量算法 | `apps/api/src/domain/planner.ts` |
| 计划生成模板 | `apps/api/src/domain/planner.ts` 的 `SPLITS` / `SET_REP` |
| Agent 解析规则 | `apps/api/src/agent/nlu.ts`（数量单位）+ `agent/agent.ts`（意图与候选） |
| 周报文案 | `apps/api/src/domain/report.ts` |
