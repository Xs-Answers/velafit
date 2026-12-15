# VelaFit · 吃与练（velafit-app-live-app）

主工程目录：React 18 + Vite 5 + TypeScript 前端、FastAPI 后端、Capacitor Android 工程。
基于 `design/velafit-app-live` 的 17 屏设计稿实现，另加 AI 教练页，共 **18 条路由**。
所有功能免费，不含会员、订阅、价格、试用或权限锁。

## 跑起来

```bash
# 前端
cd design/velafit-app-live-app
pnpm install
node scripts/build-exercises.mjs   # 动作库数据（约 1.4 MB，生成物不进仓库）
pnpm fetch:media                   # 动作库素材本地化（不进仓库）
pnpm dev                           # http://127.0.0.1:5274

# 后端（另开终端；FastAPI，端口 8787，Vite 把 /api 代理到这里）
python -m pip install -r backend/requirements.txt
pnpm dev:api                       # 等价于 pnpm dev:fastapi
```

旧版 Node 后端 `server/index.mjs` 仍保留，可用 `pnpm dev:node-api` 单独启动，默认端口 **8788**；它不是当前前端 `/api/state` 的默认后端。

## 18 条路由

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
| `/library` | library.html | 动作库（1,324 个动作） |
| `/insights` | insights.html | 数据洞察 |
| `/me` | me.html | 设置 |
| `/meals-calendar` | meals-calendar.html | 饮食日历 |
| `/plan-editor` | plan-editor.html | 创建训练计划 |
| `/onboarding-gender` | onboarding-gender.html | 性别 · 1/9 |
| `/onboarding-height` | onboarding-height.html | 身高 · 3/9 |
| `/onboarding-goalweight` | onboarding-goalweight.html | 目标体重 · 6/9 |
| `/onboarding-activity` | onboarding-activity.html | 活动量 · 8/9 |
| `/agent` | — | AI 教练（多模态对话 + 工具调用） |

训练三种状态共用一个 `Session` 组件，靠 `forceState` 参数或 `?state=` 决定。

## 结构

```
src/
  main.tsx             入口（BrowserRouter + tokens / app / components 三张样式表）
  App.tsx              18 条路由 + 左滑返回 + 原生桥接
  components/          Statusbar / Tabbar / MotionUI / DailyPlogStudio 等
  lib/                 api.ts / store.ts / auth.ts / native.ts / exercises.ts ...
  pages/*.tsx          一屏一个文件，配套 *.css（选择器带 .p-<屏> 前缀）
  styles/              tokens.css / app.css / components.css / liquid-glass.css
backend/
  app/                 FastAPI 应用（core / routers / services / schemas / models / repositories）
  tests/               pytest（含 MCP stdio 与本地解析器回归测试）
  evals/               30 条 Agent 评测 + 压测脚本
  mcp_server.py        MCP stdio Server
  alembic/             数据库迁移
server/                旧版 Node 后端（端口 8788）
public/
  data/foods.json      1,780 条食物库（跟踪）
  data/exercises.json  1,324 条动作库（生成物，gitignore）
  assets/              图片与字体
android/               Capacitor 原生工程
```

## 验证

```bash
# 前端类型检查与生产构建
node_modules/.bin/tsc --noEmit -p tsconfig.json
pnpm build

# 后端测试
python -m pytest backend/tests -q

# Agent 本地评测（零 API Key，临时 SQLite）
python -m backend.evals.agent_eval --mode local
```

## 和设计包的关系

- 这份代码以设计包为准；设计包里改样式后同步到 `src/pages/*.css`。
- 动作库素材本地化到 `public/media/`，运行期不走 CDN；部署细节见 `docs/MEDIA.md`。
- 动作库数据来自 [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset)（MIT 数据 / 素材 © Gym visual，署名 + 180×180 使用）。
- `public/assets/fonts/` 是从 IPA 里抽的 Apple SF Compact Rounded、钉钉进步体等，仅本地开发使用，对外分发前替换。
- 架构、Agent 与 Cloud Run 运维详见仓库根目录 `PROJECT-AND-SERVER-OVERVIEW.md`。
