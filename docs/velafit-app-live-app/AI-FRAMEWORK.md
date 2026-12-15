# 食物识别框架（多模态大模型 + 外接 API）

一套能跑的骨架：**模型只负责「这是什么 + 多少克」，热量一律由本地食物库算。**
这样模型换了、涨价了、抽风了，热量数字都不会跟着漂——因为乘法和查表在本地。

```
┌──────────────┐   拍照/文字    ┌────────────────┐   JSON   ┌──────────────┐
│  React 前端   │ ─────────────▶ │  server/index   │ ───────▶ │ 多模态大模型  │
│ add-meal 面板 │  /api/recognize│  providers/lib  │  图像    │ 外接 API      │
└──────────────┘ ◀───────────── └────────────────┘ ◀─────── └──────────────┘
        ▲          items+totals         │ 查表算热量
        │                              ▼
   食物贴纸落图表            public/data/foods.json（1780 条，每 100g 营养）
```

## 一、模型怎么选（性价比）

这类任务的特点：**单张图 → 几十个字的结构化输出**。一张 1024px 的图约 1–1.5k input token，输出不到 100 token，
所以贵模型的差价会被「识别次数」放大，便宜模型完全够用。

| 档位 | 代表模型 | 适合度 | 说明 |
| --- | --- | --- | --- |
| 首选（海外） | `gemini-2.0-flash` / `gemini-2.5-flash` | ★★★★★ | 视觉强、单图极便宜、有免费额度，中文食物名也认 |
| 首选（国内） | `qwen-vl-plus`（通义千问） | ★★★★★ | 中文菜名最准、OpenAI 兼容接口、便宜 |
| 备选（国内） | `glm-4v-flash`（智谱） | ★★★★☆ | 有免费额度，适合做前置尝试 |
| 备选 | `doubao-1.5-vision-pro`、`gpt-4o-mini` | ★★★☆☆ | 都能用，按你已有的账号走 |
| 别常规用 | `qwen-vl-max`、Gemini Pro、GPT-4o 全量 | ★★☆☆☆ | 单价是 flash 档的 4–15 倍，只用来兜底升级 |

**推荐组合（省钱的级联）**：`glm-4v-flash`（免费额度）或 `qwen-vl-plus` 先跑 →
返回里 `confidence < 0.5` 或 `unmatched` 不为空时，换 `gemini-2.5-flash` 重跑一次。
一次识别成本大致在 **$0.0002–0.002**（按量级估，具体以各家官网价为准）。代码里 `server/providers.mjs` 的 `PRICES` 只用于估算展示。

## 二、目录

```
server/
  index.mjs       HTTP 服务：/api/health、/api/recognize、限流、结果缓存
  providers.mjs   模型适配：openai 兼容（千问/GLM/豆包/Moonshot/OpenAI）+ gemini + mock
  lib.mjs         解析 JSON → 对齐食物库 → 按克数算热量
public/data/foods.json   1780 条食物（food_bank 492 + 中国食物成分表 1288），每 100g 热量/碳水/蛋白/脂肪
scripts/build-foods.mjs  从原始 CSV 重建 foods.json
src/pages/Nutrition.tsx  拍照/文字面板 → POST /api/recognize → 结果卡 + 贴纸
```

## 三、跑起来

```bash
cd design/velafit-app-live-app

# 1) 食物库（首次或换数据源时）
pnpm build:foods

# 2) 起 API（不配 key 就是 mock，前端流程照样能跑）
pnpm dev:api

# 3) 起前端（vite 已把 /api 代理到 127.0.0.1:8787）
pnpm dev
```

接真模型：

```bash
# 通义千问（OpenAI 兼容模式）
AI_PROVIDER=openai \
AI_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1 \
AI_MODEL=qwen-vl-plus \
AI_API_KEY=sk-xxx \
node server/index.mjs

# Gemini
AI_PROVIDER=gemini AI_MODEL=gemini-2.0-flash GEMINI_API_KEY=xxx node server/index.mjs

# 智谱 GLM（免费用量）
AI_PROVIDER=openai AI_BASE_URL=https://open.bigmodel.cn/api/paas/v4 \
AI_MODEL=glm-4v-flash AI_API_KEY=xxx node server/index.mjs
```

接口：

```bash
curl -s http://127.0.0.1:8787/api/health

curl -s http://127.0.0.1:8787/api/recognize -H 'content-type: application/json' \
  -d '{"note":"红烧牛肉面一碗，加了一个卤蛋","meal":"晚餐"}'

# 拍照：image 传 dataURL
curl -s http://127.0.0.1:8787/api/recognize -H 'content-type: application/json' \
  -d "{\"image\":\"data:image/jpeg;base64,$(base64 -w0 meal.jpg)\",\"meal\":\"午餐\"}"
```

返回（实测，mock 模式）：

```json
{"ok":true,"meal":"晚餐","items":[
  {"name":"牛肉面","portion_g":480,"confidence":0.82,"matched":true,"foodId":"fb_313",
   "kcal":720,"carb":105.6,"protein":33.6,"fat":19.2},
  {"name":"卤蛋","portion_g":55,"confidence":0.76,"matched":false,"kcal":0}
 ],"totals":{"kcal":720,"carb":105.6,"protein":33.6,"fat":19.2},
 "unmatched":["卤蛋"],"model":"mock","cost":{"usd":0},"elapsedMs":3}
```

## 四、几个关键设计

**1. 热量不由模型给。** 模型输出里只允许出现 `name / portion_g / confidence`；`kcal`、三大营养素全部由
`lib.mjs` 用 `foods.json` 的每 100g 数据乘出来。好处：模型幻觉不会直接变成热量；同一食物不同模型算出来一样。

**2. 匹配不上就明说。** `matched:false` + `unmatched` 列表，前端展示「库里没找到，需手动选」，客户端拿这条去搜库补上。
不假装算对了——错 0 kcal 比错 300 kcal 好排查。

**3. 缓存按图哈希。** 同一张照片重复提交不再请求模型（`sha256(image+note)`），省费用也省延迟。

**4. 限流 + 体积上限。** 每 IP 每分钟 20 次、单请求 8 MB 上限，防止一张大图把带宽和额度打穿。

**5. 前端压缩再上传。** `createImageBitmap` + canvas 压到长边 1024、JPEG 0.82，再转 dataURL，token 与流量都省一半以上。

**6. 贴纸就是那张照片。** 保存时把拍摄图（dataURL）直接当贴纸存，图上就是用户看到的那盘菜——plog 感来自这里。

## 五、还没做的（按优先级）

1. **份量交互**：结果卡上的「改份量」现在是死按钮，接一个克数滑杆，改完重算
2. **候选重选**：「换食材」接食物库搜索（已有 1780 条，加个 `/api/foods?q=` 就行）
3. **级联升级**：`confidence<0.5` 时自动换强模型重跑一次
4. **多菜盘**：现在整盘当一个整体识别，多菜场景需要先检测分割（YOLOv8n + FoodSeg103，见 docs/FOOD-AI.md）
5. **落库**：现在结果只在内存里，接后端持久化后贴纸才是真的「记录」
6. **成本看板**：`cost` 已经算了，攒一张表按天统计
