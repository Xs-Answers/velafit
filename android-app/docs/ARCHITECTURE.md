# 架构

## 1. 分层

```
┌──────────────────────────── 客户端 ─────────────────────────────┐
│ Vue 3 + Vite（apps/web）                                        │
│  pages/        10 个页面，一屏一个文件                          │
│  components/   RingProgress · MacroBar · FoodRow · TopBar · TabBar│
│  stores/app    当日状态（首页/记录/统计共享）                    │
│  api/client.ts 带类型的 fetch 封装（唯一出网口）                 │
│  styles/tokens.css  ★ 唯一设计来源                              │
└───────────────────────────────┬─────────────────────────────────┘
                                │ HTTP /api/*（开发时 Vite 代理 → :8787）
┌───────────────────────────────┴─────────────────────────────────┐
│ Fastify 5（apps/api）                                           │
│  routes/     foods · entries · stats · workout · me · agent     │
│  agent/      nlu（数量/单位/餐次）· agent（意图+候选+入账）      │
│  domain/     纯函数：label · energy · barcode · planner · report │
│              · search · dates                                   │
│  db/repo/    foods · entries · exercises · workout · me · reports│
│  db/         schema.sql · client(node:sqlite) · seed · migrate  │
└───────────────────────────────┬─────────────────────────────────┘
                                │ node:sqlite（WAL）
                        data/orea.db（+ FTS5 索引）
```

**规则：** `routes` 不写业务规则，`domain` 不碰数据库，`db/repo` 不写业务判断。这样改规则只需要动 `domain`，改表只动 `repo`。

## 2. 三条主链路的调用顺序

### 2.1 扫码记一餐

```
POST 无 → GET /api/foods/barcode/:code
  1. normalizeBarcode + validateBarcode（GS1 校验位；非法直接 400，并写入缓存 status=invalid）
  2. lookupCandidates（UPC-A ↔ 前补 0 的 EAN-13）
  3. foods.barcode 命中 → 直接返回（本地）
  4. barcode_products 命中 not_found → 直接返回「没查到」（避免反复打远端）
  5. fetch Open Food Facts（8s 超时）→ 映射成每 100g → upsert 成 foods(source=openfoodfacts)
     → 写入 barcode_products（raw_json 留档）
  6. 返回 { found, provider, food, warnings, fromCache }
POST /api/entries { foodId, grams, meal } → 从 foods 折算出营养快照写 food_entries
```

### 2.2 营养成分表记一餐

```
POST /api/label/parse { text }
  → normalize（NFKC / 全角）→ 逐行匹配营养素（越具体越先匹配）
  → 识别基准（每 100g / 每 100ml / 每份 N 克）→ 折算到每 100g
  → 钠 ↔ 盐互补（×2.54）
  → resolveEnergy：标签 kcal > 标签 kJ > 反推(atwater) > 数据集
  → 一致性校验（能量 vs 反推、糖 ≤ 碳水、饱和/反式 ≤ 脂肪、NRV% vs GB 参考值）
  → { per100, raw, nrv, energyBasis, confidence, warnings }
POST /api/label/save { text, name }
  → 同上 + 写 foods(source=label) + 写 label_scans（原文与警告留档）
```

### 2.3 语音记一餐

```
POST /api/agent/log { text, commit }
  → detectIntent（water / weight / workout / stats / food）
  → detectMeal（显式词优先，否则按当前时间）
  → splitSegments（、，和 / 还有 / 配 …）
  → 每段：parseQuantity（中文数字+量词 → 克）→ normalizeQuery（去量词/餐次词）
          → searchFoods（别名精确 > 前缀 > FTS trigram > LIKE）
          → confidence = 命中分 × 0.7 + 与第二名差距 × 1.2
  → needsConfirm = 有未命中 / 置信 < 0.7
  → commit=true 时写 food_entries(source=agent)
  → 无论是否 commit，都写 agent_turns（transcript / intent / latency / 结果）
```

## 3. 关键设计决策

| 决策 | 原因 | 代价 |
|---|---|---|
| `foods` 统一「每 100g」+ `energy_basis` 字段 | 不同来源口径不同（自有库给 kcal、成分表给 kJ、OFF 给 kJ 或 kcal、标签给每份），归一化之后比较才有意义；同时把「这个热量是怎么来的」暴露给前端 | 展示时要按份换算 |
| `food_entries` 冗余营养快照 | 食物库会更新（条码商品被修正、标签被重扫），历史记录不能跟着变 | 存储略冗余 |
| FTS5 trigram + LIKE 兜底 | trigram 对中文子串最省事，但 <3 字（「鸡胸」）查不到，必须兜底 | 两套查询路径要单测 |
| Agent 规则优先、LLM 可选 | 可复现、可单测、离线可用；LLM 只做最后一层重排，输出仍要过同一套校验 | 复杂口语（「昨天那家店的招牌」）解析不了 |
| 周报规则生成 | 每条结论可追溯到数字，不产生无法验证的断言 | 文案不如 LLM 花哨 |
| 计划生成是纯函数 | 有 468 个动作也不影响可测性；动作库太小时的退化行为可以写死并测试 | 生成质量受模板限制 |

## 4. 数据一致性约束

- `food_entries.food_id` 外键 `ON DELETE SET NULL`：食物被删，记录保留（有快照）。
- `foods` 的 FTS 由触发器同步（insert / update / delete 三条），不依赖应用层维护。
- `barcode_products` 是纯缓存：查不到也写一条 `not_found`，带 `fetched_at`，避免每次扫都打远端。
- `weekly_reports` 以 `week_start`（周一）为主键，`ON CONFLICT DO UPDATE`，同一周重复生成幂等。
- 所有日期都是本地 `yyyy-MM-dd` 字符串（不存时间戳），周口径固定「周一起算」，避免时区问题。

## 5. 前端结构

- **一屏一个文件**（`pages/*.vue`），布局用 `max-width: 520px` 居中，桌面打开也不散。
- **状态**：`stores/app.ts` 只管「当前日期 + 当日数据 + 用户目标」，页面自己拉自己需要的接口（统计页拉区间、训练页拉计划）。没有全局大 store。
- **设计变量**：`styles/tokens.css` 里颜色/字号/圆角/间距/阴影/动效/安全区全部是变量；页面里不出现裸 hex。
- **触控与安全区**：所有可点元素 ≥ 44×44，`.page` 有 `--safe-top`，底栏有 `--safe-bottom`（真机上换成 `env(safe-area-inset-*)`）。
- **Capacitor**：`capacitor.config.ts` 里 `webDir: dist`、`androidScheme: https`；`android/` 已生成。

## 6. 已知边界

- 单用户（`users.id = 1`），没有鉴权层。
- Agent 没有对话记忆（每次独立解析），也没有用 LLM。
- 动作示范视频/示意图是原始数据的 CDN 地址，本项目没有搬运素材。
- Health Connect / 蓝牙秤 / 小组件没有原生实现，接口位在 `apps/web/src/api/` 之外预留。
