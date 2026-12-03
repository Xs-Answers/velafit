# Orea · 吃与练

把 iOS 上的 **Orea**（`com.ziheng.orea` 1.3.1）重做成 Android 应用，并把 **Calmate**（饮食/断食）和 **Nosh**（食物库）里值得留的能力合进来：记录、解读、训练计划，一套打通。

原始素材（IPA、提取出来的资源、素材库推广图）不进仓库，见 [.gitignore](.gitignore)。

## 现在能做什么

**饮食**
- 条码扫描（EAN-8 / UPC-A / EAN-13 / GTIN-14 校验位、UPC↔EAN 补零匹配）→ 本地库 → 缓存 → Open Food Facts
- 营养标签解读：GB 28050 的 1+4 结构、17/37/17/8 kJ/g 能量系数、kJ↔kcal、钠↔盐 ×2.54、NRV%，再用 Atwater 交叉校验，偏差 > 20% 给警告
- 搜索：1853 条食物 / 6704 条别名，FTS5 trigram（≥3 字）+ LIKE 兜底（1–2 字）
- 语音/一句话记录：规则型 NLU 抽意图、餐次、数量（一碗=250g、一份=200g…），命中不足时让用户确认

**运动**
- 41 个运动项目（有氧 / 健身房 / 户外 / 其他），「＋」→ 选项目 → 卡路里、距离、起止时间 → 保存；没填热量按 MET × 体重 × 时长估
- 周视图 + **月历视图**，消耗/时长/次数把力量训练一起算进去
- 动作库：自有 468 个 + 开源库 **1324 个**（[hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset)，每个带 180×180 循环 GIF 与中文分步说明）；示范对象「男 / 女 / 通用」可切
- 自己加动作：图片 / GIF / 视频，**全部存在本机**（元数据 localStorage + 素材 IndexedDB），也能给内置动作「换一份我的示范」
- 训练计划：三分化 / 五分化 / 自由分化；自己排、用样例计划（Agent 示例，可改）、在当前计划上改

**展示**
- 视觉以 **ORE A 原 App 的还原稿**为准（`C:\Users\Answers\Desktop\OREA-ipa\orea-app\tokens.css`）：浅灰蓝底 `#F5F6FA`、白卡 + 柔和投影、深海军蓝文字 `#0B1A33`、靛蓝主色 `#6B85F8`、主按钮深蓝、数字圆体 + tabular-nums；底栏是毛玻璃 + 深色圆形 ＋
- 首页按原 App 的结构重排：能量环（还可以吃）+ 摄入/消耗双细条 + 三大营养素 + 今日训练 + 今日进度 2×2 + 运动记录 + 今天吃了
- 新增 **饮食日历**（整月日历 + 当天明细 + 日均/最高）、**高级版**（7 项权益 + 三档价格，示例内容）、**洞察/统计**（按周/按月/按年）
- `design/app/` 下是 18 屏静态快照（互链，可在设计工作台里点着走）

## 目录

```
android-app/          # 应用本体（pnpm workspace）
  apps/api/           # Fastify 5 + node:sqlite，零原生依赖，Node 26 直接跑 .ts
    src/domain/       # 纯函数：能量换算 / 标签解析 / 条码 / 搜索 / 计划 / 报表
    src/agent/        # 规则型 NLU + 三层食物检索
    src/routes/       # REST 接口
    test/             # 44 个单测
  apps/web/           # Vue 3.5 + Vite 6 + Pinia，Capacitor 6 出 Android
docs/                 # 取证报告、功能矩阵、架构、数据管线、Agent 设计、验证、构建
design/               # 风格草稿 + design/app 静态快照
ai_workspace/tools/   # 取证/取色/无头浏览器探针/快照脚本
```

## 本地跑起来

```bash
cd android-app
pnpm install
pnpm db:reset --demo        # 建表 + 灌库（食物 1853 / 动作 1792）+ 演示数据
pnpm dev:api                # http://localhost:8787
pnpm dev:web                # http://localhost:5173
```

开源动作库的 JSON 和素材按各自许可自行获取，见 [docs/DATA-PIPELINE.md](android-app/docs/DATA-PIPELINE.md)：

```bash
# 数据集（MIT 数据 / 素材归 Gym visual，需署名、只允许 180×180）
curl -L -o android-app/apps/api/data/raw/exercises-dataset.json \
  "https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/data/exercises.json"
node android-app/apps/api/src/db/import-exercise-dataset.ts
```

## 构建 Android

见 [docs/ANDROID-BUILD.md](android-app/docs/ANDROID-BUILD.md)。已产出过 4.21MB 的 debug APK，`adb` + CDP 驱动的 e2e 9/9 通过。

## 许可与第三方

- 本仓库代码：MIT（未附 LICENSE 前以仓库声明为准）
- 开源动作库的**数据** MIT，**素材**归 [Gym visual](https://gymvisual.com/)，按作者许可仅 180×180 分发，界面里保留署名
- Orea / Calmate / Nosh 的原始安装包与提取资源不在仓库内，也不随本仓库分发
