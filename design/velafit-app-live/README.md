# VelaFit 设计包（设计台可微调版）

`C:\Users\Answers\Desktop\VelaFit\design\velafit-fitness-app` 那个 React + Vite 应用，**每条路由渲染成的静态稿**，一份 17 屏的设计包。
用设计台打开这个目录就能像普通设计稿一样点选、改字、调样式、体检、导出。

- 生成方式：跑着的开发服务器上逐条路由 dump DOM → 抽出 `#root` → 重写资源与链接路径 → 包进 `tokens.css / app.css / components.css` + 该屏的页面样式
- 和 App 的关系：App 是源码（`design/velafit-fitness-app`），这里是它的静态快照。**微调只改这里不会回到 App**；要两边一致，告诉我，我改 App 再重新生成这一包

## 屏与文件

| 文件 | 屏 | App 路由 |
| --- | --- | --- |
| `home.html` | 首页 | `/` |
| `nutrition.html` | 饮食 | `/nutrition` |
| `scan.html` | 拍照识别 | `/scan` |
| `workout.html` | 运动 | `/workout` |
| `session.html` | 训练中 | `/session` |
| `session-rest.html` | 组间休息 | `/session?state=rest` |
| `session-done.html` | 训练完成 | `/session?state=done` |
| `exercise.html` | 动作详情 | `/exercise` |
| `library.html` | 动作库（1324 个动作的真实数据） | `/library` |
| `insights.html` | 数据洞察 | `/insights` |
| `me.html` | 设置 | `/me` |
| `meals-calendar.html` | 饮食日历 | `/meals-calendar` |
| `plan-editor.html` | 创建训练计划 | `/plan-editor` |
| `onboarding-gender.html` | 性别 · 1/9 | `/onboarding-gender` |
| `onboarding-height.html` | 身高 · 3/9 | `/onboarding-height` |
| `onboarding-goalweight.html` | 目标体重 · 6/9 | `/onboarding-goalweight` |
| `onboarding-activity.html` | 活动量 · 8/9 | `/onboarding-activity` |

## 结构

```
velafit-app-live/
  home.html … onboarding-activity.html   17 屏静态稿（互链，点着能走）
  tokens.css      设计变量（颜色 / 字号阶梯 / 间距 / 圆角 / 阴影 / 动效）
  app.css         公共样式（卡片 / 按钮 / 列表行 / 固定底栏 / 引导骨架 / AI 提示块）
  components.css  状态栏 / 底栏 / 分组标题
  icons.svg       37 个图标（<symbol>）
  assets/         图片与字体（字体 34 MB，未进 git）
```

每屏的页面样式内联在 `<style>` 里，选择器带 `.p-<屏>` 前缀，屏与屏之间不会串味。

## 注意

- **字体没进仓库**：`assets/fonts/` 是 Apple SF Compact Rounded、钉钉进步体等，从 IPA 里抽出来的，版权归各自作者。缺了会自动退回系统字体；要用就从 `design/velafit-fitness-app/public/assets/fonts/` 复制过来。
- **动作库的图走外网**：1324 个动作的图示与 GIF 来自 [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset)（MIT 数据 / 素材 © Gym visual），链接是 jsDelivr 直链，断网时卡片图会空、但布局不变。
- 三屏 `session*` 是同一条路由的三种状态，静态化后拆成了三个文件，方便分别微调。
- 这一包是**快照**：在这里改不会同步回 App，反之亦然。要改真实逻辑改 App。

## 首页周条 = 日期选择器

home.html 顶上的 7 个日期不是跳转链接，是在**同一屏里切当天数据**：点「四 17」停在首页、把数字换成 17 日的，
不再跳到饮食页。用的是设计台的「状态」机制（文件里 dsh-states），7 天各一个状态：

| 状态 | 日期 | 摄入 / 消耗 / 还可以吃 | 运动记录 |
| --- | --- | --- | --- |
| default | 18 日 · 今天 | 1,680 / 720 / 270 | 有 |
| d17 | 17 日 · 昨天 | 1,896 / 585 / 54 | 有 |
| d16 | 16 日 · 周三 | 1,742 / 610 / 208 | 有 |
| d15 | 15 日 · 周二 | 1,760 / 705 / 190 | 空态 |
| d14 | 14 日 · 周一 | 1,842 / 640 / 108 | 空态 |
| d19 / d20 | 19 / 20 日 | 0 / 0 / 1,950 | 空态 |

标题、日期、能量环进度、三项宏量、四项指标、进度条宽度都跟着当天数据变；训练区块标题在非今天显示「当天训练」。
App 里同一份数据在 src/pages/Home.tsx，点击切 React state，也支持深链 /?day=17。

## 周条统一：首页 / 饮食 / 运动

三屏顶上的 7 个日期都是**同屏切换当天数据**，不跳页：

| 屏 | 切换什么 |
| --- | --- |
| home.html | 标题、日期、能量环进度、摄入/消耗/还可以吃、三项宏量、四项指标、进度条、运动记录（有/空态）、训练区块标题 |
| 
utrition.html | 还可以吃、已摄入/上限、四段堆叠条与图例、四餐的餐次列表（有记录 / 空态） |
| workout.html | 训练日卡（训练日 / 休息日）、三个数据格（计划 or 完成）、当天动作列表（4 个动作 / 休息日空态） |

三屏的 7 天数据互相咬合：饮食每天的摄入 = 当天四餐之和，运动页的训练日与 plan-editor.html 的安排一致（周一胸部、周三腿部、周五背部、周六肩臂，周二/四/日休息），首页的训练卡说的就是周五这一天。

App 里同一份数据在 src/pages/Home.tsx、Nutrition.tsx、Workout.tsx，点击切 React state，也支持深链 /?day=17、/nutrition?day=17、/workout?day=17。
