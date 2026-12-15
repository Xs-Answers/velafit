# 后端：Node 服务 + 多模态大模型 + 数据管道

工程位置：`design/velafit-app-live-app/server`（`index.mjs` / `providers.mjs` / `lib.mjs`）。

---

## 1. 为什么自己写 200 行而不是上框架

需求极窄：一个识别接口 + 一个健康检查。引入 Express/Fastify 意味着多一层依赖、多一份构建、多一点冷启动。
用 `node:http` 直接写，收益是：零运行时依赖、启动 <100 ms、代码全在一个屏里可读完。

```js
POST /api/recognize   { image: "data:image/jpeg;base64,...", note?: string, meal?: string }
GET  /api/health      { ok, provider, model, hasKey, foodDb, cacheSize }
```

工程上的四道闸门（都在 `index.mjs`）：

| 闸门 | 实现 | 目的 |
| --- | --- | --- |
| 体积上限 | 8 MB，超了直接 `req.destroy()` | 一张大图不能打穿带宽 |
| 限流 | 每 IP 每分钟 20 次（内存桶） | 挡住脚本刷额度 |
| 缓存 | `sha256(image + note)` 作 key，命中直接返回 `cached: true` | 同一张照片不重复计费 |
| 统一错误 | `{ ok:false, error }`，HTTP 500/429 | 前端只判一个字段 |

---

## 2. 多模态适配层：一套接口盖 5 家厂商

```js
// providers.mjs
export const config = { provider, model, baseUrl, apiKey }   // 全部来自环境变量

export async function recognizeWith(imageDataUrl, note) {
  if (config.provider === 'mock' || !config.apiKey) return mock(...)     // 没 key 也能跑通流程
  if (config.provider === 'gemini') return await callGemini(...)
  return await callOpenAI(...)                                          // OpenAI 兼容
}
```

- **OpenAI 兼容形态覆盖**：通义千问（DashScope 兼容模式）、智谱 GLM、豆包、Moonshot、OpenAI 本身
- **Gemini 形态**：`generateContent` + `inlineData`，`responseMimeType: application/json`
- **mock**：没配 key 返回示例数据，前端全流程可演示、CI 可跑

切换只改三个环境变量：

```bash
AI_PROVIDER=openai AI_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1 \
AI_MODEL=qwen-vl-plus AI_API_KEY=sk-xxx node server/index.mjs
```

**面试讲法**：适配层的价值不是「支持多家」，而是**把厂商差异关在一个文件里**。
两者 API 形态不同（一个是 messages + image_url，一个是 parts + inlineData），
但提示词、结果解析、错误处理、计费统计全部复用，换厂商不动业务代码。

---

## 3. 抗幻觉设计：模型只做感知，热量本地算

这是整个项目的核心决策。

```
照片 → 多模态模型（只输出 食物名 + 克数 + 置信度）
     → 本地食物库匹配（1,780 条，每 100 g 营养）
     → 热量 = 每 100 g 热量 × 克数 / 100
     → 汇总碳水/蛋白/脂肪
```

模型被明确告知「不要算热量」，输出契约只有三个字段：

```json
{"dish":"红烧牛肉面","items":[{"name":"牛肉面","en":"braised beef noodles","portion_g":480,"confidence":0.82}]}
```

为什么这么做：

| 让模型报热量 | 只让模型报份量（本方案） |
| --- | --- |
| 同一盘菜两次问差 30% | 同一份量算出来永远一样 |
| 换模型数字就变 | 换模型数字不变 |
| 无法审计 | 每一步可复算（食物 id + 克数 + 每 100 g 值） |
| 幻觉直接进业务数字 | 幻觉只影响「识别错」，可被用户一眼看出并改 |

实测（mock 端到端）：

```
输入：红烧牛肉面一碗，加了一个卤蛋
输出：牛肉面 480 g → 命中 fb_313 → 720 kcal（碳水 105.6 / 蛋白 33.6 / 脂肪 19.2）
      卤蛋 55 g → matched:false → 进 unmatched，让用户手动选
```

**面试讲法**：这是典型的「把确定性的部分留给代码，把概率性的部分交给模型」。
代价是份量误差仍是主要误差源（±20–30%），所以产品上永远保留「改份量」入口——
不是能力不足的补丁，而是对误差来源的正视。

---

## 4. 匹配算法：别名最长匹配

`foods.json` 每条带别名数组（`牛肉面 / 红烧牛肉面 / 香辣牛肉面 …`）：

```js
完全相等 → 100 + 词长
互相包含 → 50 + min(词长)
取分数最高的一条，命中即返回 foodId
```

返回里带 `matched` 与 `unmatched`——**匹配不上就明说**，不假装算对了。
错 0 kcal 比错 300 kcal 好排查，这是数据层的诚实原则。

---

## 5. 成本模型

```js
export const PRICES = { 'gemini-2.0-flash': {in:0.1,out:0.4}, 'qwen-vl-plus':{in:0.21,out:0.63}, ... }
// 用响应里的 usage 算，返回给前端显示：$0.000412
```

- 单张 1024 px 图 ≈ 1–1.5 k input token，输出 < 100 token → 单次成本量级 **$0.0002–0.002**
- 便宜档跑全量，`confidence < 0.5` 或 `unmatched` 非空时再换强模型重跑一次（级联升级）
- 哈希缓存把「同一张图重复提交」的成本直接归零

**面试讲法**：多模态应用的成本控制不是选最便宜的模型，而是三件事叠起来——
**压输入**（图片压缩）、**减调用**（缓存）、**分级**（先便宜后精准）。

---

## 6. 数据管道：CSV → JSON

`scripts/build-foods.mjs`：

1. 手写 CSV 解析器（支持引号内逗号与换行）——不用库，因为只有两列需要容错
2. `food_bank.csv` 492 条：中文名 + 别名 + 每 100 g 热量/碳水/蛋白/**脂肪（注意列序，fat 在第 8 列、protein 在第 9 列）**
3. `nutrients_data_cn.csv` 1,288 条：能量单位是 **kJ，要 ÷ 4.184** 换成 kcal，且**无表头**
4. 合并去重（按中文名），输出 `public/data/foods.json`（1,780 条，358 KB）

踩过的坑：最初把整格「牛肉面, 红烧牛肉面, 香辣牛肉面…」当成了主名，导致接口返回的食物名是一长串别名。
改成「按逗号切开，第一段当主名，全部分段进别名」。

---

## 7. 生产化清单（诚实标注还没做）

- [ ] 结果持久化（现在只在内存，重启即丢）
- [ ] 图片存对象存储（现在 base64 进请求体，只适合小流量）
- [ ] 鉴权与配额（现在只有 IP 限流）
- [ ] 限流/缓存换 Redis（多实例部署时必须）
- [ ] 结构化日志 + 指标（现在只有一行 console）
- [ ] 级联升级的自动触发（现在是前端手动「重新识别」）

**面试讲法**：这份清单本身就是亮点——说明我知道 demo 到生产的距离在哪，
而不是把「能跑通」说成「做完了」。
