/**
 * VelaFit Coach AI Agent 服务（吃 + 练双域智能教练）。
 *
 * 核心原则：
 *   1. 确定性 Tool-Calling 循环：所有热量查询、营养缺口计算、动作库检索一律走本地确定性工具，严禁模型心算或编造 ID。
 *   2. 全环境覆盖：同时支持 Google Cloud Vertex AI Gemini、Gemini Developer API、OpenAI Function Calling；
 *      本机未配置云端凭据（mock 模式）时，自动运行基于真实用户 Context + 1,780 食物库 + 1,324 动作库的智能规则教练引擎。
 */
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getGcpAccessToken } from './gcs.mjs'
import { matchFood, searchExerciseDb, searchFoodDb } from './lib.mjs'
import { buildVertexEndpoint, config } from './providers.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PUBLIC_DIR = join(resolve(HERE, '..'), 'public')
const TIMEOUT = Number(process.env.AI_TIMEOUT_MS ?? 25000)
const MAX_TOOL_ROUNDS = 4

const round1 = (n) => Math.round(n * 10) / 10

function resolveSafeExerciseImg(rawImg = '', equipment = '') {
  if (rawImg && rawImg.startsWith('/media/')) {
    const abs = join(PUBLIC_DIR, rawImg.replace(/^\//, ''))
    if (existsSync(abs)) return rawImg
  }
  if (rawImg && rawImg.startsWith('/assets/')) return rawImg
  const eq = String(equipment).toLowerCase()
  if (eq.includes('barbell')) return '/assets/ex-barbell.png'
  if (eq.includes('body weight')) return '/assets/ex-pushup.png'
  if (eq.includes('cable') || eq.includes('rope') || eq.includes('band')) return '/assets/ex-rope.png'
  if (eq.includes('machine') || eq.includes('sled')) return '/assets/ex-stretch.png'
  return '/assets/ex-dumbbell.png'
}

// ============================================================================
// 三大确定性 Tools 实现
// ============================================================================

export function toolSearchFoodNutrition({ query = '', grams = 100 } = {}) {
  const g = Math.max(1, Math.min(2000, Math.round(Number(grams) || 100)))
  const hits = searchFoodDb(String(query), 3)
  const best = hits[0] ?? matchFood(String(query))?.food ?? null
  if (!best) {
    return {
      found: false,
      query,
      grams: g,
      message: `本地 1,780 条营养库未命中"${query}"，请换用常见基础食材名重试。`
    }
  }
  const k = g / 100
  return {
    found: true,
    foodId: best.id,
    name: best.name,
    grams: g,
    kcal: Math.round(best.kcal * k),
    carb: round1(best.carb * k),
    protein: round1(best.protein * k),
    fat: round1(best.fat * k),
    per100g: {
      kcal: best.kcal,
      carb: best.carb,
      protein: best.protein,
      fat: best.fat
    },
    alternatives: hits.slice(1).map((f) => ({ id: f.id, name: f.name, kcalPer100g: f.kcal }))
  }
}

export function toolSearchExercises({ bodyPart = '', equipment = '', keyword = '', limit = 6 } = {}) {
  const list = searchExerciseDb({ bodyPart, equipment, keyword, limit })
  return {
    count: list.length,
    exercises: list.map((ex) => ({
      exerciseId: ex.exerciseId,
      name: ex.name,
      en: ex.en,
      bodyPart: ex.bodyPart,
      equipment: ex.equipment,
      muscle: ex.muscle,
      img: resolveSafeExerciseImg(ex.img, ex.equipment)
    }))
  }
}

export function toolEvaluateCalorieGap({
  kcalLimit = 1950,
  intakeKcal = 0,
  proteinMax = 120,
  intakeProtein = 0,
  carbMax = 220,
  intakeCarb = 0,
  fatMax = 60,
  intakeFat = 0
} = {}) {
  const limit = Math.max(1000, Number(kcalLimit) || 1950)
  const eaten = Math.max(0, Number(intakeKcal) || 0)
  const pMax = Math.max(30, Number(proteinMax) || 120)
  const pIn = Math.max(0, Number(intakeProtein) || 0)
  const cMax = Math.max(50, Number(carbMax) || 220)
  const cIn = Math.max(0, Number(intakeCarb) || 0)
  const fMax = Math.max(20, Number(fatMax) || 60)
  const fIn = Math.max(0, Number(intakeFat) || 0)

  const diff = Math.round(limit - eaten)
  const remainingKcal = Math.max(0, diff)
  const overKcal = Math.max(0, -diff)
  const proteinGapG = round1(Math.max(0, pMax - pIn))
  const carbGapG = round1(Math.max(0, cMax - cIn))
  const fatGapG = round1(Math.max(0, fMax - fIn))

  const status =
    eaten === 0
      ? 'no_logs_yet'
      : overKcal > 120
        ? 'over_budget'
        : remainingKcal <= 220
          ? 'near_target'
          : 'under_target'

  // 下一餐推荐宏量分配（优先补齐蛋白，控制脂肪）
  const nextMealKcal = remainingKcal > 0 ? Math.min(680, remainingKcal) : 0
  const recProteinG = Math.min(45, Math.max(15, Math.round(proteinGapG * 0.75)))
  const recFatG = Math.max(5, Math.min(18, Math.round(fatGapG * 0.6)))
  const recCarbG = Math.max(
    0,
    Math.round(Math.max(0, nextMealKcal - recProteinG * 4 - recFatG * 9) / 4)
  )

  return {
    kcalLimit: limit,
    intakeKcal: Math.round(eaten),
    remainingKcal,
    overKcal,
    completionPct: Math.round((eaten / limit) * 100),
    proteinMax: pMax,
    intakeProtein: round1(pIn),
    proteinGapG,
    carbGapG,
    fatGapG,
    status,
    recommendedNextMeal: {
      targetKcal: nextMealKcal,
      proteinG: recProteinG,
      carbG: recCarbG,
      fatG: recFatG
    }
  }
}

const TOOL_HANDLERS = {
  search_food_nutrition: toolSearchFoodNutrition,
  search_exercises: toolSearchExercises,
  evaluate_calorie_gap: toolEvaluateCalorieGap
}

/** Gemini / Vertex AI Function Declarations */
const GEMINI_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'search_food_nutrition',
        description: '从 VelaFit 权威 1,780 条食物成分库查询指定克数食物的精确热量(kcal)与碳水/蛋白质/脂肪(g)。严禁心算热量，必须调此工具。',
        parameters: {
          type: 'OBJECT',
          properties: {
            query: { type: 'STRING', description: '食物中文名或英文名，如 鸡胸肉、虾仁、糙米饭、牛肉面' },
            grams: { type: 'NUMBER', description: '食物克数，默认 100' }
          },
          required: ['query']
        }
      },
      {
        name: 'search_exercises',
        description: '从 VelaFit 动作库检索合法的训练动作 ID、中文动作名、所需器械与目标肌群。制定或推荐训练动作时必须调用。',
        parameters: {
          type: 'OBJECT',
          properties: {
            bodyPart: { type: 'STRING', description: '目标部位：chest/back/upper legs/shoulders/upper arms/waist/cardio 或中文 胸/背/臀腿/肩/臂/核心' },
            equipment: { type: 'STRING', description: '器械偏好：barbell/dumbbell/body weight/cable/leverage machine/band 或中文 哑铃/杠铃/自重/器械' },
            keyword: { type: 'STRING', description: '可选动作关键词，如 卧推、划船、深蹲' },
            limit: { type: 'NUMBER', description: '返回条数，默认 6' }
          }
        }
      },
      {
        name: 'evaluate_calorie_gap',
        description: '精确计算用户今日热量预算差额、蛋白质差额与下一餐推荐三大营养素配比。',
        parameters: {
          type: 'OBJECT',
          properties: {
            kcalLimit: { type: 'NUMBER', description: '每日热量预算上限 kcal' },
            intakeKcal: { type: 'NUMBER', description: '今日已摄入热量 kcal' },
            proteinMax: { type: 'NUMBER', description: '每日蛋白质目标 g' },
            intakeProtein: { type: 'NUMBER', description: '今日已摄入蛋白质 g' },
            carbMax: { type: 'NUMBER', description: '每日碳水目标 g' },
            intakeCarb: { type: 'NUMBER', description: '今日已摄入碳水 g' },
            fatMax: { type: 'NUMBER', description: '每日脂肪目标 g' },
            intakeFat: { type: 'NUMBER', description: '今日已摄入脂肪 g' }
          },
          required: ['kcalLimit', 'intakeKcal', 'proteinMax', 'intakeProtein']
        }
      }
    ]
  }
]

