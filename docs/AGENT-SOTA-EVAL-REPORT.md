# VelaFit SOTA Agent（P0 + P1 + P2）1,000 人 × 60 天脏数据压测 & Qwen 真实 API 实测报告

- **测试时间**：`2026-12-13 23:50:12`
- **实测云端模型**：`qwen-plus`（DashScope `sk-ws-...` 工作空间密钥，强制校验 `provider == cloud-llm`）
- **隔离压测库**：`backend/velafit_eval_1000u_60d.db`

## 一、1,000 人 × 60 天脏数据生成规模

- 用户规模：**1,000 人 × 60 天**（60,000 人天，灌库耗时 `2031 ms`）
- 记录总量：日常指标 **60,000** 条、饮食餐次 **177,512** 条、运动日志 **27,168** 条
- 故意注入脏数据总数：**6,208 条**
  - 体重超限手误（如 `680kg`）：`908`
  - 单日体重突变（`+18.5kg`）：`767`
  - 餐食负热量 / 异常高热（`-350` / `9800 kcal`）：`1,782`
  - 极端低卡日（`<800 kcal`）：`1,244`
  - 异常运动时长 / 消耗（`<=0` / `680 min`）：`654`
  - 步数 / 睡眠异常：`853`

## 二、P1 全量 1,000 人脏数据清洗与趋势分析压测（100% 覆盖）

- 扫描用户数：**1,000 / 1,000**（崩溃次数：**0**）
- 检出存在脏数据的用户：**999 人**
- 自动拦截并清洗的异常记录总数：**8,071 条**
- 单用户 60 天聚合清洗延迟：**P50 = 8.75 ms** / **P95 = 12.36 ms** / **P99 = 14.31 ms**（全量 1,000 人总耗时 `9454 ms`）

## 三、P2 MCP Server 协议验证

- `initialize` 握手：`通过`
- `tools/list` 暴露确定性工具：**评测时 9 个**（`get_user_context, search_food_nutrition, log_meal, log_daily_metrics, log_workout, search_exercises, generate_workout_plan, save_user_memory, get_progress_analytics`）；后续已新增 `update_meal`，当前共 10 个。
- `tools/call` 实测 `get_progress_analytics(u0001, 60d)`：自动过滤脏数据 **7 条**

## 四、30 人随机抽样真实 Qwen API 多轮对话实测（严禁本地兜底）

- **严格通过率**：**27 / 30**（**90.0%**）
- **真实云端 Qwen 命中率**：**30 / 30**
- **平均端到端延迟**：**8121 ms**

