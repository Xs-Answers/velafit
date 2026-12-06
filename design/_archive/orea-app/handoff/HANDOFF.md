# 交接：orea-app → React + Vite（TypeScript）

> 给写代码的模型看：照这份把设计稿做成真页面。设计稿就是源码——每屏一个 HTML，样式在 tokens.css 等样式表里；元素上的行内 `style="…"` 多半是用户在工作台里手调的，值以它为准（做成组件时并进组件的样式）。先读源文件（现在的，别照你之前写过的内容），截图只用来对照，别凭截图猜数值。

## 做什么

- 设计目录：`C:\Users\Answers\Desktop\OREA-ipa\orea-app`（15 屏，app 390×844）
- 响应式设备（CSS px）：390x844。同一屏适配所选设备，逐个检查滚动、换行和导航。
- 做到：`C:\Users\Answers\Desktop\OREA-ipa\orea-app-code`（新建项目：`npm create vite@latest orea-app-code -- --template react-ts`，在 `C:\Users\Answers\Desktop\OREA-ipa` 里跑）
- 框架：React + Vite（TypeScript）
- 生成时间：2026-12-03 20:24（UTC+8）

## 屏幕和路由

| 屏 | 设计文件 | 建议路由 | 截图（handoff/shots/） | 跳到 |
| --- | --- | --- | --- | --- |
| 首页 · Orea | home.html | `/` | home-1.jpg、home-2.jpg | insights、me、workout、nutrition、scan |
| 饮食 · Orea | nutrition.html | `/nutrition` | nutrition-1.jpg、nutrition-2.jpg | meals-calendar、scan、home、workout、me |
| 拍照识别 · Orea | scan.html | `/scan` | scan-1.jpg、scan-2.jpg | nutrition |
| 训练 · Orea | workout.html | `/workout` | workout-1.jpg、workout-2.jpg | insights、session、exercise、plan-editor、paywall、home、nutrition、scan、me |
| 训练中 · Orea | session.html | `/session` | session-1.jpg | workout、exercise、home |
| 动作详情 · Orea | exercise.html | `/exercise` | exercise-1.jpg、exercise-2.jpg | workout、paywall、session |
| 数据洞察 · Orea | insights.html | `/insights` | insights-1.jpg、insights-2.jpg | home、workout、paywall、nutrition、scan、me |
| 高级版 · Orea | paywall.html | `/paywall` | paywall-1.jpg、paywall-2.jpg | home |
| 设置 · Orea | me.html | `/me` | me-1.jpg、me-2.jpg | paywall、onboarding-gender、home、nutrition、scan、workout |
| 性别 · Orea | onboarding-gender.html | `/onboarding-gender` | onboarding-gender-1.jpg | home、onboarding-height |
| 身高 · Orea | onboarding-height.html | `/onboarding-height` | onboarding-height-1.jpg | onboarding-gender、onboarding-goalweight |
| 目标体重 · Orea | onboarding-goalweight.html | `/onboarding-goalweight` | onboarding-goalweight-1.jpg | onboarding-height、onboarding-activity |
| 活动量 · Orea | onboarding-activity.html | `/onboarding-activity` | onboarding-activity-1.jpg | onboarding-goalweight、paywall |
| 饮食日历 · Orea | meals-calendar.html | `/meals-calendar` | meals-calendar-1.jpg、meals-calendar-2.jpg | nutrition、insights |
| 创建训练计划 · Orea | plan-editor.html | `/plan-editor` | plan-editor-1.jpg、plan-editor-2.jpg | workout |

## 设计变量

`tokens.css` 里 68 个变量（颜色 34 个：`--ink: #0b1a33`、`--ink-soft: #24334d`、`--muted: #5b6577`、`--muted-2: #687384`、`--line: rgba(11, 26, 51, .075)`、`--line-strong: rgba(11, 26, 51, .14)`、`--bg: #f5f6fa`、`--surface: #ffffff`、`--surface-2: #fbfcfe`、`--surface-3: #f2f4f9` …）。

