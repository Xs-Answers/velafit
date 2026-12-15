# 交接：velafit-app-live → React + Vite（TypeScript）

> 给写代码的模型看：照这份把设计稿做成真页面。设计稿就是源码——每屏一个 HTML，样式在 tokens.css 等样式表里；元素上的行内 `style="…"` 多半是用户在工作台里手调的，值以它为准（做成组件时并进组件的样式）。先读源文件（现在的，别照你之前写过的内容），截图只用来对照，别凭截图猜数值。

## 做什么

- 设计目录：`C:\Users\Answers\Desktop\VelaFit\design\velafit-app-live`（17 屏，app 390×844）
- 做到：`C:\Users\Answers\Desktop\VelaFit\design\velafit-app-live-app`（新建项目：`npm create vite@latest velafit-app-live-app -- --template react-ts`，在 `C:\Users\Answers\Desktop\VelaFit\design` 里跑）
- 框架：React + Vite（TypeScript）
- 生成时间：2026-12-03 22:31（UTC+8）

## 屏幕和路由

| 屏 | 设计文件 | 建议路由 | 截图（handoff/shots/） | 跳到 |
| --- | --- | --- | --- | --- |
| 首页 · VelaFit | home.html | `/` | home-1.jpg、home-2.jpg | insights、me、nutrition、workout、scan |
| 饮食 · VelaFit | nutrition.html | `/nutrition` | nutrition-1.jpg、nutrition-2.jpg | meals-calendar、scan、home、workout、me |
| 拍照识别 · VelaFit | scan.html | `/scan` | scan-1.jpg、scan-2.jpg | nutrition |
| 运动 · VelaFit | workout.html | `/workout` | workout-1.jpg、workout-2.jpg | insights、library、session、home、exercise、plan-editor、nutrition、me、scan |
| 训练中 · VelaFit | session.html | `/session` | session-1.jpg | workout、session-rest、session-done、exercise、home |
| 组间休息 · VelaFit | session-rest.html | `/session-rest` | session-rest-1.jpg | workout、session-done、exercise、session、home |
| 训练完成 · VelaFit | session-done.html | `/session-done` | session-done-1.jpg | workout、session-rest、exercise、session、home |
| 动作详情 · VelaFit | exercise.html | `/exercise` | exercise-1.jpg、exercise-2.jpg | workout、library、plan-editor、session |
| 动作库 · VelaFit | library.html | `/library` | library-1.jpg、library-2.jpg、library-3.jpg · （还有 3 段没截） | workout、exercise、home、nutrition、me、scan |
| 数据洞察 · VelaFit | insights.html | `/insights` | insights-1.jpg、insights-2.jpg | home、nutrition、workout、me、scan |
| 设置 · VelaFit | me.html | `/me` | me-1.jpg、me-2.jpg、me-3.jpg | library、onboarding-gender、home、nutrition、workout、scan |
| 饮食日历 · VelaFit | meals-calendar.html | `/meals-calendar` | meals-calendar-1.jpg、meals-calendar-2.jpg | nutrition、home |
| 创建训练计划 · VelaFit | plan-editor.html | `/plan-editor` | plan-editor-1.jpg、plan-editor-2.jpg | workout |
| 性别 · VelaFit | onboarding-gender.html | `/onboarding-gender` | onboarding-gender-1.jpg | home、onboarding-height |
| 身高 · VelaFit | onboarding-height.html | `/onboarding-height` | onboarding-height-1.jpg | onboarding-gender、onboarding-goalweight |
| 目标体重 · VelaFit | onboarding-goalweight.html | `/onboarding-goalweight` | onboarding-goalweight-1.jpg | onboarding-height、onboarding-activity |
| 活动量 · VelaFit | onboarding-activity.html | `/onboarding-activity` | onboarding-activity-1.jpg | onboarding-goalweight、home |

## 设计变量

`tokens.css` 里 68 个变量（颜色 34 个：`--ink: #0b1a33`、`--ink-soft: #24334d`、`--muted: #5b6577`、`--muted-2: #687384`、`--line: rgba(11, 26, 51, .075)`、`--line-strong: rgba(11, 26, 51, .14)`、`--bg: #f5f6fa`、`--surface: #ffffff`、`--surface-2: #fbfcfe`、`--surface-3: #f2f4f9` …）。

- 把 tokens.css 原样放进项目的全局样式（如 `src/styles/tokens.css`）并在入口引入；组件样式里一律用 `var(--…)`，别写死色值、字号。
- 别的样式表：`app.css`、`components.css`（公共样式，拆进对应组件或全局样式）

## 几屏共用的部分（做成组件）

