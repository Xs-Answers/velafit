# P0-2 实施记录：饮食日历照片墙、月历分享卡与未来饮食计划

> **对应审计缺口**：`VELAFIT-FULL-IMAGE-BY-IMAGE-AUDIT.md` → P0-2（对标笔记 07/25/26/29/31/34）
> **涉及文件**：`src/lib/store.ts`、`src/pages/MealsCalendar.tsx`

---

## 一、本次完成的具体改动

### 1. 数据层扩展（`src/lib/store.ts`）
- 新增 `calendarCoverByDate?: Record<string, string>`：按日期持久化用户手动星标指定的月历封面图 URL，自动随 `PUT /api/state` 同步至 FastAPI 数据库；
- 新增 `FuturePlanDish` 与 `futureMealPlan?: Record<string, FuturePlanDish[]>`：按星期（`周一`–`周日`）存储未来饮食食谱规划；
- 新增 3 个 Action：`setCalendarCover()`、`addFuturePlanDish()`、`removeFuturePlanDish()`。

### 2. 「按月照片墙」与当日封面星标 `★`（`MealsCalendar.tsx`）
- 月历每个有饮食记录的日期格直接渲染**圆形白边食物封面缩略图 + 右下角日期角标**，取代原本枯燥的小色点；
- 在选中日期的餐食列表中，每行新增紫色星标按钮 **`★`**，点击即可将该餐图片设为当日月历封面并即时刷新格子与月历分享卡。

### 3. 「按周照片墙」（`MealsCalendar.tsx`）
- 顶部分段控制器新增 **`按周照片墙`** 视图：按选中周展示 `周一` 至 `周日` 每日饮食卡片，横向平铺当日所有食物的白边圆形照片贴纸、名称与总热量。

### 4. 「月度饮食贴纸日历分享卡」弹窗与 Canvas PNG 导出（`MealsCalendar.tsx`）
- 点击右上角 **`分享月历`** 打开对标笔记 31-01/02 的专属月历分享预览：
  - 顶部显示 `{昵称}'s Meal`、月份统计（已记录天数 / 日均摄入）与圆形头像；
  - 中间 7 列网格铺满整月每日食物封面贴纸；
  - 底部提供**可编辑的月度饮食复盘心得输入框**；
  - 点击 **`📥 保存月历卡片`** 通过 HTML5 Canvas 2D 合成 720×980 高清 PNG（含淡粉渐变底、头像、整月食物贴纸网格、月度感言与 `From VelaFit App` 脚注）一键下载。

### 5. 独立「未来饮食计划」双列手账瀑布流（`MealsCalendar.tsx`）
- 分段控制器切换到 **`饮食计划`**，以双列手账卡片呈现 `周一` 至 `周日` 食谱规划（带 7 色荧光笔星期标题条、每日总 kcal、每道菜的餐别与删除按钮）；
- 支持通过右上角 **`＋ 添加`** 或每日卡片底部的 **`＋ 安排一餐`** 弹出添加窗口，自由选择星期、餐别、菜名与预估热量并持久化保存。

---

## 二、验证与同步结果
- `pnpm run build`（`tsc --noEmit && vite build`）：**0 错误、0 告警通过**
- `pnpm exec cap copy android`：**已同步至 Android 工程**