- 把 tokens.css 原样放进项目的全局样式（如 `src/styles/tokens.css`）并在入口引入；组件样式里一律用 `var(--…)`，别写死色值、字号。
- 别的样式表：`app.css`（公共样式，拆进对应组件或全局样式）

## 几屏共用的部分（做成组件）

- `.statusbar`：15 屏都有（home、nutrition、scan、workout、session、exercise、insights、paywall、me、onboarding-gender、onboarding-height、onboarding-goalweight、onboarding-activity、meals-calendar、plan-editor）→ `Statusbar` 组件
- `.btn`：14 屏都有（home、nutrition、scan、workout、session、exercise、paywall、me、onboarding-gender、onboarding-height、onboarding-goalweight、onboarding-activity、meals-calendar、plan-editor）→ `Btn` 组件
- `.dot-btn`：14 屏都有（home、nutrition、scan、workout、session、exercise、insights、paywall、me、onboarding-gender、onboarding-height、onboarding-goalweight、onboarding-activity、meals-calendar）→ `DotBtn` 组件
- `.card`：11 屏都有（home、nutrition、scan、workout、session、exercise、insights、paywall、me、meals-calendar、plan-editor）→ `Card` 组件
- `.content`：11 屏都有（home、nutrition、scan、workout、session、exercise、insights、paywall、me、meals-calendar、plan-editor）→ `Content` 组件
- `.screen`：11 屏都有（home、nutrition、scan、workout、session、exercise、insights、paywall、me、meals-calendar、plan-editor）→ `Screen` 组件
- `.topbar`：11 屏都有（home、nutrition、scan、workout、session、exercise、insights、paywall、me、meals-calendar、plan-editor）→ `Topbar` 组件
- `.bar`：5 屏都有（home、workout、session、insights、meals-calendar）→ `Bar` 组件
- `.has-footer`：5 屏都有（scan、session、exercise、meals-calendar、plan-editor）→ `HasFooter` 组件
- `.nav`：5 屏都有（scan、session、exercise、meals-calendar、plan-editor）→ `Nav` 组件
- `.sec-head`：5 屏都有（home、workout、exercise、insights、meals-calendar）→ `SecHead` 组件
- `.tabbar`：5 屏都有（home、nutrition、workout、insights、me）→ `Tabbar` 组件
- `.tb-add`：5 屏都有（home、nutrition、workout、insights、me）→ `TbAdd` 组件
- `.tb-home`：5 屏都有（home、nutrition、workout、insights、me）→ `TbHome` 组件
- `icons.svg`：37 个图标（<symbol id>）→ 一个 `Icon` 组件按 id 取，或拆成单个 SVG 组件

## 组件

- 每个组件实现为一个代码文件，多个路由引用同一个组件文件，别每屏复制。

### SectionHead

- 设计文件 `components/section-head.html` → 组件文件 `components/SectionHead.tsx`
- 参数 `title`（必填）、`href`（选填，默认 `"home.html"`）、`more`（选填，默认 `""`）
- 插槽 无
- `data-status` 无
- `data-variant` 无
- 用在 `home.html`、`workout.html`、`exercise.html`、`insights.html`、`meals-calendar.html`
- 读取 mock 字段 无

### Statusbar

- 设计文件 `components/statusbar.html` → 组件文件 `components/Statusbar.tsx`
- 参数 无
- 插槽 无
- `data-status` 无
- `data-variant` 无
- 用在 `home.html`、`nutrition.html`、`scan.html`、`workout.html`、`session.html`、`exercise.html`、`insights.html`、`paywall.html`、`me.html`、`onboarding-gender.html`、`onboarding-height.html`、`onboarding-goalweight.html`、`onboarding-activity.html`、`meals-calendar.html`、`plan-editor.html`
- 读取 mock 字段 无

### Tabbar