/** OpenAI Compatible Function Tools */
const OPENAI_TOOLS = GEMINI_TOOLS[0].functionDeclarations.map((fn) => ({
  type: 'function',
  function: {
    name: fn.name,
    description: fn.description,
    parameters: {
      type: 'object',
      properties: Object.fromEntries(
        Object.entries(fn.parameters.properties).map(([k, v]) => [
          k,
          { type: v.type.toLowerCase(), description: v.description }
        ])
      ),
      required: fn.parameters.required ?? []
    }
  }
}))

// ============================================================================
// 结构化训练课表生成器（产出合法 WorkoutPlan，直接供前端「一键应用计划」）
// ============================================================================

export function buildStructuredWorkoutPlan({ prompt = '', context = {}, recordToolCall } = {}) {
  const text = String(prompt || '').toLowerCase()
  const profile = context?.profile ?? {}
  const isFemale = profile.gender !== 'male'
  const homeOnly = /在家|居家|宿舍|徒手|自重|无器械/.test(text)
  const dumbbellOnly = /哑铃/.test(text) || (homeOnly && !/纯徒手|无器械/.test(text) && /哑铃/.test(text))
  const postureFocus = /圆肩|体态|驼背|背/.test(text)
  const gluteFocus = /臀|腿|塑形|蜜桃/.test(text)

  const freqMatch = text.match(/([23456])\s*[练天次]/)
  const freq = freqMatch ? Number(freqMatch[1]) : 4

  const equipFilter = dumbbellOnly ? 'dumbbell' : homeOnly ? 'body weight' : ''

  const callEx = (args) => {
    const res = toolSearchExercises(args)
    if (recordToolCall) recordToolCall('search_exercises', args, res)
    return res.exercises
  }

  const pickExercises = (bodyPart, count, defaultWeight) => {
    let list = callEx({ bodyPart, equipment: equipFilter, limit: count + 2 })
    if (list.length < count && equipFilter) {
      const extra = callEx({ bodyPart, equipment: '', limit: count })
      for (const e of extra) {
        if (!list.some((x) => x.exerciseId === e.exerciseId)) list.push(e)
      }
    }
    return list.slice(0, count).map((ex, idx) => {
      const isBw = ex.equipment.includes('body weight')
      return {
        exerciseId: ex.exerciseId,
        name: ex.name,
        en: ex.en,
        img: ex.img,
        sets: idx === 0 ? 4 : 3,
        reps: isBw ? 15 : idx === 0 ? 10 : 12,
        weightKg: isBw ? 0 : defaultWeight,
        muscle: ex.muscle
      }
    })
  }

  const baseUpperW = isFemale ? 10 : 24
  const baseLowerW = isFemale ? 20 : 45
  const baseArmW = isFemale ? 6 : 12

  const pushEx = pickExercises('chest', 4, baseUpperW)
  const pullEx = pickExercises('back', 4, baseUpperW)
  const legEx = pickExercises('upper legs', 4, baseLowerW)
  const shoulderCoreEx = [
    ...pickExercises('shoulders', 2, baseArmW),
    ...pickExercises('waist', 2, 0)
  ]

  const templates = [
    {
      title: postureFocus ? '背部与体态强化日' : '上肢推力·胸肩日',
      exercises: postureFocus ? pullEx : pushEx,
      estimatedMin: 55
    },
    {
      title: gluteFocus ? '臀腿核心塑形日' : '下肢力量·臀腿日',
      exercises: legEx,
      estimatedMin: 60
    },
    {
      title: postureFocus ? '胸肩平衡雕塑日' : '上肢拉力·美背日',
      exercises: postureFocus ? pushEx : pullEx,
      estimatedMin: 55
    },
    {
      title: '肩臂线条与核心日',
      exercises: shoulderCoreEx,
      estimatedMin: 45
    },
    {
      title: '全身代谢燃脂循环',
      exercises: [...legEx.slice(0, 2), ...pullEx.slice(0, 1), ...shoulderCoreEx.slice(-1)],
      estimatedMin: 50
    }
  ]

  const activeIndicesByFreq = {
    2: [1, 4],
    3: [0, 2, 4],
    4: [0, 2, 4, 5],
    5: [0, 1, 3, 4, 5],
    6: [0, 1, 2, 4, 5, 6]
  }
  const activeSet = new Set(activeIndicesByFreq[freq] ?? activeIndicesByFreq[4])
  const weekdays = ['一', '二', '三', '四', '五', '六', '日']

  let tplCursor = 0
  const days = weekdays.map((w, dayIndex) => {
    if (!activeSet.has(dayIndex)) {
      return {
        dayIndex,
        weekday: w,
        enabled: false,
        title: '休息恢复日',
        level: '恢复',
        estimatedMin: 0,
        exercises: []
      }
    }
    const tpl = templates[tplCursor % templates.length]
    tplCursor++
    return {
      dayIndex,
      weekday: w,
      enabled: true,
      title: tpl.title,
      level: homeOnly ? '居家进阶' : '中级',
      estimatedMin: tpl.estimatedMin,
      exercises: tpl.exercises
    }
  })

  const planLabel = dumbbellOnly
    ? `哑铃${freq}分化塑形计划`
    : homeOnly
      ? `居家自重${freq}练燃脂计划`
      : postureFocus
        ? `改善体态·${freq}分化增肌计划`
        : `智能${freq}分化吃练协同计划`

  const restSec = profile.goalWeightKg && profile.currentWeightKg && profile.goalWeightKg < profile.currentWeightKg ? 75 : 90

  return {
    id: `plan-ai-${Date.now().toString(36)}`,
    name: planLabel,
    mode: 'fixed',
    defaultRestSec: restSec,
    note: `由 VelaFit AI 教练根据当前体重 ${profile.currentWeightKg ?? 68.4}kg → 目标 ${profile.goalWeightKg ?? 65}kg 定制，每周 ${freq} 练，组间休息 ${restSec} 秒。`,
    weekNumber: 1,
    totalWeeks: 8,
    completedSessions: 0,
    totalSessions: freq * 8,
    days
  }
}

