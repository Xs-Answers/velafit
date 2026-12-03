# 验收记录（真实命令 + 真实输出）

环境：Windows · Node **v26.14.0** · pnpm 10.33.2 · Chrome（设计检查用的无头浏览器）
时间：2026-12-03

---

## 1. 单元测试 — 44 / 44 通过

```bash
cd android-app/apps/api
node --test --test-reporter=spec test/
```

```
ℹ tests 44
ℹ suites 9
ℹ pass 44
ℹ fail 0
ℹ duration_ms 115.9717
```

覆盖：
- `label.test.ts`：每 100g 一致标签 / kJ→kcal / 钠补盐 / 能量不自洽 / 糖>碳水 / 饱和脂肪>脂肪 / NRV 不符 / 每份 30g 折算 / 缺基准 / 核心项不足 / 空文本
- `barcode-energy.test.ts`：EAN-13 / UPC-A 校验位、错误校验位给出期望值、长度校验、空格连字符归一化、UPC↔EAN 候选、17/37/17/8 反推、atwater 兜底
- `planner-nlu.test.ts`：Mifflin-St Jeor、减脂 0.5kg/周、1200 下限钳制、宏量之和与目标吻合、7 天计划/训练日数、热身放松、难度过滤、动作不重复、动作库不足时的退化、中文量词、半份、体积、按标点切段、餐次推断

## 2. 端到端冒烟 — 25 / 25 通过

```bash
cd android-app/apps/api
node src/index.ts &            # 先起服务（:8787）
node scripts/smoke.ts
```

```
===== Orea API smoke =====
✔ health                       200 · foods=1853 exercises=468
✔ foods 搜索 鸡胸                200 · 3 条 · 首位=鸡胸肉 165kcal (alias_exact)
✔ foods 搜索 西兰花（3 字走 FTS）  200 · 首位=西兰花 34kcal (alias_exact)
✔ label 解析                    200 · kcal=137.9 蛋白=6g basis=label_kj 置信=1 警告=0
✔ label 保存为自定义食物            200 · foodId=1854 全麦吐司（标签样例） 137.9kcal
✔ 条码 · 本地/缓存/OFF            200 · Nutella 539kcal · openfoodfacts · 依据=label_kcal
✔ 条码 · 校验位错误应 400           400 · 校验位不匹配：末位是 2，按 GS1 计算应为 1
✔ 写入一条饮食记录                 200 · 全麦吐司（标签样例） 110.3kcal → 当日合计 964.7kcal
✔ 当日记录                       200 · 6 条 · 964.7kcal
✔ 日统计                        200 · 进度 65.8% 剩余 500.3kcal
✔ 区间统计                       200 · 11月30日 – 12月6日 · 有记录 4 天 · 日均 640.4kcal
✔ 周报                         200 · ready · 蛋白质差得有点多，先把这一项补上
✔ 动作库筛选（胸）                  200 · 15 个 · 史密斯窄握卧推/双杠臂屈伸
✔ 动作库检索（深蹲）                200 · 30 个
✔ 动作库分类法                     200 · 部位 9 · 器械 24 · 难度 intermediate,beginner,advanced
✔ 训练计划（预览生成）               200 · 3 训练日 · 首日 8 个动作
✔ 当前计划                       200 · 减脂 · 每周 3 练 · 7 天
✔ 记录一次训练                     200 · session=2 容量 440kg · 本周 2 次
✔ Agent 解析（不落库）              200 · log_food · 米饭×250g + 鸡胸肉×200g + 鸡蛋×100g · 本次合计 798kcal
✔ Agent 解析并落库                200 · committed=true ids=21,22,23 当日 1762.7kcal
✔ Agent 语音记水                  200 · water=250ml
✔ Agent 记体重                    200 · weight=57.8kg
✔ Agent 交互日志                  200 · 3 条
✔ 我的资料                       200 · YS · 1462kcal · lose
✔ 重算目标                       200 · 1462kcal P104/F41/C169 bmr=1298

25/25 passed
```

> 条码这一项是**真的打到了 Open Food Facts**（`Nutella` 539 kcal，`energy_basis=label_kcal`），不是 mock。

## 3. 类型检查 — 0 错误

```bash
cd android-app
pnpm --filter @orea/api exec tsc --noEmit        # 无输出 = 通过
pnpm --filter @orea/web exec vue-tsc --noEmit    # 无输出 = 通过
```

## 4. 生产构建 — 通过

```bash
cd android-app
pnpm --filter @orea/web build
```

```
dist/assets/index-DBkUsRkH.js            106.41 kB │ gzip: 41.81 kB
dist/assets/CapturePage-DJ4BSWPY.js       13.88 kB │ gzip:  5.01 kB
...
✓ built in 1.12s
```

`vue-tsc` 在 `build` 脚本里先跑一遍，类型不过不会出包。

## 5. 设计检查（真实渲染像素）— 0 问题

对 8 个路由 × 3 档尺寸（360×800 / 412×915 / 360×640）逐屏量：

```
/          /log      /capture   /stats
/report    /workout  /library   /me
```

```
用无头浏览器量了 8 屏 × 3 种尺寸。没发现问题：
比上次（同样的屏和尺寸）：修好 25 个，新出 0 个。
```

期间修掉的真实问题（有截图与坐标为证）：

