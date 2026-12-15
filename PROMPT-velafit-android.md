# PROMPT · VelaFit（iOS）→ 可改的 Android App · dsh-design-studio@2.3.0 驱动

> 用法：新开一个对话，模式选 **创世神模式**，把本文件从下一行开始整段粘贴进去。不需要改动任何内容。

---

## 0. 运行前提

- 环境：DSH + 插件 `dsh-design-studio` **2.3.0**（右侧「设计工作台」，本地已装 2.3.0，已启用）。
- 可用工具面：`preview_page` / `look_design` / `check_design` / `compare_design` / `handoff_design` / `pick_style` / `use_fonts` / `find_photos` / `extract_design_system`。
- 设计检查依赖本机 Chrome 或 Edge（已有）。
- 工作目录：`C:\Users\Answers\Desktop\VelaFit`。
- 语气：直接给结论与命令，不复述需求，不做范围协商。

## 1. 目标与验收定义

目标：以 **VelaFit**（`com.ziheng.velafit` 1.3.1）为主干，吸收 **Calmate**（`com.calai.calmate` 3.0.6）与 **Nosh**（`com.chaochaoshishi.nosh` 1.5.1）中在 Android 上成立的能力，做成**一个 Android App**，并且做到「我改一件事只动一个文件」。

验收（缺一条就算没做完）：

1. 18 屏设计稿全在右侧画布跑通，`check_design` 无严重项，`compare_design` 与代码实现差异 **< 3%**。
2. 一套代码能出 APK：`方案 A`（uni-app）或 `方案 B`（Vue3 + Capacitor），二选一，交付时说明代价。
3. 改色 / 改字 / 改文案 / 改功能开关 / 改内容库 / 改路由 —— 六个动作各自只碰一个文件，我在 5 分钟内能自己改完并看到效果。
4. 真机（或模拟器）走通一条主链路：记一餐 → 看统计 → 看 AI 周报 → 分享海报。

## 2. 输入（路径写死，别再问我）

三份 IPA：

- `C:\Users\Answers\Desktop\VelaFit\com.ziheng.velafit_6749298830_1.3.1.ipa`
- `C:\Users\Answers\Desktop\VelaFit\com.calai.calmate_6720721188_3.0.6.ipa`
- `C:\Users\Answers\Desktop\VelaFit\com.chaochaoshishi.nosh_6760954791_1.5.1.ipa`

已抽好的中间产物（**优先读这些，不要重复解压 500MB+ 的整包**）：

| 文件 | 内容 |
|---|---|
| `ai_workspace\_ipa\report.md` | VelaFit Core Data 全实体与字段、lproj/momd 清单、Calmate 插件栈、Nosh 资源清单 |
| `ai_workspace\_ipa\VelaFit_Info.plist` | 权限文案、后台模式、URL scheme `velafit`、扩展清单 |
| `ai_workspace\_ipa\VelaFit_Configuration.storekit` | 订阅商品：`com.ziheng.velafit.yearly`、`com.ziheng.velafit.annual`、`com.ziheng.velafit.lifetime`（49.99） |
| `ai_workspace\_ipa\VelaFit_Pro.json` / `VelaFit_PosterTemplates.json` / `VelaFit_Subscription_Button.json` | VelaFit 的 Lottie 资源（bodymovin 格式，内含调色板与 base64 位图） |
| `ai_workspace\_ipa\Nosh_zh-Hans.txt` | **494 条** Nosh 全量中文文案（键名风格 `home.calorie.eaten`、`week_report.*`、`camera.*`） |
| `ai_workspace\_ipa\Nosh_zh-Hans.strings` | 同上的二进制原文件 |
| `ai_workspace\_ipa\Runner_Info.plist` / `Nosh_Info.plist` | Calmate / Nosh 权限与能力 |
| `ai_workspace\_ipa\calmate_cjk.txt` | Calmate 的 Dart 快照 CJK 抽取结果 —— **已确认是剥离后的噪声，不要再指望从这里拿文案** |

## 3. 已核实的事实（可直接用，不必重查）

### VelaFit（原生 iOS，iOS 17.0+，主二进制 27.0MB，Assets.car 153MB）

