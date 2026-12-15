# VelaFit 🟠 P1 & 🟡 P2 全量升级总结

> **对应审计清单**：`docs/VELAFIT-FULL-IMAGE-BY-IMAGE-AUDIT.md` → 🟠 P1（5、6 项）& 🟡 P2（7、8 项）  
> **实施分支**：`design/sport-energy-web`  
> **构建验证**：`pnpm run build` + `pnpm exec cap copy android` + `:app:assembleDebug` + `:app:testDebugUnitTest` 全部通过

---

## 一、🟠 P1 留存与产品完成度升级

### 1. 体重「斤 / kg」高精度刻度标尺（`src/components/WeightRulerModal.tsx`）
- 替代传统普通滑块，新增液态玻璃横向高精度刻度标尺弹窗；
- 支持一键切换 **kg / 斤（市斤）**、微调步进按钮（`±0.1` / `±0.5`）、记录时间选择器（`今天 HH:mm`）与实时四色 BMI 评估徽章。

### 2. 首页动态预算、实时热量缺口、微型可视化图表与模块自定义显隐（`src/pages/Home.tsx`）
- **动态热量预算**：支持一键切换 `⚡ 运动加回预算` / `静态预算`，开启时 `还可以吃 = 热量上限 + 运动消耗 - 已摄入`；
- **实时热量缺口看板**：实时展示 `总支出 (TDEE + 运动) vs 饮食摄入` 缺口数值，缺口 > 650 kcal 时自动给出 `⚠️ 缺口偏大` 温和预警；
- **微型可视化图表**：步数卡升级 24h 分时柱图、饮水卡升级动态液面水位条、体重卡升级半圆弧仪表盘（点击直呼刻度标尺）；
- **首页模块自定义显隐**：顶栏新增 `⚙️` 入口，可自由隐藏/显示「实时热量缺口 / 今日训练 / 步数 / 饮水 / 体重」5 大模块。

### 3. 独立四大指标详情页 + 体脂/腰围 + 习惯成就勋章（`src/pages/Insights.tsx`）
- 顶栏新增 `📊 综合总览 | ⚖️ 体重记录 | 💧 饮水记录 | 👟 走路步数` 独立视图切换；
- **体重记录页**：新增四色 **BMI 分段刻度尺**、**体脂率 (%) & 腰围 (cm)** 进阶字段、每日体重涨跌明细与点击任意历史日期补记体重；
- **饮水 / 步数页**：本周 7 日达成柱状图 + 日均统计 + `+250ml` / `+1000 步` 快捷补录；
- **🏆 习惯成就勋章墙**：动态解锁「水润达人 / 步数领跑 / 举铁进阶 / 轻盈蜕变」4 枚勋章。

### 4. 引导流扩展、系统设置补全与饮食模板直达（`Onboarding*.tsx`、`Me.tsx`、`components/index.tsx`、`Nutrition.tsx`）
- **新手引导扩展**：`OnboardingGender.tsx` 新增欢迎特性标签、出生年份滑杆与 4 选 1 核心目标（减重/维持/增重/增肌）；`OnboardingGoalweight.tsx` 新增每周减重/增重节奏滑杆（0.1–1.5 kg/周）、Health Connect 快捷授权入口与计划生成过渡态。
- **系统设置全量补齐（`Me.tsx`）**：
  - 开放修改 **初始体重 `initialWeightKg`** 与 **4 选 1 核心目标**；
  - 新增 **自定义每日目标** 弹窗（热量上限、手动碳/蛋/脂宏量、步数目标、饮水目标 + 一键恢复自动计算）；
  - 补齐 `体重单位 (kg/斤)`、`每周开始于 (周一/周日)`、`24 小时制`、`振动反馈`、`饮食模板库入口`、`头像照片上传`、`重新体验新手引导` 与 **Health Connect 6 项分项权限清单**。
- **`+` 快捷菜单补回饮食模板**：`Tabbar` `+` 菜单新增 `🍱 饮食模板` 直达 `/nutrition?sheet=templates`。

---

## 二、🟡 P2 平台原生进阶与视觉打磨

### 1. Android 系统分享外卖截图直达 AI 识餐（`AndroidManifest.xml`、`MainActivity.java`、`App.tsx`、`Scan.tsx`）
- 在 `AndroidManifest.xml` 注册 `ACTION_SEND` (`image/*`) Intent Filter（标签 `VelaFit AI 识餐`）；
- `MainActivity.java` 接收冷启动与热启动分享图，后台安全缩放为 1024px JPEG 并通过 `velafit:shared-image` 事件（及冷启动缓存 `window.__velafitPendingSharedImage`）投递给 WebView；
- 前端 `NativeIntentBridge` 自动跳转 `/scan?source=shared` 并立即触发云端 AI 热量识别。

### 2. Android 原生桌面小组件（`VelaFitWidgetProvider.java`、`widget_velafit_summary.xml`、`velafit_widget_info.xml`）
- 注册 4×1 桌面小组件 **「VelaFit 热量与饮水」**，展示今日能量卡片与 `📷 识餐` 一键直达按钮（通过 `velafit_route` 路由直达拍照识餐页）。

### 3. 50+ 精绘食物图标库与膳食纤维估算（`src/lib/foodIcons.ts`、`Nutrition.tsx`、`Scan.tsx`）
- 内置 22 大类 / 50+ 高频中餐、西餐、饮品、水果、健身餐关键词映射，生成带虚线剪纸感的高清 SVG 贴纸图标；文字记餐不再全部回退到同一张默认图；
- `Scan.tsx` 识餐预算提示卡同步展示本顿 **膳食纤维估算（g）**。

---

## 三、涉及文件清单

| 模块 | 文件 |
| :--- | :--- |
| 数据与工具 | `src/lib/store.ts`、`src/lib/foodIcons.ts` |
| 通用组件 | `src/components/WeightRulerModal.tsx`、`src/components/index.tsx`、`src/App.tsx` |
| 核心页面 | `src/pages/Home.tsx`、`src/pages/Insights.tsx`、`src/pages/Me.tsx`、`src/pages/Nutrition.tsx`、`src/pages/Scan.tsx`、`src/pages/OnboardingGender.tsx`、`src/pages/OnboardingGoalweight.tsx` |
| Android 原生 | `android/app/src/main/AndroidManifest.xml`、`MainActivity.java`、`VelaFitWidgetProvider.java`、`res/layout/widget_velafit_summary.xml`、`res/xml/velafit_widget_info.xml` |
| 复盘文档 | `docs/P1-P2-UPGRADE-SUMMARY.md` |
