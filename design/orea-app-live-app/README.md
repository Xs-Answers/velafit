# Orea · 吃与练（orea-app-live-app）

按 `design/orea-app-live` 那份 **17 屏设计包**做出来的 React + Vite 应用，**一屏一条路由，17 屏对 17 条**。
所有功能免费，没有任何会员、订阅、价格、试用或权限锁。

- 设计稿：`design/orea-app-live`（静态包，设计台里可微调）
- 交接说明：`design/orea-app-live/handoff/HANDOFF.md`
- 同源的另一个版本：`design/orea-fitness-app`（从原始设计稿构建，session 是一屏三态）

## 跑起来

```bash
cd design/orea-app-live-app
pnpm install
node scripts/build-exercises.mjs   # 动作库数据（1.6 MB，从开源数据集生成，不进仓库）
pnpm fetch:media                   # 动作库素材本地化（1324 图 + 1324 GIF，131 MB，不进仓库）
pnpm dev                            # http://127.0.0.1:5274
pnpm build                          # tsc --noEmit + vite build
```

## 17 条路由

| 路由 | 设计文件 | 屏 |
| --- | --- | --- |
| `/` | home.html | 首页 |
| `/nutrition` | nutrition.html | 饮食 |
| `/scan` | scan.html | 拍照识别 |
| `/workout` | workout.html | 运动 |
| `/session` | session.html | 训练中 |
| `/session-rest` | session-rest.html | 组间休息 |
| `/session-done` | session-done.html | 训练完成 |
| `/exercise` | exercise.html | 动作详情（`?id=0001` 读动作库真实数据） |
| `/library` | library.html | 动作库（1324 个动作） |
| `/insights` | insights.html | 数据洞察 |
| `/me` | me.html | 设置 |
| `/meals-calendar` | meals-calendar.html | 饮食日历 |
| `/plan-editor` | plan-editor.html | 创建训练计划 |
| `/onboarding-gender` | onboarding-gender.html | 性别 · 1/9 |
| `/onboarding-height` | onboarding-height.html | 身高 · 3/9 |
| `/onboarding-goalweight` | onboarding-goalweight.html | 目标体重 · 6/9 |
| `/onboarding-activity` | onboarding-activity.html | 活动量 · 8/9 |

训练三种状态做成同一个组件 `Session`，靠 `forceState` 参数或 `?state=` 决定，所以 `/session`、`/session-rest`、`/session-done` 共用一份代码。

## 结构

```
src/
  main.tsx             入口（BrowserRouter + tokens / app / components 三张样式表）
  App.tsx              17 条路由
  components/index.tsx Statusbar / Tabbar（4 标签 + 右侧 ＋）/ SectionHead
  lib/exercises.ts     动作库类型、中文标签映射、加载与筛选
  pages/*.tsx          一屏一个文件，配套 *.css（选择器带 .p-<屏> 前缀，屏间不串味）
  styles/tokens.css    设计变量（颜色 / 字号阶梯 / 间距 / 圆角 / 阴影 / 动效）
  styles/app.css       公共样式（卡片 / 按钮 / 列表行 / 固定底栏 / 引导骨架 / AI 提示块）
  styles/components.css 三个共用组件的样式
public/
  assets/              图片与字体（字体 34 MB，gitignore）
  icons.svg            37 个图标
  data/exercises.json  动作库数据（生成物，gitignore）
```

## 验收

对着设计包逐屏 `compare_design` 实测：

- **16 屏 0.0%**（首页、饮食、拍照识别、运动、训练中、组间休息、训练完成、动作详情、数据洞察、设置、饮食日历、创建训练计划、引导四屏）
- **动作库 1.0%**：唯一差别是设计包的快照里缩略图没加载出来（显示 alt 文字），应用里正常出图；功能相同的部分一致
- 17 条路由无 JS 报错；`pnpm build` 通过（58.9 KB CSS / 247 KB JS，gzip 70 KB）

## 和设计包的关系

- 这份代码**照设计包做**；设计包里改样式不会自动回到这里。在画布上微调设计包后，告诉我，我同步到这里的 `src/pages/*.css`。
- 动作库素材已本地化到 public/media/，运行期不走 CDN；缓存与部署细节见 [docs/MEDIA.md](docs/MEDIA.md)
- 动作库数据来自 [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset)（MIT 数据 / 素材 © Gym visual，署名 + 180×180 使用）。
- `public/assets/fonts/` 是从 IPA 里抽的 Apple SF Compact Rounded、钉钉进步体等，仅本地开发使用，对外分发前替换。