- 数据层是 Core Data，15 个实体（`report.md` 第 62–178 行逐版本可查）：`CDDayModel`、`CDFoodModel`、`CDCustomFoodModel`、`CDRecordModel`、`CDActivityModel`、`CDHeartRateModel`、`CDWeightModel`、`CDWaterModel`、`CDPlanModel`、`CDWorkoutPlanModel`、`CDSuggestionModel`、`CDTemplateModel`、`CDPhotoModel`、`CDCalendarMealMarkerModel`、`CDUserAgentModel`。
- 字段线索（从 momd 标识符提取，逐字）：food = `carb / protein / fat / energy / quantity / unit / meal / date / photo / imageName`；record = `energy / volume / weight / steps / vO2 / distance / heartRate / progress / recordDate`；user = `birthday / language / use12Hour / fatGoal / burnedGoal / weightUnit / volumeUnit`。
- **它是配置驱动的**，这就是「方便改」的原型：`Workout_Plan_Generate_Building_1.json`(6.86MB)、`_2`(131KB)、`Training_Intensity_New_1..5.json`、`Onboarding_{Scan,Activity,Workout,Plan,Building_1,Building_2,AppleHealth}.json`（中英双份 `_Cn` / `_En`）、`PosterTemplates.json`、`Subscription_Button.json`、`Pro.json`、`LaunchScreen.json`。
- 内容库：`food_bank.csv`(100KB，列＝中文名/英文名/是否展示/图片文件名/中文别名/英文别名/热量/碳水/脂肪/蛋白质)、`nutrients_data_cn.csv`、`BreakdownData.json`。
- 字体（8 族）：`PingFangSanShengTi`、`SF-Compact-Rounded` ×6 权重、`Muyao-Softbrush`、`DingTalk-JinBuTi`、`Kalam-Bold`、`DMSans-Variable`、`PTSerif-Regular/Bold`、`SeymourOne`。
- 系统能力：WidgetKit 扩展、Live Activities、`VelaFit_Capture` 拍照扩展、BGTaskScheduler(fetch/processing)、HealthKit 读写、相机 / 相册。
- 三方：RevenueCat、AliyunPlayer + DV(ffmpeg/MediaDownloader，训练视频)、Sentry、Firebase、Kingfisher、Lottie、SnapKit、Alamofire、KeychainSwift、ZIPFoundation、DeviceKit、TOCropViewController。

### Calmate（Flutter，iOS 15.1+，2314 个 framework 文件，Dart 快照 35MB 已剥离字符串）

- 插件栈（framework 名单已核实）：`camera`、`image_picker`、`photo_manager`、`flutter_image_compress`、`image_cropper`+`TOCropViewController`、`flutter_blue_plus`+`pp_bluetooth_kit`（蓝牙体脂秤）、`health`、`arkit_plugin`+`GLTFSceneKit`（3D 模型）、`MicrosoftCognitiveServicesSpeech`+`azure_speech_assessment`（语音评测）、`speech_to_text`、`record`、`just_audio`、`video_player`、`mobile_scanner`（条码）、`geolocator`、`wifi_scan`、`sensors_plus`、`in_app_purchase`、`sqflite`、`flutter_local_notifications`、`share_plus`、`watermark_unique`（加水印）、小红书 / 抖音 / 微信 / 支付宝 SDK、UMeng 推送、Meiqia 客服、KSCrash。
- 权限里有 `FamilyControls`（应用限额 / 专注模式，App Store 特批能力）。

### Nosh（原生 iOS，iOS 17.0+，主二进制 73.9MB，494 条文案）

- 拍照识别闭环：框内取景 → 裁剪 → 识别 → 可编辑 → 内容审核拒绝态 → 失败入重试队列。
- 语音补录：长按「+」走 ASR，空结果有兜底文案。
- 饮食日历：周视图（`第%d周`、上一周/下一周、`本周无食物`）。
- 统计：日 / 周；指标＝热量·碳水·脂肪·蛋白质·纤维·盐·糖；日均口径＝**按有记录的天数**。
- AI 周报：生成规则明确——**每周记录 ≥4 天且 ≥10 个食物，下周一生成**；有列表 / 失败态 / 分享图。
- 卡路里目标 5 档：`轻盈 / 日常 / 高活动 / 超高活动 / 偏低`，参考《居民膳食指南(2020–2025)》第 153 页表 A2-2。
- 其他：识别反馈五类原因（食物/热量/营养素/抠图/其他）、隐藏卡路里开关、首页显示模式（已吃/剩余）、Apple 登录 + 手机 OTP、内测环境切换 sit/beta/prod、`noshID`。
- 视觉：`Xiaolai-Regular.ttf`、成套线性 SVG 图标、快捷拍照桌面入口、小红书/抖音 URL scheme。

### 必须标注为「未核实」的三件事（不许用推测填空）