- 设计文件 `components/tabbar.html` → 组件文件 `components/Tabbar.tsx`
- 参数 无
- 插槽 无
- `data-status` 无
- `data-variant` 无
- 用在 `home.html`、`nutrition.html`、`workout.html`、`insights.html`、`me.html`
- 读取 mock 字段 无

## 交互和状态

- scan.html：1 个输入控件（做成受控组件、加校验和出错状态）
- plan-editor.html：2 个输入控件（做成受控组件、加校验和出错状态）
- session.html 有 3 个状态：`default`（训练中）·默认；`rest`（组间休息），样式 4 处；`done`（训练完成），样式 4 处。是同一个页面的几种样子：做成一个组件 + 状态（如 `status: 'default' | 'rest' | 'done'`），按 `[data-state="…"]` 那几条样式显示 / 隐藏，别拆成几个页面；会切状态的链接：session.html → rest、session.html → done。
- 写了 `data-back` 的返回按钮：做成「返回上一页」（router.back() / navigation.goBack()），没有上一页时才去它写的 href。
- 悬停 / 聚焦 / 按下的样式 19 处：照搬，别丢。

## 图片和字体

- `assets/appicon.png`、`assets/chip-broccoli.png`、`assets/chip-chicken.png`、`assets/chip-tomato.png`、`assets/ex-barbell.png`、`assets/ex-dumbbell.png`、`assets/ex-flag.png`、`assets/ex-pushup.png`、`assets/ex-rope.png`、`assets/ex-stretch.png`、`assets/fonts/DingTalk-JinBuTi.ttf`、`assets/fonts/DMSans-VariableFont_opsz,wght.ttf`、`assets/fonts/PingFangSanShengTi-2.ttf`、`assets/fonts/SF-Compact-Rounded-Black.otf`、`assets/fonts/SF-Compact-Rounded-Bold.otf`、`assets/fonts/SF-Compact-Rounded-Heavy.otf`、`assets/fonts/SF-Compact-Rounded-Medium.otf`、`assets/fonts/SF-Compact-Rounded-Regular.otf`、`assets/fonts/SF-Compact-Rounded-Semibold.otf`、`assets/food-bento.png`、`assets/food-burger.png`、`assets/food-hero.png`、`assets/food-salmon.png`、`assets/food-sushi.png`、`assets/food-yogurt.png`、`assets/heart.png`、`assets/int-1.png`、`assets/int-2.png`、`assets/int-3.png`、`assets/int-4.png` …：照原样复制进项目的静态资源目录（public/ 或 src/assets/）

## 做法和验收

1. 搭骨架：新建项目 `npm create vite@latest orea-app-code -- --template react-ts`，装好依赖和 react-router-dom；把 tokens.css（和公共样式表）搬进去。
2. 一屏一个页面，路由照上面的表；先抽几屏共用的组件，再拼页面。
3. 结构、文案、数字、图标照设计稿的 HTML 搬；class 名可以改成项目的习惯，样式值（间距、字号、颜色、圆角、阴影）一律用设计变量。
4. 每做完一屏：把开发服务器跑起来，调 `compare_design`（screen 填设计文件名，url 填这一屏在开发服务器上的地址），照差异图把不一样的地方改掉，直到差异在 3% 以内，或者剩下的差别说得出理由（比如真实数据、系统字体）。
5. 全部做完：每屏再对一遍；告诉用户做了哪些页面、怎么跑起来（命令和地址）、还有哪里和设计稿不一样。

别做：改设计（配色、文案、布局）、加设计稿里没有的功能、引入新的 UI 组件库（项目已经在用的除外）。

---

# 附：ORE A 原始资料交接（合并进真实项目时必须看的）

这一节不是设计稿的说明，是**从 IPA 里反向抽出来的原始资料**。设计稿的文案、数字、字段、规则都不是编的，来源在这一节。合并时优先照这里对齐，别照设计稿重新猜一遍。