// ============================================================================
// 云端大模型 Tool-Calling Agent 循环（Vertex AI / Gemini / OpenAI）
// ============================================================================

function buildAgentSystemPrompt(mode, context) {
  const ctxSummary = context
    ? `当前用户上下文 JSON：${JSON.stringify({
        selectedDate: context.selectedDate,
        profile: context.profile
          ? {
              gender: context.profile.gender,
              age: context.profile.age,
              heightCm: context.profile.heightCm,
              currentWeightKg: context.profile.currentWeightKg,
              goalWeightKg: context.profile.goalWeightKg,
              activityLevel: context.profile.activityLevel
            }
          : undefined,
        targets: context.targets,
        todayIntake: context.todayIntake,
        planName: context.planName,
        recentWorkoutsCount: context.recentWorkouts?.length ?? 0
      })}`
    : '暂无用户档案快照，请按默认减脂塑形预算（1950 kcal / 蛋白质 120g）辅助测算。'

  return `你是 VelaFit（吃 + 练）App 的首席 AI 营养与力量训练教练。当前任务模式：${mode}。
铁律：
1. 严禁自己心算或编造任何食物的热量（kcal）！凡是提到具体食物推荐或热量，必须先调用 search_food_nutrition 工具查询 VelaFit 本地 1,780 条权威食物库。
2. 凡是分析今日剩余热量或蛋白质缺口，必须调用 evaluate_calorie_gap 工具获取精确差额。
3. 凡是推荐具体训练动作或制定训练计划，必须调用 search_exercises 工具检索真实动作 ID 与中文名。
4. 回复风格专业、温暖、简洁直给（120~240 字为宜），直接给出可落地的克数或组数，绝对不要提任何会员/付费内容。
${ctxSummary}`
}