1. `Assets.car`（153MB）在 Windows 上的解包路径 —— 不确定有稳定可用的工具，第一轮只做探测，探测不出来就走替代：直接用 IPA 里裸的 PNG / SVG / Lottie JSON 取色与取形，颜色从 Lottie 的 `"c":{"k":[r,g,b,a]}` 直接读。
2. Calmate 的具体文案与页面结构 —— Dart 快照已剥离，只能从插件栈 + 资源名 + 运行截图推断，**推断必须写「推断」**。
3. VelaFit 各 Lottie 文件的实际用途映射（`Pro.json` 是升级页动画？`Subscription_Button.json` 是订阅按钮？）—— 只能从文件名与调用位置推，标「推断」。

## 4. 阶段 0：取证（先做，不许跳过，不许先说方案）

```powershell
# 1) 中间产物先读一遍
Get-ChildItem C:\Users\Answers\Desktop\VelaFit\ai_workspace\_ipa
# 2) VelaFit 的资源清单（Lottie / CSV / 视频 / 字体）
#    列出 Payload/VelaFit.app/*.json 与 *.csv 并分类
# 3) 从 Lottie JSON 抽调色板：出现频率最高的 RGB
# 4) Assets.car 探测：找 Windows 可用的解析路径，找不到就记录「探测失败 + 走替代」
# 5) Nosh 文案按模块聚类：home.* / camera.* / week_report.* / statistics.* / settings.*
```

产出 `docs/00-取证报告.md`，必须包含：

- 每份 IPA 的**能力清单**（不是文件清单），标注来源（哪个文件哪一行）。
- 三份来源的可移植能力对照表：原生能力 → Android 对应物 → 是否保留。
- 调色板候选（含来源：Lottie 取色 / 字体名 / 图标色），每个色值标「已证 / 推断」。
- 明确的「拿不到」清单。

## 5. 阶段 1：产品定义

先出 `docs/01-功能矩阵.md`，一张表把 40 个能力点收敛成 18 屏。收敛规则：

1. **同一件事只留一套**：VelaFit 的饮食记录与 Nosh 的拍照记账是同一个动作，统一为「拍照 → AI 识别 → 可编辑 → 入当日」。
2. **iOS 独占能力必须换或砍，不许假装有**：HealthKit→Health Connect；WidgetKit→Glance AppWidget；Live Activities→前台服务常驻通知；AliyunPlayer→`androidx.media3` ExoPlayer；RevenueCat→Google Play Billing 7 + RevenueCat Android SDK；`FamilyControls`→没有对等物，砍掉并在文档写明；Apple 登录→去掉（Android 不适用），保留手机 OTP + Google。
3. **保留 VelaFit 的「配置驱动」作风**：所有清单、阈值、文案、模板都进 JSON，代码里不写死内容。
4. 数据模型草案用 Room 风格写出来（表 + 字段 + 索引），与 VelaFit 的 15 实体对齐，砍掉 Android 无意义的（如 `CDCalendarMealMarkerModel` 若只是 UI 标记则并入 Day）。

## 6. 阶段 2：设计（dsh-design-studio 2.3.0 的确切调用序列）

顺序不许乱：

1. `pick_style(subject="训练 + 饮食 + 身体数据合一的健康 App，安卓，暖白底、圆润、亲和", kind="app", count=3)` —— 出三个方向，我先挑一个。
2. 定 tokens 写进 `design/tokens.css`（色 / 字号阶梯 / 圆角 / 间距 / 阴影 / 动效时长），**这是全项目唯一配色来源**。
3. `preview_page(target="<设计目录>/home.html", kind="app", devices=["360x800","412x915"])` —— **安卓画幅，不要用 390×844 的 iPhone 画幅当基准**，360×800 是最窄的验收集。
4. 一屏一个 HTML，同目录并排；重复部分抽 `components/<名>.html`（顶栏、底栏、热量环、食物行、卡片），各屏用 `<c-名>` 引用。
5. 每做完 3 屏跑一次 `look_design`（看气质）+ `check_design`（拿数字），照清单改源文件。
6. 有设计稿需要比对的屏，`compare_design(url="http://localhost:5173/<路由>", screen="<屏名>.html", size="360x800")`，差异降到 3% 以下再进下一屏。
7. 全部屏完成后 `handoff_design(framework="uniapp" 或 "vue", dest="C:\Users\Answers\Desktop\VelaFit\android-app")`，拿 `handoff/HANDOFF.md` 当施工图。

18 屏清单（P0 = 必须有，P1 = 有则更完整）：