> 上面「做什么」里默认写了 React + Vite，是因为没指定框架时的兜底。如果你的真实项目是 SwiftUI / React Native / uni-app / 原生，路由表和组件划分照用，数据模型、文案、规则、素材这一节完全通用。

## 1. 数据模型：15 个实体，字段是权威清单

原 App 用 CoreData（`Database.momd`，39 个版本，最新 `Database 20261030.mom`）。完整字段表：`../_extract/coredata_entities.md`（207 个字段，含类型与默认值）。合并时照这个建 model，别自创字段名。

| 实体 | 承担什么 | 值得注意的字段 |
| --- | --- | --- |
| `CDUserAgentModel` | 用户档案 + 全部目标 | `goal`(减重/增重/维持/增肌)、`dailyIntakeGoal`/`dailyBurnGoal`/`dailyStepGoal`/`dailyWaterGoal`/`dailySleepGoal`、`custom*Goal`(手动覆盖)、`dailyGoalNextUpdateDay`(目标每两周自动更新的锚点)、`rcID`(RevenueCat)、`vipRank`、`userEntryRank`、`avatarStyle`、`distanceUnit`/`weightUnit`/`heightUnit`/`waterUnit`、`weekStartOnMonday`、`use12Hour` |
| `CDActivityModel` | 一次运动记录（25 字段） | `trainingName`/`trainingIconName`/`trainingDuration`/`trainingIntensity`(1–5)、`strengthDetailString`(组次明细)、`planId`、`type`、`isFromAppleHealth` + `mergedHealthKitId`(与 HealthKit 记录合并的双轨设计)、`swimmingLocation`、`isIndoor`、`isLocalTraining` |
| `CDFoodModel` | 一条饮食记录 | `meal`(早餐/午餐/晚餐/加餐/夜宵)、`quantity`+`unit`、`cal`/`carb`/`protein`/`fat`、`ingredientsJSON`、`imageId`、`healthKitRecordId`+`isFromAppleHealth`+`synced` |
| `CDTemplateModel` | 饮食模板（最多 4 条记录） | `sortOrderString`、`ingredientsJSON`、`sharedImage` |
| `CDSuggestionModel` | AI 饮食建议缓存 | `suggestion`、`foodModelIds`、`day`、`language`（按语言分别缓存） |
| `CDDayModel` | 每日目标快照 | `burnedGoal`/`consumedGoal`/`carbsGoal`/`fatGoal`/`proteinGoal` + `updateDay` |
| `CDWorkoutPlanModel` | 训练计划 | `mode`(固定周期/循环)、`dayModelsString`(每周或每轮安排，JSON 串)、`pausesString`(暂停记录)、`shareCode`、`status`、`source` |
| `CDRecordModel` | 聚合记录 | `type`、`steps`、`duration`、`volume`+`volumeUnit`、`progress` |
| `CDWeightModel` / `CDWaterModel` / `CDHeartRateModel` / `CDPhotoModel` / `CDCustomFoodModel` / `CDPlanModel` / `CDCalendarMealMarkerModel` | 体重 / 饮水 / 心率 / 进度照 / 自定义食物 / 计划日 / 日历展示餐食标记 | 三张带 `synced` + `isFromAppleHealth`，说明同步是双向的，需要冲突合并策略 |

**同步模型（重要）**：Apple Health ↔ App 是双轨。写入时记录 `healthKitRecordId`，合并时用 `mergedHealthKitId` 标记合并后的记录，`synced` 表示是否已回写。设计“删除”时要区分：删 App 内的记录会保留 Health 里的（原 App 的删除弹窗文案明确写了“Apple 健康中的记录会保留”）。

## 2. 文案：别重写

