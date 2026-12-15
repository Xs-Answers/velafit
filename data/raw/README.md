# data/raw · 数据源原始文件

这两个 CSV 是 `design/velafit-app-live-app/public/data/foods.json`（1,780 条食物营养库）的唯一来源。
2026-12 仓库精简时它们随 `android-app/` 一起被移到了归档分支 `archive/legacy-and-fitness`，
导致 main 上 `node scripts/build-foods.mjs` 找不到数据源。此处恢复为仓库根的独立数据目录。

| 文件 | 行数 | 内容 | 说明 |
| --- | --- | --- | --- |
| `food_bank.csv` | 506（含表头） | 带别名与每 100g 热量/碳水/脂肪/蛋白质 | 有表头；**碳水在第 7 列、脂肪第 8 列、蛋白质第 9 列**（脂肪在蛋白质之前）；中文名一格可能是 `"西兰花, 青花菜, 绿花椰菜"`，要按逗号切，第一段主名，其余进别名 |
| `nutrients_data_cn.csv` | 1356 | 中国食物成分表子集 | **无表头**；能量单位是 **kJ**，换算要 ÷4.184；列序为 `名称, 能量, 碳水, 脂肪, 蛋白质` |

生成结果：`food_bank` 492 条 + `nutrients_cn` 1,288 条 = **1,780 条**（358 KB）。

```bash
cd design/velafit-app-live-app
node scripts/build-foods.mjs          # 默认读 ../../data/raw
node scripts/build-foods.mjs <目录>    # 也可以显式指定
```

## 动作库数据源（不进仓库）

`exercises.json`（1,324 个动作）的来源是 `hasaneyldrm/exercises-dataset`（MIT 数据，素材 © Gym visual，
按作者许可只允许 180×180 分发）。原始 JSON 约 17 MB，不放进仓库，按需下载：

```bash
cd design/velafit-app-live-app
curl -L -o ../../data/raw/exercises-dataset.json \
  "https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/data/exercises.json"
node scripts/build-exercises.mjs
```

## 历史位置

原路径 `android-app/apps/api/data/raw/`，只在归档分支可见：

```bash
git show ef31cbc:_archive/android-app/apps/api/data/raw/food_bank.csv
```