| 问题 | 修法 |
|---|---|
| 底栏「记录 / ＋」被系统手势条压住 21–22px | 新增 `--safe-bottom`，底栏 `height/padding-bottom` 用它 |
| 顶栏标题被灵动岛挡住 23px | 新增 `--safe-top: 36px`，`.page` 顶部内边距使用它（注意：`padding` 简写会覆盖 `padding-top`，这是个真实踩坑） |
| 12 处点击区 < 44×44（返回键 / 头像 / 删除键 / chips / 周历格子 / 开关） | 统一提到 44px：`button.chip` 全局 44，组件内逐个修 |
| 周历 7 格在 360 宽下每格只有 33px | 改成横向可滚，`flex: 1 0 44px` |
| 红圈「0 kcal 还可以吃」在超额时说不通 | 改成「301 kcal 超出目标」+ 环变红 |
| 「总容量 1490 kg」的 kg 换行 | 数字 nowrap + 字号分层 |
| 统计页周切换按钮 36px | 提到 44px |

## 6. 数据库实际状态

```bash
cd android-app/apps/api && node src/db/migrate.ts
```

```
[migrate] schema applied · db=...\apps\api\data\orea.db · user_version=1
[migrate] counts: {"foods":1853,"food_aliases":6704,"barcode_products":1,"label_scans":1,
"food_entries":22,"exercises":468,"muscles":58,"equipments":24,"body_parts":9,
"workout_plans":1,"workout_sessions":2,"weight_entries":2,"water_entries":5,
"weekly_reports":1,"agent_turns":3}
```

灌库输出：

```
[seed] user #1 created · 1465 kcal · P104/F41/C170
[seed] workout plan created · 减脂 · 每周 3 练 · 3 训练日
[seed] demo: 19 条饮食记录 / 体重 / 饮水 / 1 次训练
[seed] done in 281ms · foods: local_bank=497 cn_fct=1356 · exercises=468 · taxonomy=91
[seed] foods total=1853 aliases=6704
```

## 7. Android 打包与真机链路（2026-12-03 补）

工具链（本次真实安装，全部在 `C:\Users\Answers\android-toolchain`）：Temurin JDK **17.0.21.1+2**、
Android SDK **platform-tools 37.0.3 / platforms;android-34 / build-tools;34.0.0**、Gradle **8.2.1**、AGP **8.2.1**。
详细步骤与坑见 [`ANDROID-BUILD.md`](ANDROID-BUILD.md)。

```bash
cd android-app/apps/web/android
$env:JAVA_HOME="...jdk-17.0.21.1+2"; $env:ANDROID_HOME="...android-sdk"
./gradlew.bat --no-daemon assembleDebug
```

```
BUILD SUCCESSFUL in 4m 9s      # 首次（含 AGP 依赖下载）
BUILD SUCCESSFUL in 17s        # 增量
```

产物 `dist-apk/orea-debug-2026-12-03.apk`（4.21 MB）：

```
package: name='com.orea.healthmerge' versionCode='1' versionName='1.0' compileSdkVersion='34'
sdkVersion:'22'  targetSdkVersion:'34'
launchable-activity: name='com.orea.healthmerge.MainActivity'  label='Orea'
apksigner: v1=true  v2=true  (Android Debug)
assets/public 条目数: 47      # 前端产物真的打进 APK 了
```

**在 Android 14 模拟器（Pixel 5 / x86_64 / WHPX 加速）上跑的端到端**，用 Chrome DevTools Protocol 驱动真实 WebView，
不靠截图肉眼判断（脚本：`scripts/e2e-android.mjs`）：

```
✔ 首页渲染        kcal=2365 error=false
✔ 进入记一餐      path=/capture
✔ 搜索 chicken    命中 20 条，首位=鸡肉
✔ 记入 150g       鸡肉 → 已记入午餐
✔ 首页刷新        kcal=2612（记录前 2365）
✔ 统计页          7 天柱=7，日均=1418kcal
✔ 周报            本周 · 这周吃得不急不缓，节奏刚好
✔ 训练页          减脂 · 每周 3 练 · 7 天
✔ 动作库          468 个动作，当前列出 60 条

9/9 passed
```

真机截图（WebView 实际渲染，`docs/screenshots/`）：`android-home.png`、`android-capture.png`、
`android-stats.png`、`android-report.png`、`android-workout.png`、`android-library.png`。

过程中修掉的三个真问题（都会让「装上去用不了」）：
1. **明文流量被拦**：targetSdk 34 默认禁 http，首页报 `Failed to fetch` → AndroidManifest 加 `usesCleartextTraffic`（已注明发布前移除）。
2. **地址写死**：`/api` 打到 `https://localhost` → 加 `VITE_API_BASE` + App 内「我的 → 开发连接」可改 + 客户端自动尝试 `localhost` / `10.0.2.2` 兜底。
3. **ADB 打不进中文**：改用 CDP 驱动 DOM 做验证与截图。

## 8. 没做/没验证的（不许当已完成）

| 项 | 状态 | 原因 |
|---|---|---|
| release 签名包 | **未做** | 需要自己的 keystore；release 还要去掉 cleartext、后端换 HTTPS |
| 真机（非模拟器）安装 | **未验证** | 手上没有设备；APK 与安装步骤已就绪（`dist-apk/README.txt`） |
| 拍照识别 | **未实现** | 需要视觉模型/端侧推理；字段与接口位已留 |
| Health Connect / 蓝牙秤 / 小组件 | **未实现** | 原生侧工作，Capacitor 插件位已留 |
| OCR | **未接入** | 标签解析吃的是文本；OCR 需要额外引入 Tesseract.js 或 PaddleOCR |
| USDA 批量灌库 | **未做** | 需要 API Key；映射代码已在路由里 |
| 应用图标 / 启动图 | **用的是 Capacitor 默认图** | 需要设计一套 icon（可参考设计稿的方向 A 配色） |