- 源：`Payload/Orea.app/zh-Hans.lproj/Localizable.strings`（二进制 plist，1399 条）、`en.lproj`（542 条）。**键就是英文原文**，所以键本身能当英文版文案用。
- 已整理：`../_extract/zh_strings_core.txt`（1069 条业务文案，去掉 330 条推送）、`../_extract/zh_strings.json`
- 设计稿里的每句中文都出自这里，参数占位是 `%@`/`%lld`（如 `%lld sets · %@` → `%1$lld 组 · %2$@`）。做 i18n 时照原键建目录，中英文都能对齐。
- 单位、星期、日期格式都在文案里：`kg`/`lb`/`cm`/`ft`/`ml`/`oz`/`kcal`、`MON`→`周一`、`MMM d`→`M月d日`、`Time_DateFormatter_Week`。

## 3. 计费与额度（照抄，别改）

- StoreKit 配置 `Configuration.storekit`：`com.ziheng.orea.yearly` $29.99/年、`com.ziheng.orea.annual` $19.99/年（留存优惠档）、`com.ziheng.orea.lifetime` $49.99 一次性；另有 3 天免费试用 code offer（`BILLED_UPFRONT`、`paymentMode: free`）。
- 设计稿里的 ¥198 / ¥328 是展示占位价，**真实价格走 App Store 区域定价**，别硬编码。
- 文案里锁定的额度规则：免费用户**仅可保存 1 个训练计划**；AI 识别有**免费次数上限**；每个计划**最多 7 天**；饮食模板**最多 4 条**记录；免费用户只能看**最近 7 天**趋势。
- 权益 7 项（付费墙用的就是这 7 条）：无限次 AI 识别 / 历史数据与趋势 / 动作指导视频 / 身体健康追踪 / 不限数量训练计划 / 饮食日历与计划 / 勋章与激励。

## 4. 系统能力（App Intents，机器可读，未加密）

源：`Payload/Orea.app/Metadata.appintents/extract.actionsdata`。11 个 intent，说明这些入口在真实项目里必须存在：

- `FoodRecognitionIntent`（入参 file，限 `public.image`）、`FoodTextRecognitionIntent`（入参 foodDescription）
- `PauseTrainingIntent` / `ResumeTrainingIntent` / `FinishSetIntent` / `FinishRestIntent` —— **训练中必须支持 Live Activity**（`NSSupportsLiveActivities = true`），组间休息和完成本组能直接从小窗操作
- `SelectWaterModeIntent` + 枚举 `WaterDisplayMode{daily: "Daily Progress", weekly: "Weekly Overview"}` —— 桌面小组件有「今日进度 / 本周概览」两种模式
- `CaptureIntent`（相机）、`ShowMealIntent`、`ShowSubscriptionIntent`
- 其他：URL scheme `orea://`；仅 iPhone、仅竖屏、最低 iOS 17；背景模式 fetch/processing/remote-notification；10 款可切换 App 图标（Orea / Cotton / Orange / Glass / Flat / NewYear / ChineseRed / White / Pixel / 20260423）。

## 5. 素材：哪些能直接用，哪些要换

- **设计稿里的图片全部来自 App 自己的 Lottie 动效**（22 个 `*.json` 里内嵌 153 张 PNG），是真实界面素材，可商用跟随你的项目。
- **819 张真实动作演示图**在 CDN：`https://static.magictouch.design/orea/images/<uuid>/<hash>`（无扩展名），URL 从 `BreakdownData.json` 的 `display_image_urls.female/male` 里取。要动作库的图，按这个抓，别自己画。
- **动作数据集**：`BreakdownData.json` —— 468 个动作 / 58 块肌肉 / 24 种器械 / 9 个身体部位，字段 `training_type`、`search_aliases{en,zh}`、`target_muscles`（`mus_gluteus_maximus` 这种 id）、`display_image_urls`。
- **食物数据集**：`food_bank.csv` 506 条（中文名/英文名/是否在推荐里展示/图标文件名/营养字段）、`nutrients_data.csv` 1728 条、`nutrients_data_cn.csv` 1356 条。
- **字体有授权风险，合并前处理**：`SF-Compact-Rounded-*.otf` 是 Apple 系统字体（本地还原可以，商业分发需替换成 SF Pro Rounded 的系统 API 或别的圆体）；`DingTalk-JinBuTi` 是钉钉字体，商用需确认授权；`Muyao-Softbrush`、`PingFangSanShengTi`、`PTSerif`、`DMSans`、`SeymourOne`、`Kalam` 都只是装了没用到的装饰字体。**建议**：数字保留圆体（iOS 上用 `.rounded` 设计），中文正文用系统 PingFang SC，标题字体换一款可商用的。
- 品牌资产：`assets/logo.png`（Orea 的 O 环，CgBI PNG 已转标准 PNG）、`assets/appicon.png`、`assets/wordmark.png`（“Made by magictouch”）。标语是 `Orea for our better life`（来自 `LaunchScreen.json` 的图层名）。