| # | 屏 | 来源 | 优先级 |
|---|---|---|---|
| 01 | 启动 / 语言选择 | Nosh `login.language` + VelaFit Onboarding | P0 |
| 02 | 欢迎引导（3 屏滑动） | Nosh `onboarding.page1-3` | P0 |
| 03 | 目标设定（减脂/增肌/维持） | VelaFit Onboarding_Plan | P0 |
| 04 | 身体数据（性别/年龄/身高/体重/活动量） | VelaFit `CDUserAgentModel` | P0 |
| 05 | 计划生成中（Lottie 动效） | VelaFit Onboarding_Building_1/2 | P0 |
| 06 | 首页·今日（热量环 + 三大营养素 + 今日训练卡） | VelaFit + Nosh `home.*` | P0 |
| 07 | 记一餐·拍照识别 | Nosh `camera.*` | P0 |
| 08 | 识别结果编辑（份量 / 热量 / 营养素） | Nosh `food.detail.*` | P0 |
| 09 | 语音补录 | Nosh `new_features.voice` + Calmate ASR | P0 |
| 10 | 饮食日历（周视图） | Nosh `calendar.*` | P0 |
| 11 | 食物详情 | Nosh `food.detail.*` | P0 |
| 12 | 统计（日/周，7 指标） | Nosh `statistics.*` | P0 |
| 13 | AI 周报（含未达标进度态） | Nosh `week_report.*` | P1 |
| 14 | 训练计划周视图 | VelaFit `CDWorkoutPlanModel` + `Training_Intensity_New_*` | P0 |
| 15 | 训练执行（组数/计时/示范视频） | VelaFit `Training_Demo_*.mp4` | P1 |
| 16 | 体重 / 饮水 / 心率记录 | VelaFit `CDWeightModel`/`CDWaterModel`/`CDHeartRateModel` | P1 |
| 17 | 分享海报（模板选择 + 生成） | VelaFit `PosterTemplates.json` + Nosh `share.*` | P1 |
| 18 | 我的 / 设置 / 订阅 | Nosh `settings.*` + VelaFit RevenueCat | P0 |

文案直接取 `Nosh_zh-Hans.txt` 的键与中文（键名照抄，值可改），营养数据取 `food_bank.csv` 前 300 行做样例，别自己编食物数据。

## 7. 阶段 3：代码（两套方案，二选一，我拍板前不许动手）

### 方案 A：uni-app（Vue3 + TypeScript）—— 推荐

- 一套码出 APK + H5；`compare_design` 能直接对着 H5 地址逐屏比；改 UI 只碰 `.vue` 与 `uni.scss`。
- 代价：原生能力要靠插件市场（蓝牙秤、Health Connect 需要原生插件或 uts 插件），深度能力受限。
- 出包：HBuilderX 云打包 / 离线打包，或 `cli` + Android Studio。

### 方案 B：Vue3 + Vite + Capacitor

- 原生侧用 Java/Kotlin 写插件，蓝牙、Health Connect、CameraX、媒体通知全都顺手。
- 代价：要装 Android Studio，构建链更长，设计比对得对着 `localhost:5173` 的 H5 版跑。

目录结构（两套共用同一份「可改面」）：

```
android-app/
├─ design/                 # 设计工作台产物（一屏一文件）
│  ├─ tokens.css           # ★ 唯一配色/字号/圆角/间距来源
│  ├─ components/
│  └─ *.html
├─ src/
│  ├─ tokens/              # tokens.css → 代码变量的单向同步（脚本生成，不手改）
│  ├─ content/             # ★ 内容层，全部 JSON
│  │  ├─ features.json     # ★ 功能开关：每个来源能力一个 flag
│  │  ├─ routes.json       # ★ 路由表
│  │  ├─ onboarding.json   # 引导页文案与顺序（结构照 VelaFit 的 Onboarding_*.json）
│  │  ├─ training.json     # 训练计划与强度档（结构照 Training_Intensity_New_*.json）
│  │  ├─ foods.json        # 食物库（由 food_bank.csv 转，保字段名）
│  │  └─ posters.json      # 海报模板
│  ├─ strings/zh-Hans.json # ★ 全部 UI 文案，键名沿用 nosh 的 `home.calorie.eaten` 风格
│  ├─ mock.json            # ★ 设计工作台多状态预览用的假数据
│  ├─ pages/               # 一屏一目录
│  ├─ components/
│  └─ native/              # 方案 B 的插件；方案 A 的 uts 插件
└─ docs/                   # 00-取证报告 / 01-功能矩阵 / 02-数据模型 / 03-验收记录
```

**「方便我改」的六个动作，每个只碰一个文件：**