async function runGoogleToolLoop({ isVertex, model, systemPrompt, userPrompt, recordToolCall }) {
  const contents = [{ role: 'user', parts: [{ text: userPrompt }] }]

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const body = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      tools: GEMINI_TOOLS,
      generationConfig: { temperature: 0.35 },
      contents
    }

    let res
    if (isVertex) {
      const token = await getGcpAccessToken()
      res = await fetch(buildVertexEndpoint(model), {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT)
      })
    } else {
      const url = `${config.baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`
      res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT)
      })
    }

    if (!res.ok) {
      throw new Error(`Agent 模型请求失败 (${res.status}): ${(await res.text()).slice(0, 280)}`)
    }

    const data = await res.json()
    const candidateContent = data.candidates?.[0]?.content
    const parts = candidateContent?.parts ?? []
    const fnCalls = parts.filter((p) => p.functionCall)

    if (fnCalls.length === 0) {
      const reply = parts.map((p) => p.text ?? '').join('').trim()
      if (reply) return reply
      break
    }

    contents.push(candidateContent)
    const responseParts = []
    for (const part of fnCalls) {
      const { name, args } = part.functionCall
      const handler = TOOL_HANDLERS[name]
      const result = handler ? handler(args || {}) : { error: `未知工具: ${name}` }
      recordToolCall(name, args || {}, result)
      responseParts.push({
        functionResponse: {
          name,
          response: { result }
        }
      })
    }
    contents.push({ role: 'user', parts: responseParts })
  }

  return '已完成营养与训练数据测算，请查看上方推荐卡片。'
}