- `.statusbar`：17 屏都有（home、nutrition、scan、workout、session、session-rest、session-done、exercise、library、insights、me、meals-calendar、plan-editor、onboarding-gender、onboarding-height、onboarding-goalweight、onboarding-activity）→ `Statusbar` 组件
- `.dot-btn`：16 屏都有（home、nutrition、scan、workout、session、session-rest、session-done、exercise、library、insights、me、meals-calendar、onboarding-gender、onboarding-height、onboarding-goalweight、onboarding-activity）→ `DotBtn` 组件
- `.btn`：14 屏都有（home、nutrition、scan、workout、session、session-rest、session-done、exercise、meals-calendar、plan-editor、onboarding-gender、onboarding-height、onboarding-goalweight、onboarding-activity）→ `Btn` 组件
- `.content`：13 屏都有（home、nutrition、scan、workout、session、session-rest、session-done、exercise、library、insights、me、meals-calendar、plan-editor）→ `Content` 组件
- `.screen`：13 屏都有（home、nutrition、scan、workout、session、session-rest、session-done、exercise、library、insights、me、meals-calendar、plan-editor）→ `Screen` 组件
- `.topbar`：13 屏都有（home、nutrition、scan、workout、session、session-rest、session-done、exercise、library、insights、me、meals-calendar、plan-editor）→ `Topbar` 组件
- `.card`：12 屏都有（home、nutrition、scan、workout、session、session-rest、session-done、exercise、insights、me、meals-calendar、plan-editor）→ `Card` 组件
- `.nav`：8 屏都有（scan、session、session-rest、session-done、exercise、library、meals-calendar、plan-editor）→ `Nav` 组件
- `.bar`：7 屏都有（home、workout、session、session-rest、session-done、insights、meals-calendar）→ `Bar` 组件
- `.has-footer`：7 屏都有（scan、session、session-rest、session-done、exercise、meals-calendar、plan-editor）→ `HasFooter` 组件
- `.tabbar`：6 屏都有（home、nutrition、workout、library、insights、me）→ `Tabbar` 组件
- `.tb-add`：6 屏都有（home、nutrition、workout、library、insights、me）→ `TbAdd` 组件
- `.tb-home`：6 屏都有（home、nutrition、workout、library、insights、me）→ `TbHome` 组件
- `.tb-item`：6 屏都有（home、nutrition、workout、library、insights、me）→ `TbItem` 组件
- `icons.svg`：39 个图标（<symbol id>）→ 一个 `Icon` 组件按 id 取，或拆成单个 SVG 组件

## 交互和状态

- scan.html：1 个输入控件（做成受控组件、加校验和出错状态）
- library.html：1 个输入控件（做成受控组件、加校验和出错状态）
- plan-editor.html：2 个输入控件（做成受控组件、加校验和出错状态）
- 写了 `data-back` 的返回按钮：做成「返回上一页」（router.back() / navigation.goBack()），没有上一页时才去它写的 href。
- 悬停 / 聚焦 / 按下的样式 14 处：照搬，别丢。

## 图片和字体

- `assets/appicon.png`、`assets/chip-broccoli.png`、`assets/chip-chicken.png`、`assets/chip-tomato.png`、`assets/ex-barbell.png`、`assets/ex-dumbbell.png`、`assets/ex-flag.png`、`assets/ex-pushup.png`、`assets/ex-rope.png`、`assets/ex-stretch.png`、`assets/fonts/DingTalk-JinBuTi.ttf`、`assets/fonts/DMSans-VariableFont_opsz,wght.ttf`、`assets/fonts/PingFangSanShengTi-2.ttf`、`assets/fonts/SF-Compact-Rounded-Black.otf`、`assets/fonts/SF-Compact-Rounded-Bold.otf`、`assets/fonts/SF-Compact-Rounded-Heavy.otf`、`assets/fonts/SF-Compact-Rounded-Medium.otf`、`assets/fonts/SF-Compact-Rounded-Regular.otf`、`assets/fonts/SF-Compact-Rounded-Semibold.otf`、`assets/food-bento.png`、`assets/food-burger.png`、`assets/food-hero.png`、`assets/food-salmon.png`、`assets/food-sushi.png`、`assets/food-yogurt.png`、`assets/heart.png`、`assets/int-1.png`、`assets/int-2.png`、`assets/int-3.png`、`assets/int-4.png` …：照原样复制进项目的静态资源目录（public/ 或 src/assets/）

## 做法和验收

1. 搭骨架：新建项目 `npm create vite@latest velafit-app-live-app -- --template react-ts`，装好依赖和 react-router-dom；把 tokens.css（和公共样式表）搬进去。
2. 一屏一个页面，路由照上面的表；先抽几屏共用的组件，再拼页面。
3. 结构、文案、数字、图标照设计稿的 HTML 搬；class 名可以改成项目的习惯，样式值（间距、字号、颜色、圆角、阴影）一律用设计变量。
4. 每做完一屏：把开发服务器跑起来，调 `compare_design`（screen 填设计文件名，url 填这一屏在开发服务器上的地址），照差异图把不一样的地方改掉，直到差异在 3% 以内，或者剩下的差别说得出理由（比如真实数据、系统字体）。
5. 全部做完：每屏再对一遍；告诉用户做了哪些页面、怎么跑起来（命令和地址）、还有哪里和设计稿不一样。

别做：改设计（配色、文案、布局）、加设计稿里没有的功能、引入新的 UI 组件库（项目已经在用的除外）。