## 6. 状态机与交互（设计稿已经建好的部分）

- `session` 一屏三态：`训练中` / `组间休息` / `训练完成`。合并时做成同一路由的 state，别拆页面。训练完成的四格数据（总时长 / 组数 / 总容量 / 消耗）+ 5 档强度评分（`assets/int-1..5.png`，标注 轻松完成→竭尽全力）是原 App 的真实流程。
- 训练强度 5 档的文案：`轻松完成` / `稍有强度` / `强度适中` / `比较吃力` / `竭尽全力`，副文案在 strings 里的 `Training_Intensity_Secondary_1..5`。
- 计划两种模式：`固定周期`（周一–周日固定）与 `循环训练`（Day 1–N 循环，完成一轮从第 1 天重来，与星期无关）。
- 删除确认各有专属文案（删运动记录 / 删饮食 / 删计划 / 删模板 / 清空全部数据 / 重新走引导），都在 strings 里，别用统一的“确定删除吗”。

## 7. 日期一致性（别改坏）

设计稿的时间线以 **2026 年 9 月 18 日 = 周五** 为准：

- 首页日期条 `9 月 18 日 周五`；饮食页周条 `一 14 … 五 18(今天) … 日 20`
- 饮食日历按 2026-09 真实排布：9 月 1 日是周二，整月 5 行（首行 31(八月) + 1–6，末行 28–30 + 1–4(十月)）
- 运动记录里的 `周四`/`周三` 分别是 9/17、9/16
- 目标体重页 `预计 10 月 24 日达成`、`已加入 12 天`、BMI `22.3`（175 cm / 68.4 kg → 22.34）、健康范围 `56.7 – 73.5 kg`（BMI 18.5–24.0）都是算得上的，改数字要一起改

## 8. 合并前要收口的 8 处同名 class

工作台体检提示：同一批名字在不同屏的 `<style>` 里各有一份、数值差 1–2px。合并时**以 `app.css` 里的版本为准**，把各页自己那份删掉：

`.st-btn`(28 vs 30px) · `.stepper`(gap 6 vs 10px) · `.day`(gap/padding 差 1px，nutrition 是周条、meals-calendar 是月格，建议改名 `.wk-day` / `.cal-day`) · `.chips`(gap 8 vs 6px) · `.mrow`/`.mrow-k`(exercise 是肌群行、meals-calendar 是餐食行，建议改名 `.mus-row` / `.meal-row`) · `.stat b`(20 vs 17px) · `.bigval`(padding 不同) · `.hero`(workout 已改名 `.today`)

## 9. 建议的合并顺序

1. 先搬 `tokens.css` + `icons.svg` + `components/{statusbar,tabbar,section-head}`，把 390×844 的壳跑通
2. 再搬数据模型（按第 1 节建 model，字段名照抄，别翻译）
3. 按「首页 → 饮食 → 拍照识别 → 训练 → 训练中 → 动作详情 → 数据洞察 → 设置 → 会员 → 引导 4 屏 → 饮食日历 → 计划编辑」的顺序做，这样每一屏依赖的 model 都已经在了
4. 文案按第 2 节的键接 i18n
5. 每做完一屏用 `compare_design` 和设计稿对一遍，差异压到 3% 以下

