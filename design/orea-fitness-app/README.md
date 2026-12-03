# Orea · 吃与练（React + Vite）

把 iOS 上的 **Orea** 还原成可运行的 Web App：首页、饮食、拍照识别、运动、训练中、动作库、数据洞察、设置、引导流程，一套打通。

**所有功能全部免费**，没有会员、订阅、试用、价格、权限锁 —— App 里不存在任何收费入口。

- 设计稿：`C:\Users\Answers\Desktop\OREA-ipa\orea-app`（15 屏静态 HTML，逐屏像素对齐）
- 交接说明：`OREA-ipa/orea-app/handoff/HANDOFF.md`
- 实机对照：`OREA-ipa/实机图片`（22 张真机截图，本轮按它校正了底栏、引导流程、设置页）

## 跑起来

```bash
cd design/orea-fitness-app
pnpm install

# 动作库数据（不进仓库，1.6 MB，从开源数据集生成）
node scripts/build-exercises.mjs

pnpm dev      # http://127.0.0.1:5273
pnpm build    # 类型检查 + 生产构建
```

数据源默认读 `android-app/apps/api/data/raw/exercises-dataset.json`；没有那份文件就先下载：

```bash
curl -L -o /tmp/exercises-dataset.json \
  "https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/data/exercises.json"
node scripts/build-exercises.mjs /tmp/exercises-dataset.json
```

## 路由（16 个）

| 路由 | 屏 | 说明 |
| --- | --- | --- |
| `/` | 首页 | 周日期条、能量环（还可以吃）、摄入/消耗、宏量预算、今日训练、四项指标、运动记录 |
| `/nutrition` | 饮食 | 周条、餐次分组、剩余碳水/脂肪/蛋白质、AI 饮食洞察 |
| `/scan` | 拍照识别 | AI 结果、食材标签、营养素圆环、可编辑详情 |
| `/workout` | 运动 | 计划进度、今日训练日、动作列表、分享码入口 |
| `/session` | 训练中 | 三态：`?state=rest` 组间休息、`?state=done` 训练完成（含 5 档强度评分） |
| `/exercise` | 动作详情 | 不带 id 是设计稿的杠铃划船；带 `?id=0001` 读动作库真实数据（GIF + 中文分步说明） |
| `/library` | 动作库 | **1324 个动作**，搜索 + 部位筛选 + 分页，数据来自开源数据集 |
| `/insights` | 数据洞察 | 体重趋势、摄入/消耗对比、训练分布、AI 洞察 |
| `/me` | 设置 | 目标进度、动作库入口、Apple Health / iCloud、10 款图标、危险操作 |
| `/meals-calendar` | 饮食日历 | 2026-09 整月日历 + 当日明细 + 本月概览 |
| `/plan-editor` | 创建训练计划 | 名称、固定周期/循环、周一到周日开关、默认休息、动作安排 |
| `/onboarding-gender` | 性别 | 1/9，卡通头像二选一 |
| `/onboarding-height` | 身高 | 3/9，竖排刻度尺 |
| `/onboarding-goalweight` | 目标体重 | 6/9，横排刻度 + 建议区间 + BMI |
| `/onboarding-activity` | 活动量 | 8/9，四档 + 目标预估 |

## 动作库数据

`data → public/data/exercises.json` 由 `scripts/build-exercises.mjs` 从 [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) 生成：

- **1324 个动作**，字段：`id / name / body_part / equipment / target / muscle_group / secondary_muscles / image / gif_url / instructions{zh,en,...}`
- 名字是数据集原名（英文），界面把部位、器械、肌群映射成中文；说明直接用数据集里的中文分步文字
- 图片与 GIF 走 jsDelivr 直链：`https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@main/<path>`，不落仓库
- 许可：**数据 MIT，素材 © Gym visual**（署名 + 只允许 180×180 使用，详见上游仓库 LICENSE / NOTICE）

## 技术栈与目录

```
src/
  main.tsx            入口（BrowserRouter + tokens/app/components 三张样式表）
  App.tsx             16 条路由
  components/index.tsx  Statusbar / Tabbar（4 标签 + 右侧 ＋）/ SectionHead
  lib/exercises.ts    动作库类型、中文标签映射、加载与筛选
  pages/*.tsx         一屏一个文件，配套 *.css（选择器统一 .p-<屏> 前缀，互不串味）
  styles/tokens.css   设计变量（颜色 / 字号阶梯 / 间距 / 圆角 / 阴影 / 动效）
  styles/app.css      公共样式（卡片、按钮、列表行、固定底栏、引导骨架、AI 提示块）
  styles/components.css  三个共用组件的样式
public/
  assets/             设计稿里的图片与 9 款字体（SF Compact Rounded、钉钉进步体等）
  icons.svg           37 个图标（<symbol>，用 /icons.svg#id 引用）
  data/exercises.json 动作库数据（生成物，gitignore）
```

- 状态：`/session` 用 `useSearchParams` 读 `?state=`，同一路由三态；`/exercise` 用 `?id=` 读动作库
- 导航：全部用 `react-router-dom` 的 `<Link>`，无整页刷新
- 字体：`SF Compact Rounded`（数字）+ 系统中文字体；字体授权见下

## 和设计稿的关系

- 10 屏做到 **逐像素 0.0% 差异**（首页 / 饮食 / 拍照识别 / 运动 / 训练中 / 动作详情 / 数据洞察 / 设置 / 饮食日历 / 计划编辑器 / 引导 4 屏）
- **动作库是数据驱动的**：设计稿里是 6 张静态卡片，这里是 1324 条真实数据 + 搜索筛选分页，布局沿用设计稿的栅格与卡片样式，所以不做像素对齐
- **收费内容按你的要求整块移除**：删掉了高级版页 `paywall.html`、设置页的会员卡、运动页的「解锁全部训练计划」、动作详情页的「解锁动作指导」、洞察页的历史数据锁、引导结束后的付费墙（改为直接进首页），以及「免费用户仅可…」的额度文案

## 授权提示

`public/assets/fonts` 里的 `SF-Compact-Rounded-*.otf` 是 Apple 系统字体、`DingTalk-JinBuTi.ttf` 是钉钉字体，本地开发可用，**对外分发前建议替换**（数字用系统 `.rounded` 设计或换可商用圆体，中文用系统 PingFang SC）。