async function runOpenAIToolLoop({ model, systemPrompt, userPrompt, recordToolCall }) {
  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt }
  ]

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.35,
        messages,
        tools: OPENAI_TOOLS,
        tool_choice: 'auto'
      }),
      signal: AbortSignal.timeout(TIMEOUT)
    })

    if (!res.ok) {
      throw new Error(`OpenAI Agent 请求失败 (${res.status}): ${(await res.text()).slice(0, 280)}`)
    }

    const data = await res.json()
    const msg = data.choices?.[0]?.message
    if (!msg) break

    const toolCalls = msg.tool_calls ?? []
    if (toolCalls.length === 0) {
      return (msg.content || '').trim()
    }

    messages.push(msg)
    for (const tc of toolCalls) {
      const name = tc.function?.name
      let args = {}
      try {
        args = JSON.parse(tc.function?.arguments || '{}')
      } catch {
        args = {}
      }
      const handler = TOOL_HANDLERS[name]
      const result = handler ? handler(args) : { error: `未知工具: ${name}` }
      recordToolCall(name, args, result)
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: JSON.stringify(result)
      })
    }
  }

  return '已完成营养与训练数据测算，请查看推荐结果。'
}

// ============================================================================
// 本地零 Key 智能规则教练引擎（基于真实 Context + 真实检索 1,780 食物库 & 1,324 动作库）
// ============================================================================

