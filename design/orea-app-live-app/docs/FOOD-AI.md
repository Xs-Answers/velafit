# 拍照识别热量：开源策略与落地路径

目标：一张食物照片 → 识别是什么、多少量、多少卡 → 变成一张**食物贴纸**贴在图表下方。
这份文档把开源里跑得通的几条路摊开，给出对本项目的取舍，以及现在这套 UI 里「相机 → 结果 → 贴纸」该接在哪。

## 一、三条技术流派

### 1. 分类 + 份量表（最省事，端上可跑）

单张图 → 分类模型出「是什么菜」→ 你给份量（一碗/一份/克数）→ 查食物成分库 → 热量。

- 数据集：**Food-101**（101 类西餐，10 万图，最常用的基线）、**UECFOOD256**（约 3.1 万图 / 256 类，亚洲菜为主，对本项目更贴）、Food2K
- 模型：MobileNetV3 / EfficientNet-Lite / ViT-S，微调后在 Food-101 上 top-1 常见 80–90%，手机端量化后 70–80%
- 优点：模型小（8–20 MB）、离线、延迟 <100 ms
- 缺点：不知道份量；一盘多菜时只能猜主菜

### 2. 分割 + 体积/深度（最准，工程最重）

检测每一道菜 → 分割出轮廓 → 估体积 → 乘密度得重量 → 查库。

- 参考实现：[maazxo1/CalCore-Pipeline](https://github.com/maazxo1/CalCore-Pipeline)，六段流水线：食物检测（YOLOv8l，mAP50 0.551）→ 分割 → 分类（EfficientNetV2-L，90%）→ 单目深度（Depth-Anything-V2）→ 体积 → 营养（USDA FoodData Central + 离线缓存）
- 数据集：**Nutrition5k**（Google Research，5,006 份真实食堂餐，含 RGB-D、每道菜重量、营养标注，[仓库](https://github.com/google-research-datasets/Nutrition5k)）、**FoodSeg103**（103 类分割，配 7118 张）
- 回归路线：直接回归整盘热量，[swanframe/food-calorie-estimation](https://github.com/swanframe/food-calorie-estimation) 用 ResNet-50 / ViT 在 Nutrition5k 上做整盘 kcal 回归
- 优点：多菜盘、能出份量
- 缺点：需要俯拍 + 参照物或深度；模型体积与算力上去了；换菜品分布就掉点

### 3. 多模态大模型 + 食物库对齐（最快出效果，成本在推理）

图 → 视觉大模型给「菜品候选 + 份量估计」→ 用结构化输出对齐食物库 → 得到营养值。

- 优点：零样本能覆盖长尾、能读文字（菜单/包装）
- 缺点：要联网、每次调用有成本与延迟；热量数字不稳定，必须给用户改
- 适合：先做「拍照 → 候选 → 用户确认」这条兜底，模型后面再换

## 二、必备的数据底座

| 用途 | 来源 | 说明 |
| --- | --- | --- |
| 中国菜营养 | 中国食物成分表（第 6 版） | 国内最贴，需授权；可先自建子集 |
| 通用营养 | [USDA FoodData Central](https://fdc.nal.usda.gov/) | 有公开 API，字段全 |
| 包装食品 | [Open Food Facts](https://world.openfoodfacts.org/) | 条码直查，OCR 不可靠时最稳 |
| 已有 | 项目里 `food_bank.csv`（506 条）+ `nutrients_data*.csv` | 先用这份起步，够覆盖常见中餐 |

## 三、对本项目的取舍

**现在（文字/拍照都走「候选 + 确认」）**

1. 拍照或一句话 → 得到 1–3 个候选食物（拍照走端上分类模型，文字走规则 + 大模型抽取）
2. 候选必须落到食物库的一条记录上（`food_bank.csv` / 成分表），没命中就让用户搜
3. 份量默认「一碗/一份」，给滑杆改克数；换算 `kcal = 每 100g 热量 × 克数 / 100`
4. 结果页展示：食物名、份量、碳水/蛋白/脂肪、总 kcal —— 就是现在 `add-meal.html` 的「识别结果」那一屏

**精度预期（说实话）**

- 分类 top-1：端上模型 70–80%，云端 85–92%
- 份量误差 ±20–30%，是总误差的主要来源（比分类错更致命）
- 所以**不要**把「精确到卡」当卖点；卖点是「一键记录、随手能改、图好看（贴纸）」

**贴纸怎么做**

- 识别/保存时把照片裁成圆（`object-fit: cover` + 圆形裁切 + 1px 描边），存本地
- 一条饮食记录同时存：贴纸图（本地路径）、食物库 id、份量、营养值
- 图表下方那条 sticker strip 就是当日记录的可视化，点贴纸回看/改那一餐 —— 现在 `nutrition.html` 预算卡下方已经按这个做了

## 四、如果要真上模型

1. **数据**：UECFOOD256 + 项目已有 506 条中餐做类别映射，先收敛到 120–200 类高频中餐
2. **训练**：timm 的 `mobilenetv3_large_100` 或 `efficientnet_lite0` 微调，224×224，输出类别概率
3. **导出**：PyTorch → ONNX → TFLite（int8 量化），模型约 8–15 MB
4. **端上**：Web 端用 `onnxruntime-web` 或 `transformers.js`；原生壳走 TFLite
5. **多菜盘**：加一个轻量检测（YOLOv8n，约 6 MB）先切出多个食物块，再逐个分类
6. **份量**：先做参照物方案（提示用户放手掌/硬币），比单目深度简单且够用；深度作为后续增强
7. **兜底**：任何一步置信度低，直接降级成「让用户选」——永远允许手改

## 五、参考链接

- Nutrition5k（Google Research）：<https://github.com/google-research-datasets/Nutrition5k>
- CalCore-Pipeline（检测→分割→分类→深度→体积→营养，六段式）：<https://github.com/maazxo1/CalCore-Pipeline>
- food-calorie-estimation（Nutrition5k 整盘回归，ResNet50/ViT）：<https://github.com/swanframe/food-calorie-estimation>
- Nutrition5k 论文（AAAI 2021）：*Nutrition5k: Towards Automatic Nutritional Understanding of Generic Food*，数据集与基线见仓库
- UECFOOD256（256 类亚洲菜，带框标注）：Kaggle 上的 UECFOOD256 镜像
- FoodSeg103（103 类食物分割）：见 FoodSeg103 官方仓库
- USDA FoodData Central：<https://fdc.nal.usda.gov/>
- Open Food Facts：<https://world.openfoodfacts.org/>
