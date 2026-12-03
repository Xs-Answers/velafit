# 数据管线：从三份原始数据到 1853 条可检索食物

## 0. 开源动作库（hasaneyldrm/exercises-dataset）

**已接入**：1324 个动作，每个都有 jpg 缩略图 + 180×180 循环 GIF + 中文分步说明，覆盖 10 个部位 / 24 类器械。

| 项 | 内容 |
|---|---|
| 仓库 | https://github.com/hasaneyldrm/exercises-dataset |
| 数据文件 | `data/exercises.json`（17MB，本仓库已下载到 `apps/api/data/raw/exercises-dataset.json`） |
| 许可 | **数据（名称/分类/部位/器械/目标/肌群/多语说明）MIT**；**素材（缩略图 + GIF）归 Gym visual**，按其条款使用，必须署名、只允许 180×180 |
| 署名 | 详情页显示 `素材：© Gym visual — https://gymvisual.com/`；列表底部有一行 overall credit |
| 素材地址 | 默认走 jsDelivr CDN：`https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@main/<相对路径>`；换 CDN / 离线镜像改 `MEDIA_BASE` |
| 导入 | `node src/db/import-exercise-dataset.ts` → 写入 `exercises`（source=`gymvisual`，external_id=`gv_0001`） |
| 与自有库的关系 | 自有 Orea 468 个（source=`orea`）与新库 1324 个并存，列表按「自有优先」排序；接口支持 `?source=orea|gymvisual` |

**性别（示范对象）**
- 数据表预留 `image_url_female / gif_url_female / media_kind`，接口 `?gender=female` 会优先取女版素材，没有就退回中性版，并在返回里带 `mediaKind` 与 `hasFemale`。
- 这个开源库**只有一套中性素材**（无性别差异），所以真实产品要「男女不同示范」有两条路：
  1. 用户在动作详情里上传自己的示范（图片 / GIF / 视频）——**按示范对象分开存在本机**，切到「女」就显示女版；
  2. 采购带男女角色的商业库（例如 RepDB 的 female add-on），把 `image_url_female / gif_url_female` 填进表里，接口不用改。

**本地动作（用户自建）**
- 页面 `/library/new`：名称、部位、器械、难度、类型、**示范对象**、说明 + 素材（图片 / GIF / 视频）。
- 元数据存 `localStorage['orea.localExercises']`，素材 Blob 存 **IndexedDB**（库 `orea-local`，store `media`）。
- 不上传服务端，换设备就没有——这是要求，也是隐私边界。

## 1. 数据源与规模（都是灌库后的真实计数）

| 源 | 文件 | 条数 | 每 100g 字段 | 许可 |
|---|---|---|---|---|
| 自有食物库 | `data/raw/food_bank.csv` | 497 条入库（源文件 505 行数据，空名跳过） | kcal / 碳水 / 脂肪 / 蛋白质 | 项目自带 |
| 中国食物成分表 | `data/raw/nutrients_data_cn.csv` | 1356 条 | kJ + 蛋白/脂肪/碳水 | 公开数据 |
| 训练动作库 | `data/raw/BreakdownData.json` | 468 动作 + 58 肌群 + 24 器械 + 9 部位 | — | 项目自带 |
| Open Food Facts | 运行时 API（按条码） | 按需缓存 | kcal/kJ + 三大营养素 + 糖/纤维/钠/盐 | ODbL |
| USDA FDC | 接口已接（`DEMO_KEY` 可用） | 未批量灌库 | 同上 | CC0 |

灌库后：`foods = 1853`、`food_aliases = 6704`（`pnpm db:seed` 输出）。

## 2. 归一化规则

### 2.1 CSV → foods

`food_bank.csv` 的列：`分类-中文, 分类-英文, 是否在搜索列展示, 图标文件名, 中文映射名称, 英文映射名称, 热量信息, 碳水, 脂肪, 蛋白质`。

- 别名列是**逗号分隔的长串**（`"西兰花, 青花菜, 绿花椰菜..."`），所以用完整 RFC4180 解析（带引号、逗号、BOM），不是 `split(',')`。
- `分类-中文` 空行表示「继承上一行分类」，解析时 carry-forward。
- 首个别名作 `name_zh`，其余中文别名权重 0.8、英文别名 0.5，写进 `food_aliases`。
- 图标文件名存成 `image_url = "icon:vegetable_broccoli"`（不强依赖 CDN）。
- `energy_basis = 'dataset'`。

`nutrients_data_cn.csv` 无表头，5 列：`名称, kJ, 蛋白, 脂肪, 碳水`。列义是按首行 `小麦粉(标准粉),1497kJ,11.2g,1.5g,73.6g` 与常见成分表数值比对**推断**出来的（`kJ ÷ 4.184` 得 kcal 也自洽）。这批统一 `energy_basis = 'dataset'`，`kcal = kJ / 4.184`。

### 2.2 Open Food Facts → foods

映射（注意单位陷阱）：

| OFF 字段 | 我们的字段 | 处理 |
|---|---|---|
| `energy-kcal_100g` | `kcal` | 直接用 |
| `energy-kj_100g` / `energy_100g` | `kj` | kJ |
| `proteins_100g` / `fat_100g` / `carbohydrates_100g` | 同名 `_g` | 直接用 |
| `sodium_100g` | `sodium_mg` | **OFF 是克，要 ×1000** |
| `salt_100g` | `salt_g` | 直接用；无钠时按 `盐 × 1000 ÷ 2.54` 反推钠 |
| `sugars_100g` / `fiber_100g` | `sugar_g` / `fiber_g` | 直接用 |