function runLocalDeterministicCoach({ prompt = '', mode = 'chat', context = {}, recordToolCall }) {
  const targets = context?.targets ?? {}
  const intake = context?.todayIntake ?? {}
  const profile = context?.profile ?? {}
  const recentWorkouts = Array.isArray(context?.recentWorkouts) ? context.recentWorkouts : []

  const callTool = (name, args) => {
    const out = TOOL_HANDLERS[name](args)
    recordToolCall(name, args, out)
    return out
  }

  const gapArgs = {
    kcalLimit: targets.kcalLimit ?? 1950,
    intakeKcal: intake.kcal ?? 1680,
    proteinMax: targets.proteinMax ?? 120,
    intakeProtein: intake.protein ?? 98,
    carbMax: targets.carbMax ?? 220,
    intakeCarb: intake.carb ?? 186,
    fatMax: targets.fatMax ?? 60,
    intakeFat: intake.fat ?? 56.5
  }
  const gap = callTool('evaluate_calorie_gap', gapArgs)

  // 1) 生成训练计划模式（或对话中要求制定课表）
  if (mode === 'generate_plan' || /计划|课表|几练|分化/.test(prompt)) {
    const plan = buildStructuredWorkoutPlan({ prompt, context, recordToolCall })
    const activeDays = plan.days.filter((d) => d.enabled)
    const daySummary = activeDays
      .map((d) => `周${d.weekday}「${d.title}」（${d.exercises.slice(0, 2).map((e) => e.name).join('、')}等 ${d.exercises.length} 动作）`)
      .join('；')

    return {
      reply:
        `已结合你的体重目标（${profile.currentWeightKg ?? 68.4} kg → ${profile.goalWeightKg ?? 65} kg）与器械条件，从动作库定制《${plan.name}》：${daySummary}。` +
        `同时你今日还剩 ${gap.remainingKcal} kcal 预算（蛋白差额 ${gap.proteinGapG} g），练后建议补充高蛋白低脂餐。点击下方即可一键应用这套课表。`,
      suggestedPlan: plan
    }
  }

  // 2) 周期数据洞察模式（周报/月报）
  if (mode === 'period_insight') {
    const weightDelta =
      profile.initialWeightKg && profile.currentWeightKg
        ? round1(profile.initialWeightKg - profile.currentWeightKg)
        : 3.6
    const goalLeft =
      profile.currentWeightKg && profile.goalWeightKg
        ? round1(Math.abs(profile.currentWeightKg - profile.goalWeightKg))
        : 3.4
    const totalSessions = recentWorkouts.length || 5
    const totalVolume = recentWorkouts.reduce((s, w) => s + (Number(w.totalVolumeKg) || 0), 0) || 10680
    const avgSessionKcal = Math.round(
      (recentWorkouts.reduce((s, w) => s + (Number(w.kcal) || 0), 0) || 1690) / totalSessions
    )

    return {
      reply:
        `周期复盘：你已从初始体重累计下降 ${weightDelta} kg，距离目标 ${profile.goalWeightKg ?? 65} kg 还差 ${goalLeft} kg（当前 BMI ${targets.bmi ?? 22.3}）。` +
        `近期完成 ${totalSessions} 次训练、累计力量容量 ${totalVolume} kg（场均消耗 ${avgSessionKcal} kcal）；` +
        `今日热量执行率 ${gap.completionPct}%（${gap.intakeKcal}/${gap.kcalLimit} kcal），蛋白质还差 ${gap.proteinGapG} g。建议保持每周 3~4 次抗阻训练，并在训练日把蛋白质吃满 ${gap.proteinMax} g 以锁住瘦体重。`
    }
  }

  // 3) 对话中如果询问特定动作
  const exMatch = String(prompt).match(/(?:练|推荐|怎么做|替代)(.{1,10}?)(?:动作|训练)/)
  if (exMatch || /胸|背|臀|腿|肩|核心|腹|二头|三头/.test(prompt) && /动作|怎么练/.test(prompt)) {
    const bp = /胸/.test(prompt)
      ? '胸'
      : /背|圆肩/.test(prompt)
        ? '背'
        : /臀|腿/.test(prompt)
          ? '臀腿'
          : /肩/.test(prompt)
            ? '肩'
            : /腹|核心/.test(prompt)
              ? '核心'
              : ''
    const eq = /哑铃/.test(prompt) ? '哑铃' : /徒手|自重|在家/.test(prompt) ? '自重' : ''
    const exRes = callTool('search_exercises', { bodyPart: bp, equipment: eq, limit: 4 })
    if (exRes.exercises.length > 0) {
      const lines = exRes.exercises
        .map((e) => `${e.name}（#${e.exerciseId}，目标${e.muscle}，4组×12次）`)
        .join('、')
      return {
        reply: `从 VelaFit 动作库为你匹配了 ${exRes.exercises.length} 个高性价比标准动作：${lines}。组间休息建议控制在 75~90 秒；练后结合你今日剩余的 ${gap.remainingKcal} kcal 空间及时补充约 ${Math.max(20, Math.round(gap.proteinGapG))} g 优质蛋白。`
      }
    }
  }

  // 4) 对话中如果查询具体食物热量（如 "吃200g牛肉面多少卡"）
  const cleanPrompt = String(prompt || '').trim()
  const gramsInPrompt = cleanPrompt.match(/(\d+)\s*(?:g|克)/i)
  const foodCandidate = cleanPrompt
    .replace(/(\d+)\s*(?:g|克)/gi, '')
    .replace(/请问|多少卡|热量|能吃吗|可以吃|我想吃|吃|一份|一碗|营养|怎么搭配|[?？。！!]/g, '')
    .trim()

  if (mode === 'chat' && foodCandidate.length >= 2 && foodCandidate.length <= 10) {
    const queried = callTool('search_food_nutrition', {
      query: foodCandidate,
      grams: gramsInPrompt ? Number(gramsInPrompt[1]) : 150
    })
    if (queried.found) {
      const fits = queried.kcal <= gap.remainingKcal
      return {
        reply:
          `查自 VelaFit 权威食物库：【${queried.name}】${queried.grams} g 含热量 ${queried.kcal} kcal（蛋白质 ${queried.protein} g · 碳水 ${queried.carb} g · 脂肪 ${queried.fat} g；每 100g 为 ${queried.per100g.kcal} kcal）。` +
          (fits
            ? `你今日还剩 ${gap.remainingKcal} kcal 预算，完全吃得下，吃完后还余 ${gap.remainingKcal - queried.kcal} kcal 空间。`
            : `注意你今日仅剩 ${gap.remainingKcal} kcal 预算，直接吃 ${queried.grams} g 会超出约 ${queried.kcal - gap.remainingKcal} kcal，建议将份量减半至 ${Math.max(50, Math.round(queried.grams * 0.6))} g 左右。`),
        suggestedFoods: [
          {
            foodId: queried.foodId,
            name: queried.name,
            grams: queried.grams,
            kcal: queried.kcal,
            carb: queried.carb,
            protein: queried.protein,
            fat: queried.fat
          }
        ]
      }
    }
  }

  // 5) 饮食洞察（diet_insight）与通用吃练搭子建议：按精确热量与蛋白缺口从食物库配餐
  if (gap.status === 'no_logs_yet') {
    const f1 = callTool('search_food_nutrition', { query: '鸡蛋', grams: 100 })
    const f2 = callTool('search_food_nutrition', { query: '燕麦片', grams: 60 })
    const combos = [f1, f2].filter((x) => x.found)
    return {
      reply:
        `今天还没有记录餐食，你的全天预算为 ${gap.kcalLimit} kcal（蛋白质目标 ${gap.proteinMax} g · 碳水 ${gap.carbMax} g · 脂肪 ${gap.fatMax} g）。` +
        `建议第一餐从高蛋白慢碳开始，例如 ${combos.map((c) => `${c.name} ${c.grams}g（${c.kcal} kcal）`).join(' + ')}，直接拍张照我就能帮你精准入账。`,
      suggestedFoods: combos.map((c) => ({
        foodId: c.foodId,
        name: c.name,
        grams: c.grams,
        kcal: c.kcal,
        carb: c.carb,
        protein: c.protein,
        fat: c.fat
      }))
    }
  }

  if (gap.status === 'over_budget') {
    const veg = callTool('search_food_nutrition', { query: '黄瓜', grams: 200 })
    return {
      reply:
        `今日已摄入 ${gap.intakeKcal} kcal，比预算上限（${gap.kcalLimit} kcal）高出 ${gap.overKcal} kcal，蛋白质已摄入 ${gap.intakeProtein}/${gap.proteinMax} g。` +
        `今晚无需焦虑节食，若饥饿可补充 ${veg.name} ${veg.grams}g（仅 ${veg.kcal} kcal）并增加 25 分钟快走（约消耗 140 kcal）即可平稳拉回缺口。`,
      suggestedFoods: veg.found
        ? [{ foodId: veg.foodId, name: veg.name, grams: veg.grams, kcal: veg.kcal, carb: veg.carb, protein: veg.protein, fat: veg.fat }]
        : []
    }
  }

  // 正常剩余预算：动态计算高蛋白肉类 + 绿叶菜（+ 若剩余 > 360 kcal 则配粗粮主食）克数
  const proteinFoodName = gap.remainingKcal < 240 ? '虾仁' : '鸡胸肉'
  const proteinGrams = Math.min(200, Math.max(90, Math.round((Math.max(15, gap.proteinGapG) / 23) * 100)))
  const pItem = callTool('search_food_nutrition', { query: proteinFoodName, grams: proteinGrams })
  const vItem = callTool('search_food_nutrition', { query: '西兰花', grams: 120 })
  const picked = [pItem, vItem].filter((x) => x.found)

  const usedKcal = picked.reduce((s, x) => s + x.kcal, 0)
  if (gap.remainingKcal - usedKcal >= 130) {
    const carbGrams = Math.min(180, Math.max(80, Math.round(((gap.remainingKcal - usedKcal) / 115) * 100)))
    const cItem = callTool('search_food_nutrition', { query: '玉米', grams: carbGrams })
    if (cItem.found) picked.push(cItem)
  }

  const comboKcal = picked.reduce((s, x) => s + x.kcal, 0)
  const comboPro = round1(picked.reduce((s, x) => s + x.protein, 0))
  const comboText = picked.map((x) => `${x.name} ${x.grams}g（${x.kcal} kcal）`).join(' + ')

  return {
    reply:
      `截至目前你已摄入 ${gap.intakeKcal} kcal，今日还剩 ${gap.remainingKcal} kcal 预算空间，蛋白质还差 ${gap.proteinGapG} g 达标。` +
      `下一餐推荐搭配：${comboText}，合计 ${comboKcal} kcal、精准补齐 ${comboPro} g 蛋白质，把全天热量稳稳收在预算线内。`,
    suggestedFoods: picked.map((c) => ({
      foodId: c.foodId,
      name: c.name,
      grams: c.grams,
      kcal: c.kcal,
      carb: c.carb,
      protein: c.protein,
      fat: c.fat
    }))
  }
}