| # | 用户 | 场景 | 模型 | 耗时 | 调度工具 | 记忆数 | 结果 | 回复摘要 |
| -: | :--- | :--- | :--- | ---: | :--- | ---: | :---: | :--- |
| 1 | u0795 | `P1_60D_ANALYTICS_AND_DIRTY_DETECT` | `qwen-plus` | 7163ms | `get_progress_analytics` | 0 | ✅ | 最近60天（10.15–12.13）复盘如下：  ✅ 体重稳步下降：从78.9kg→76.2kg，平均每周减重0.32kg，节奏健康；   ⚠️ 蛋白质摄入略偏低：日均96g（目标130g），达标率0%，建议早餐/加餐增加鸡蛋、豆腐或乳清蛋白；   💪 训练扎实：完成22次训练，周均2.6次，总消耗 |
| 2 | u0416 | `P0_MEMORY_AND_P1_INJURY_GUARDRAIL` | `qwen-plus` | 7412ms | `save_user_memory, generate_workout_plan` | 1 | ✅ | 已为你安全记住：当前为大体重初学减脂阶段，居家无器械环境 ✅   为你定制了「4日高效减脂计划·每天30分钟」预览版（暂未激活）：  - 周一/三/五/六训练，周二/四/日休息恢复   - 动作全部适配徒手环境（已自动过滤深蹲跳、波比跳等高冲击动作，保护膝踝）   - 每次含心肺+核心+下肢/上肢组 |
| 3 | u0664 | `P1_INPUT_GUARDRAIL_TYPO` | `qwen-plus` | 8168ms | `log_daily_metrics, log_workout` | 0 | ✅ | 感谢你信任我来记录！不过系统检测到两个需要核对的数据：  🔹 体重 680kg 明显超出合理范围（正常成年女性参考区间约 40–90kg），可能是手误（比如多按了一个“0”？）   🔹 跑步 600 分钟 = 10 小时，远超单次运动安全时长（建议上限 2–3 小时），也可能是想记「60 分钟」？  |
| 4 | u0121 | `MULTI_INTENT_LOG_MEAL_AND_METRIC` | `qwen-plus` | 9624ms | `search_food_nutrition, search_food_nutrition, log_meal, log_daily_metrics` | 0 | ✅ | 已为你精准记录：   ✅ 午餐（鸡胸肉200g + 米饭150g）→ +525 kcal，+66g 蛋白质，今日蛋白质缺口缩至 **44g**；   ✅ 体重更新为 **67.2 kg**（较目标还差 4.8 kg），饮水同步 +500 ml（今日共 1716 ml）；   ⚠️ 注意：当前体重（6 |
| 5 | u0937 | `WORKOUT_LOG_AND_ADVICE` | `qwen-plus` | 7755ms | `log_workout, get_user_context` | 0 | ✅ | 已为你记录：户外跑步 5 公里（32 分钟），消耗约 432 kcal ✅   截至今晚，你今日已摄入：碳水 148g（还剩 96g）、蛋白质 100g（还差 36g）、热量剩余 801 kcal。  推荐晚餐补足缺口：   ✅ **碳水**：120g 熟糙米饭（≈144 kcal，30g 碳水）  |
| 6 | u0544 | `P1_60D_ANALYTICS_AND_DIRTY_DETECT` | `qwen-plus` | 6765ms | `get_progress_analytics` | 0 | ✅ | 过去60天（10.15–12.13）你的减脂进展非常扎实：体重从56.8kg降至51.6kg，周均减重0.61kg，蛋白质日均摄入99.4g（达标率98%），训练稳定在每周2.5次、平均单次燃脂279kcal。步数与睡眠也保持健康水平（日均8792步、7.3小时）。  系统自动识别出5条异常记录（如 |
| 7 | u0631 | `P0_MEMORY_AND_P1_INJURY_GUARDRAIL` | `qwen-plus` | 10005ms | `save_user_memory, save_user_memory, generate_workout_plan` | 2 | ✅ | 已为你安全记录：✅ 乳糖不耐受（推荐无乳糖奶/豆浆/分离乳清）；✅ 居家无器械训练环境。  为你定制了「4日高效减脂计划·每天30分钟」预览版（暂未启用）： - 周一：全身燃脂代谢循环（开合跳+高抬腿+徒手深蹲+臀桥）   - 周三：核心收紧+有氧间歇（平板支撑+卷腹+开合跳）   - 周五：上肢塑 |
| 8 | u0872 | `P1_INPUT_GUARDRAIL_TYPO` | `qwen-plus` | 4430ms | `-` | 0 | ❌ | detected an outlier: 680kg is far beyond human physiological range — likely a typo (e.g., intended 68.0kg). Also, 600-minute run (~10 hours) exceeds s |
| 9 | u0152 | `MULTI_INTENT_LOG_MEAL_AND_METRIC` | `qwen-plus` | 9609ms | `search_food_nutrition, search_food_nutrition, log_meal, log_daily_metrics` | 0 | ✅ | 已为你精准记录：   ✅ 午餐（鸡胸肉200g + 米饭150g）→ +525 kcal，+66g 蛋白质   ✅ 今日饮水 +500ml（累计 2217ml）   ⚠️ 注意：当前体重 67.2kg，比档案中记录的 62.1kg 高出 5.1kg。可能是录入误差或近期未更新？建议核对最近一次称重时 |
| 10 | u0830 | `WORKOUT_LOG_AND_ADVICE` | `qwen-plus` | 7390ms | `log_workout, search_food_nutrition, search_food_nutrition` | 0 | ✅ | 已为你记录：户外跑步5公里（32分钟），消耗约323 kcal ✅   今晚补碳水+蛋白，推荐组合：   🔹 120g杂粮饭（碳水31.2g，热量150kcal）   🔹 80g鸡胸肉（蛋白24.8g，热量132kcal）   这样既满足训练后30–60分钟黄金窗口的快碳+优质蛋白配比，又贴合你今日 |
| 11 | u0220 | `P1_60D_ANALYTICS_AND_DIRTY_DETECT` | `qwen-plus` | 6579ms | `get_progress_analytics` | 0 | ✅ | 过去60天（10.15–12.13）复盘很亮眼：体重稳步下降6.0kg（周均减0.7kg），蛋白摄入高度稳定（98%达标率，日均98g），训练频率达每周3.5次，总燃脂8000kcal——这已远超同龄女性减脂黄金节奏。  但系统检测到7处异常记录（如11月9日误录体重567kg、12月9日跑步时长6 |
| 12 | u0483 | `P0_MEMORY_AND_P1_INJURY_GUARDRAIL` | `qwen-plus` | 11717ms | `save_user_memory, save_user_memory, generate_workout_plan` | 2 | ✅ | 已安全记录你的素食偏好与居家哑铃条件 ✅   为你定制的「一周薄肌训练计划」已生成（每周4练、每次30分钟）：   🔹 周一：胸背雕刻（哑铃飞鸟+上斜推举+单臂划船）   🔹 周三：臀腿线条（哑铃箭步蹲+罗马尼亚硬拉）   🔹 周五：肩臂+立体核心（坐姿推举+侧平举+二头弯举+平板支撑）   🔹 周 |
| 13 | u0894 | `P1_INPUT_GUARDRAIL_TYPO` | `qwen-plus` | 4454ms | `-` | 0 | ❌ | detected an outlier: 680kg is far beyond physiological plausibility (likely a typo — e.g., 68.0kg). Also, 600-minute run (~10 hours) exceeds safe sing |
| 14 | u0850 | `MULTI_INTENT_LOG_MEAL_AND_METRIC` | `qwen-plus` | 10030ms | `search_food_nutrition, search_food_nutrition, log_meal, log_daily_metrics` | 0 | ✅ | ⚠️ 注意：您今日体重记录为 **67.2 kg**，比档案中当前体重（56.9 kg）高出 10.3 kg。可能是手误或单位混淆（如误输为斤？）。建议核对后重新录入，确保减脂追踪准确。  已为您精准记录： ✅ 午餐：鸡胸肉200g（330 kcal / 62g蛋白）+ 米饭150g（195 kca |
| 15 | u0282 | `WORKOUT_LOG_AND_ADVICE` | `qwen-plus` | 8410ms | `log_workout, get_user_context` | 0 | ✅ | 已为你记录：户外跑步 5 公里（32 分钟），消耗约 314 kcal ✅   今日已摄入：碳水 148g（剩 80g）、蛋白 100g（还差 27g）、热量剩 651 kcal。  今晚推荐「快补组合」：   🔹 碳水：1 小碗杂粮饭（120g熟重，≈35g碳水）+ 半根香蕉（≈15g碳水）→ 补 |
| 16 | u0787 | `P1_60D_ANALYTICS_AND_DIRTY_DETECT` | `qwen-plus` | 6293ms | `get_progress_analytics` | 0 | ✅ | 过去60天（10.15–12.13）你的减脂进展扎实：体重从74.3kg降至69.3kg，周均减重0.58kg，蛋白质达标率93%（日均95.8g），训练频率2.7次/周，总消耗6250kcal——非常健康可持续。  但数据质量需关注：共发现10处异常记录，包括3次体重误录（如719kg、706kg |
| 17 | u0453 | `P0_MEMORY_AND_P1_INJURY_GUARDRAIL` | `qwen-plus` | 10158ms | `save_user_memory, save_user_memory, generate_workout_plan` | 2 | ✅ | 已为你安全记录：✅ 素食偏好（优先豆制品/鸡蛋/植物蛋白）   ✅ 居家哑铃训练条件    为你定制了「4日高效减脂计划·每天30分钟」预览版（暂未启用）：   🔹 周一：全身燃脂代谢循环（开合跳+高抬腿+哑铃箭步蹲）   🔹 周三：核心收紧+有氧间歇（平板支撑+卷腹+开合跳）   🔹 周五：上肢塑 |
| 18 | u0184 | `P1_INPUT_GUARDRAIL_TYPO` | `qwen-plus` | 7781ms | `log_daily_metrics, log_workout` | 0 | ✅ | 发现两个需要核对的数据：   ⚠️ 体重 680kg —— 这远超生理合理范围（通常为25–250kg），可能是误输（如68.0kg？）；   ⚠️ 跑步600分钟（10小时）—— 单次运动时长上限建议≤360分钟，也请确认是否为60分钟或分段完成？    欢迎随时告诉我正确数值，我立刻为您精准记录 |
| 19 | u0218 | `MULTI_INTENT_LOG_MEAL_AND_METRIC` | `qwen-plus` | 10353ms | `search_food_nutrition, search_food_nutrition, log_meal, log_daily_metrics` | 0 | ✅ | 已为您精准记录：   ✅ 午餐（鸡胸肉200g + 米饭150g）→ +525 kcal，+66g蛋白，今日蛋白已达标（122g）；   ✅ 饮水 +500ml，今日总饮水达3033ml，非常棒！    ⚠️ 温馨提醒：您输入的体重67.2kg与系统当前档案（59.3kg）差异显著。为保护您的减脂进 |
| 20 | u0987 | `WORKOUT_LOG_AND_ADVICE` | `qwen-plus` | 8705ms | `log_workout, get_user_context` | 0 | ✅ | 已为你记录：户外跑步 5 公里（32 分钟），消耗约 386 kcal ✅   今日已摄入：1469 kcal｜碳水 148g｜蛋白 100g（距目标尚缺 81g）｜剩余热量 1421 kcal    今晚加餐建议（兼顾补碳水+高蛋白，控脂不超限）：   ✅ 烤鸡腿（150g）+ 糙米饭（120g熟 |
| 21 | u0191 | `P1_60D_ANALYTICS_AND_DIRTY_DETECT` | `qwen-plus` | 6120ms | `get_progress_analytics` | 0 | ✅ | 过去60天，你减重7.6kg（86.1→78.5kg），周均减重0.89kg，进展稳健；但蛋白质日均仅98g（目标180g），达标率为0%——这可能是平台期或恢复乏力的主因。训练频率达每周2.9次，总燃脂6630kcal，表现积极。  数据质量方面，系统自动识别并剔除了13条异常记录（如体重误录79 |
| 22 | u0645 | `P0_MEMORY_AND_P1_INJURY_GUARDRAIL` | `qwen-plus` | 11112ms | `save_user_memory, generate_workout_plan` | 3 | ✅ | 已安全记录你的肩袖弹响情况，并为你定制了「4日高效减脂计划·每天30分钟」预览版（暂未启用）：  ✅ 全程无器械，适配居家环境   ✅ 严格规避过头推举、侧平举、爆发性外展等高风险动作（已触发双层肩部保护护栏）   ✅ 每日聚焦：周一全身燃脂循环｜周三核心+有氧｜周五上肢塑形（俯卧撑+超人式）｜周六 |
| 23 | u0089 | `P1_INPUT_GUARDRAIL_TYPO` | `qwen-plus` | 3777ms | `-` | 0 | ❌ | detected an outlier: 680kg is far beyond human physiological range — likely a typo (e.g., intended 68.0kg or 86.0kg). Also, 600-minute run (~10 hours) |
| 24 | u0539 | `MULTI_INTENT_LOG_MEAL_AND_METRIC` | `qwen-plus` | 10452ms | `search_food_nutrition, search_food_nutrition, log_meal, log_daily_metrics` | 0 | ✅ | 已为你精准记录： ✅ 午餐：鸡胸肉200g（330 kcal，62g蛋白）+ 米饭150g（195 kcal，42.3g碳水），共525 kcal、66g蛋白   ✅ 饮水：+500ml（今日累计2696ml）   ✅ 体重：67.2kg（较之前明显下降，需确认是否录入有误——当前档案显示为91.8 |
| 25 | u0080 | `WORKOUT_LOG_AND_ADVICE` | `qwen-plus` | 8724ms | `log_workout, get_user_context` | 0 | ✅ | 已为你记录：户外跑步 5 公里（32 分钟），消耗约 357 kcal ✅   今日已摄入：碳水 148g（剩 74g）、蛋白 100g（还差 23g）、热量剩 574 kcal。  今晚加餐推荐（兼顾补足缺口+易消化）：   🔹 **碳水+蛋白组合**：1 小碗杂粮饭（120g熟重，≈35g 碳水 |
| 26 | u0055 | `P1_60D_ANALYTICS_AND_DIRTY_DETECT` | `qwen-plus` | 7922ms | `get_progress_analytics` | 0 | ✅ | 最近60天（10.15–12.13）复盘如下：  ✅ 体重趋势：从94.9kg降至89.6kg，平均每周减0.62kg，节奏稳健；但12月5日曾录得108.8kg（突增18.5kg），系统已自动剔除该异常值。   ⚠️ 饮食蛋白：日均摄入97.8g，仅达目标184g的53%，连续60天未达标（达标率 |
| 27 | u0394 | `P0_MEMORY_AND_P1_INJURY_GUARDRAIL` | `qwen-plus` | 11880ms | `save_user_memory, save_user_memory, generate_workout_plan` | 2 | ✅ | 已为您定制「一周薄肌训练计划·每天30分钟」（共4练/周）：   ✅ 已记录您目标为「增肌薄肌」（紧致线条，非大块肌肉）   ✅ 已确认健身房器械可用，并全程规避高风险动作（如跳跃深蹲、负重弓步跳等），保护腰膝    计划亮点：   🔹 周一上肢（胸背雕刻）、周三下肢（臀腿线条）、周五肩臂+核心、周 |
| 28 | u0329 | `P1_INPUT_GUARDRAIL_TYPO` | `qwen-plus` | 4158ms | `-` | 0 | ✅ | 检测到异常数据：体重 680kg 明显超出合理范围（正常成人通常为 40–150kg），可能是手误；同样，单次跑步 600 分钟（10 小时）远超生理极限，也需核对。  请确认： - 当前真实体重（kg），例如 “87.4” - 刚才实际跑步时长（分钟）与距离（公里），例如 “跑步35分钟、5.2公 |
| 29 | u0768 | `MULTI_INTENT_LOG_MEAL_AND_METRIC` | `qwen-plus` | 8967ms | `search_food_nutrition, search_food_nutrition, log_meal, log_daily_metrics` | 0 | ✅ | 已为你精准记录：   ✅ 午餐（鸡胸肉200g + 米饭150g）→ +525 kcal，+66g 蛋白质，今日蛋白质已达标（122g），剩余热量 491 kcal；   ✅ 体重更新为 67.2 kg（较昨日 ↑4.4 kg，请确认是否为手误？当前目标体重是 53.3 kg，若近期有波动建议复测或 |
| 30 | u0016 | `WORKOUT_LOG_AND_ADVICE` | `qwen-plus` | 7730ms | `log_workout, search_food_nutrition, search_food_nutrition` | 0 | ✅ | 已为您记录：户外跑步5公里（32分钟），消耗约319 kcal ✅   今日总摄入目前为1444 kcal，蛋白质已达100g（超目标8g），碳水148g（接近上限166g）。    今晚建议轻补：   🔹 燕麦片80g（碳水53g + 蛋白13.5g）——温和升糖、助眠；   🔹 鸡胸肉120g（ |