| 我要改什么 | 改哪里 | 生效方式 |
|---|---|---|
| 配色 / 字号 / 圆角 | `design/tokens.css` → 跑 `scripts/sync-tokens` | 全站同步，不用改组件 |
| 文案 | `src/strings/zh-Hans.json` | 热更新，不用重编译 |
| 内容（食物库 / 训练计划 / 引导页） | `src/content/*.json` | 热更新 |
| 砍掉 / 打开某个来源的能力 | `src/content/features.json` | 路由与入口自动隐藏 |
| 加 / 挪一屏 | `src/content/routes.json` + 新建一个 `pages/<名>/index.vue` | 底栏自动跟着走 |
| 换字体 | `design/tokens.css` 的字体变量（用 `use_fonts` 放字体文件） | 全站生效 |

字体替换是硬要求：`SF Compact Rounded`、`PingFang 三生体`、`Muyao-Softbrush`、`DingTalk 金布体` 都不是可分发字体，安卓侧换成 `DM Sans` / `PT Serif` / 得意黑 / 思源黑体（`use_fonts` 库里都有），代码里只留变量名。

## 8. 阶段 4：验收（机器可判，不许自评）

```text
check_design  →  每屏严重项 = 0
                  （溢出 / 截断 / 文字重叠 / 对比度 / 点击区 < 44px / 字号 < 12px）
compare_design → 逐屏差异 < 3%
尺寸收口    → 360x800、390x844、412x915、360x640 四档都量
真机        → 装 APK，走通：开机引导 → 记一餐 → 统计 → 周报 → 分享图
回归        → 改一次 tokens.css 的主色，截图前后对比，确认只改一个文件就全站变色
```

`docs/03-验收记录.md` 里贴真实命令与真实输出（截图路径 + 数字），不许写「应该没问题」。

## 9. 边界与占位

- 缺的凭证一律用占位符并继续：`[ASR_KEY]`、`[PLAY_BILLING_ID]`、`[HEALTH_CONNECT_SCOPE]`、`[SUPABASE_URL]`、`[CDN_BASE]`。
- 不搬运他人品牌：App 名、包名、图标、插画素材都重新起（包名用 `[REVERSE_DOMAIN].healthmerge`）。
- 素材优先 `find_photos` 找真图，找不到就用占位色块 + 明确标注「待替换」。
- 不编造：没读过的文件不描述内容，没跑过的命令不写输出，拿不到的就说拿不到。

## 10. 第一轮只交付这四件（交付完等我拍板，不许自己往下做）

1. `docs/00-取证报告.md`（含「未核实」清单）
2. `docs/01-功能矩阵.md`（40 → 18 屏，含 Android 能力映射与砍掉的项）
3. 三个风格方向的一句话描述 + 各自 tokens 草稿（`pick_style` 已调，卡面已经在画布上）
4. 方案 A / 方案 B 的选择建议：各自代价两行，明确推荐一个

---

# 创世神模式 · 本次任务运行规格

目标：按上面这份需求，把 VelaFit 从 iOS 做成一个可改的 Android App。

## 证据纪律（逐条可判定，违反即判定本轮失败）

1. 每条事实标来源三档之一：**已证**（自己读到的文件行 / 跑出的输出）、**推断**（写明推理链）、**未知**（直接说未知，不许填像样的答案）。
2. 没读过的文件不许描述内容；IPA 里拿不到的东西（`Assets.car` 在 Windows 的解包、Calmate 的 Dart 文案）就写「拿不到」，并写清替代路径。
3. 没跑过的命令不许贴输出；要展示预期行为就写「预期输出如下，我还没跑」。
4. 路径、行号、包名、商品 ID、实体名逐字核对 —— `com.ziheng.velafit.yearly`、`CDFoodModel`、`week_report.rules.threshold` 这种字符串写错一个，后面全错。
5. 结论分级：**确定 / 很可能 / 存疑**；拿不准往下调一档。
6. 疑点单列成「未解决 / 待确认」，不许为了让报告好看就吞掉。

## 工作顺序

先取证 → 再假设（2–3 个，写清各自的可观察后果）→ 用能同时砍掉多个假设的最小检查去验 → 收敛实现 → 改完真跑一遍。

第一轮输出上限：只做上面第 10 节那四件，做完停下等我拍板。不要先给方案再补取证，顺序反了这轮作废。

## 团队面（可用）

本模式下可开 16 个成员并行取证 —— 一个读 VelaFit 的 JSON 与 CSV，一个读 Nosh 的 494 条文案并聚类，一个探 `Assets.car`，一个查 Android 能力映射（Health Connect / media3 / Billing 7 / Glance / CameraX），互不重叠，最后我合并。