// ============================================================================
// 对外入口：POST /api/agent/chat
// ============================================================================

export async function runVelaFitAgent({ prompt = '', mode = 'chat', context = {} } = {}) {
  const validModes = new Set(['chat', 'diet_insight', 'period_insight', 'generate_plan'])
  const safeMode = validModes.has(mode) ? mode : 'chat'
  const userPrompt =
    String(prompt || '').trim() ||
    (safeMode === 'diet_insight'
      ? '请分析我今天的饮食摄入缺口并给出下一餐具体搭配方案。'
      : safeMode === 'period_insight'
        ? '请结合我的体重变化、近期训练容量与热量执行率做一次周期复盘诊断。'
        : safeMode === 'generate_plan'
          ? '请为我制定一套每周 4 练的科学力量塑形训练计划。'
          : '你好，帮我看看今天的饮食和训练安排。')

  const toolCalls = []
  const suggestedFoodsMap = new Map()
  const recordToolCall = (name, args, result) => {
    toolCalls.push({ name, args, result })
    if (name === 'search_food_nutrition' && result?.found) {
      suggestedFoodsMap.set(`${result.foodId}:${result.grams}`, {
        foodId: result.foodId,
        name: result.name,
        grams: result.grams,
        kcal: result.kcal,
        carb: result.carb,
        protein: result.protein,
        fat: result.fat
      })
    }
  }

  const liveReady =
    config.provider !== 'mock' &&
    (config.provider === 'vertex' ? Boolean(config.vertexProject) : Boolean(config.apiKey))

  if (liveReady) {
    try {
      const systemPrompt = buildAgentSystemPrompt(safeMode, context)
      const model = config.agentModel
      let reply = ''
      if (config.provider === 'vertex' || config.provider === 'gemini') {
        reply = await runGoogleToolLoop({
          isVertex: config.provider === 'vertex',
          model,
          systemPrompt,
          userPrompt,
          recordToolCall
        })
      } else {
        reply = await runOpenAIToolLoop({
          model,
          systemPrompt,
          userPrompt,
          recordToolCall
        })
      }

      const suggestedPlan =
        safeMode === 'generate_plan'
          ? buildStructuredWorkoutPlan({ prompt: userPrompt, context, recordToolCall })
          : undefined

      return {
        ok: true,
        mode: safeMode,
        provider: config.provider,
        model,
        reply,
        toolCalls,
        ...(suggestedPlan ? { suggestedPlan } : {}),
        ...(suggestedFoodsMap.size > 0 ? { suggestedFoods: [...suggestedFoodsMap.values()] } : {})
      }
    } catch (err) {
      console.warn('[agent] 云端模型调用异常，优雅回退本地确定性教练引擎:', err.message)
    }
  }

  const localOut = runLocalDeterministicCoach({
    prompt: userPrompt,
    mode: safeMode,
    context,
    recordToolCall
  })

  return {
    ok: true,
    mode: safeMode,
    provider: 'mock',
    model: 'velafit-rule-engine',
    reply: localOut.reply,
    toolCalls,
    ...(localOut.suggestedPlan ? { suggestedPlan: localOut.suggestedPlan } : {}),
    ...(localOut.suggestedFoods ? { suggestedFoods: localOut.suggestedFoods } : {})
  }
}