名称优先级：`product_name_zh` → `product_name` → `product_name_en` → `商品 {code}`。
每次查询都把 `raw_json` 落进 `barcode_products`，出问题能回溯到底层返回了什么。

## 3. 营养成分表解析（GB 28050）

### 3.1 结构

标准「1+4」：能量 + 蛋白质 + 脂肪 + 碳水化合物 + 钠，其余（糖、饱和脂肪、反式脂肪、膳食纤维、胆固醇）作为子项。

### 3.2 解析步骤

1. **归一化**：NFKC（全角→半角）、去 `\u3000`、统一标点、压空格。
2. **丢弃表头**：`营养成分表`、`项目`、`每100g`（只有当行内没有「数字+能量/质量单位」时才丢；`项目 每100g NRV%` 会被正确跳过，`能量 577kJ 7%` 不会被误杀）。
3. **逐行匹配营养素**，关键词按**越具体越先匹配**排序：
   `反式脂肪 > 饱和脂肪 > 胆固醇 > 膳食纤维 > 糖 > 钠 > 盐 > 能量 > 蛋白质 > 脂肪 > 碳水`
   ——顺序错了会出现「饱和脂肪 1.1g」被记成总脂肪。
4. **抽数值**：先把 `14%` 这类百分数摘出来（作为 NRV%），再取第一个「数字 + 单位」。
5. **识别基准**：
   - `每 100 克 / 每 100g` → `per_100g`；`每 100 毫升 / ml` → `per_100ml`
   - `每份（30 克）` / `每 30 克` → `per_serving` + `basisAmount = 30`
   - 只有「每份」没写克数 → 按 100g 处理并**警告**
   - 什么都没有 → 按 100g 处理并**警告**
6. **折算**：`per_serving` 时所有数值 × `100 / basisAmount`。
7. **补盐**：有钠无盐 → `盐 = 钠 × 2.54 / 1000`；反之 `钠 = 盐 × 1000 / 2.54`。

### 3.3 能量依据与交叉校验

`resolveEnergy` 的优先级：**标签 kcal > 标签 kJ > 17/37/17/8 反推 > 数据集值**，并把用了哪一个记进 `energyBasis`。

反推公式（GB 28050 能量系数，单位 kJ/g）：

```
kJ = 蛋白 × 17 + 脂肪 × 37 + 碳水 × 17 + 膳食纤维 × 8
kcal = kJ ÷ 4.184
```

标注值与反推值偏差 **> 20%** → 警告「能量与营养素不自洽」（标签错标和 OCR 读错行是最常见的两个原因）。

### 3.4 其他校验

| 规则 | 阈值 | 为什么要查 |
|---|---|---|
| 糖 ≤ 碳水 | +0.05g 容差 | 标签打错 / 读错行 |
| 饱和脂肪 ≤ 总脂肪 | +0.05g | 同上 |
| 反式脂肪 ≤ 总脂肪 | +0.05g | 同上 |
| NRV% 与 GB 参考值一致 | 差 ≤ 5 个百分点 | 参考值：能量 8400kJ、蛋白 60g、脂肪 60g、饱和脂肪 20g、碳水 300g、纤维 25g、钠 2000mg、胆固醇 300mg |
| 核心 5 项（能量/蛋白/脂肪/碳水/钠）识别数 | ≥ 3 项 | 少了就需要手工补录 |

### 3.5 置信度

```
confidence = clamp(识别到的核心项/5 × 0.85 + (无警告 ? 0.15 : 0.05), 0.2, 1)
```

前端把 `confidence < 0.9` 显示成黄色标签，把每条 `warnings` 原样展示——不替用户做决定，但把不确定性摆出来。

## 4. 灌库命令

```bash
pnpm db:reset                 # 删库（先停服务）
pnpm db:migrate               # 建表 + FTS + 视图
pnpm db:seed -- --demo        # 灌数据 + 默认用户 + 训练计划 + 19 条示例记录
```

`db:seed` 是幂等的：`foods` 用 `(source_id, external_id)` 唯一键 + `ON CONFLICT DO NOTHING`，重复跑不会翻倍；`--demo` 在已有记录时自动跳过。

## 5. 已知数据问题（不藏）

1. **`nutrients_data_cn.csv` 列义是推断的**（无表头）。如果哪天换个来源，务必重新核对列顺序——这是最容易静默出错的地方。
2. **`food_bank.csv` 有 8 行没进库**（中文名为空、英文别名也为空），没有硬造名字。
3. **OFF 的钠单位是克**，这是最容易写错的一处，代码里有注释 + 双向补算（钠↔盐）。
4. **`label.ts` 一行只认一个营养素**：OCR 把两行粘成一行时（`蛋白质 6g 脂肪 3.2g`），只会读到第一个。这种行会被「核心项识别不足」的警告拦住，不会静默出错。
5. **智能识图没做**：`label_scans.ocr_text` 与 `food_entries.photo_url` 是给后续接入留的位；OCR 需要额外引入（前端 Tesseract.js 或服务端 PaddleOCR）。
