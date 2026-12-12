/**
 * 权威营养库与动作库检索 + 抗幻觉热量计算核心。
 *
 * 铁律（见 HANDOFF.md 第五节）：
 *   大模型与 Agent 只允许输出「食物名 + 克数 + 置信度 (+ 可选坐标)」，
 *   热量（kcal）与碳水/蛋白/脂肪一律由本地 1,780 条 foods.json 确定性计算，绝不采信模型报出的 kcal。
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const APP_ROOT = resolve(HERE, '..')
const FOOD_DB_PATH = join(APP_ROOT, 'public/data/foods.json')
const EXERCISE_DB_PATH = join(APP_ROOT, 'public/data/exercises.json')

/** 1,780 条食物营养底座（每 100g） */
export const foods = existsSync(FOOD_DB_PATH)
  ? JSON.parse(readFileSync(FOOD_DB_PATH, 'utf8'))
  : []

export const FOOD_COUNT = foods.length

const normalizeFoodKey = (s = '') =>
  String(s)
    .toLowerCase()
    .replace(/[\s（）()【】[\]·•,，、。!！?？"'“”‘’]/g, '')
    .trim()

const foodIndex = foods.map((f) => {
  const mainKey = normalizeFoodKey(f.name)
  const aliasKeys = [...new Set((f.aliases ?? []).map(normalizeFoodKey))].filter(
    (k) => k.length >= 1 && k !== mainKey
  )
  return {
    food: f,
    mainKey,
    aliasKeys,
    allKeys: [mainKey, ...aliasKeys].filter(Boolean)
  }
})

/**
 * 动作名中文化词表（与前端 src/lib/exerciseNames.ts 保持一致，供服务端 Agent 直接产出地道中文动作名）
 */
const EX_DICT = {
  barbell: '杠铃',
  dumbbell: '哑铃',
  cable: '绳索',
  kettlebell: '壶铃',
  'smith machine': '史密斯',
  machine: '器械',
  'leverage machine': '器械',
  'ez barbell': '曲杆',
  'olympic barbell': '奥林匹克杠',
  'trap bar': '六角杠',
  'body weight': '自重',
  weighted: '负重',
  band: '弹力带',
  'resistance band': '弹力带',
  'stability ball': '瑞士球',
  'bosu ball': '波速球',
  'medicine ball': '药球',
  'sled machine': '雪橇',
  'stationary bike': '单车',
  'elliptical machine': '椭圆机',
  'stepmill machine': '踏步机',
  rope: '绳',
  roller: '泡沫轴',
  'wheel roller': '健腹轮',
  assisted: '辅助',
  seated: '坐姿',
  standing: '站姿',
  lying: '仰卧',
  prone: '俯卧',
  incline: '上斜',
  decline: '下斜',
  flat: '平板',
  'bent over': '俯身',
  'single arm': '单臂',
  'one arm': '单臂',
  'single leg': '单腿',
  'one leg': '单腿',
  alternate: '交替',
  alternating: '交替',
  reverse: '反向',
  'close grip': '窄距',
  'wide grip': '宽距',
  overhead: '过头',
  side: '侧向',
  lateral: '侧向',
  front: '前',
  rear: '后',
  back: '背',
  high: '高位',
  low: '低位',
  kneeling: '跪姿',
  hanging: '悬垂',
  'knee raise': '举膝',
  'leg raise': '举腿',
  glutes: '臀肌',
  hamstring: '腘绳肌',
  calves: '小腿',
  oblique: '腹斜肌',
  'lower back': '下背',
  'upper back': '上背',
  'rear delt': '三角肌后束',
  chest: '胸部',
  biceps: '肱二头肌',
  triceps: '肱三头肌',
  'bench press': '卧推',
  'chest press': '推胸',
  'shoulder press': '肩上推举',
  'military press': '军式推举',
  'push press': '借力推举',
  press: '推举',
  'push up': '俯卧撑',
  pushup: '俯卧撑',
  'pull up': '引体向上',
  'chin up': '反手引体',
  'sit up': '仰卧起坐',
  crunch: '卷腹',
  plank: '平板支撑',
  dip: '双杠臂屈伸',
  squat: '深蹲',
  'front squat': '前蹲',
  deadlift: '硬拉',
  'stiff leg deadlift': '直腿硬拉',
  'romanian deadlift': '罗马尼亚硬拉',
  lunge: '弓步',
  'split squat': '分腿蹲',
  'step up': '台阶',
  'leg press': '腿举',
  'leg extension': '腿屈伸',
  'leg curl': '腿弯举',
  'calf raise': '提踵',
  'hip thrust': '臀推',
  'glute bridge': '臀桥',
  'hip abduction': '髋外展',
  'hip adduction': '髋内收',
  kickback: '后踢',
  row: '划船',
  pulldown: '下拉',
  pullover: '仰卧上拉',
  shrug: '耸肩',
  curl: '弯举',
  'preacher curl': '牧师凳弯举',
  'hammer curl': '锤式弯举',
  extension: '臂屈伸',
  raise: '上举',
  fly: '飞鸟',
  flye: '飞鸟',
  'face pull': '面拉',
  'upright row': '直立划船',
  burpee: '波比跳',
  'mountain climber': '登山跑',
  'jumping jack': '开合跳',
  jump: '跳跃',
  stretch: '拉伸',
  pushdown: '下压',
  'skull crusher': '仰卧臂屈伸'
}

export function zhExerciseName(en = '') {
  const words = String(en)
    .toLowerCase()
    .replace(/[-_()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
  const out = []
  let i = 0
  while (i < words.length) {
    let hit = false
    for (let n = Math.min(4, words.length - i); n >= 1; n--) {
      const chunk = words.slice(i, i + n).join(' ')
      const zh = EX_DICT[chunk]
      if (zh) {
        out.push(zh)
        i += n
        hit = true
        break
      }
    }
    if (!hit) i += 1
  }
  return out.join('') || en
}

const TARGET_ZH = {
  pectorals: '胸大肌',
  chest: '胸大肌',
  lats: '背阔肌',
  'upper back': '上背',
  spine: '竖脊肌',
  traps: '斜方肌',
  delts: '三角肌',
  shoulders: '三角肌',
  biceps: '肱二头肌',
  triceps: '肱三头肌',
  forearms: '前臂',
  quads: '股四头肌',
  quadriceps: '股四头肌',
  hamstrings: '腘绳肌',
  glutes: '臀大肌',
  calves: '小腿',
  adductors: '大腿内收肌',
  abductors: '臀中肌/外展',
  abs: '腹直肌',
  waist: '核心腰腹',
  'cardiovascular system': '心肺有氧'
}

/** 当 CI 或新克隆环境尚未生成 public/data/exercises.json 时的内置经典动作兜底（ID 与真实库严格一致） */
const FALLBACK_EXERCISES = [
  { id: '0025', name: 'barbell bench press', body: 'chest', equip: 'barbell', target: 'pectorals', image: '/assets/ex-barbell.png' },
  { id: '0308', name: 'dumbbell fly', body: 'chest', equip: 'dumbbell', target: 'pectorals', image: '/assets/ex-dumbbell.png' },
  { id: '0314', name: 'dumbbell incline bench press', body: 'chest', equip: 'dumbbell', target: 'pectorals', image: '/assets/ex-pushup.png' },
  { id: '0662', name: 'push-up', body: 'chest', equip: 'body weight', target: 'pectorals', image: '/assets/ex-pushup.png' },
  { id: '0027', name: 'barbell bent over row', body: 'back', equip: 'barbell', target: 'upper back', image: '/assets/ex-barbell.png' },
  { id: '0150', name: 'cable bar lateral pulldown', body: 'back', equip: 'cable', target: 'lats', image: '/assets/ex-stretch.png' },
  { id: '0292', name: 'dumbbell one arm bent-over row', body: 'back', equip: 'dumbbell', target: 'lats', image: '/assets/ex-dumbbell.png' },
  { id: '0203', name: 'cable rear delt row', body: 'shoulders', equip: 'cable', target: 'delts', image: '/assets/ex-rope.png' },
  { id: '0651', name: 'pull up', body: 'back', equip: 'body weight', target: 'lats', image: '/assets/ex-pushup.png' },
  { id: '0043', name: 'barbell full squat', body: 'upper legs', equip: 'barbell', target: 'quads', image: '/assets/ex-barbell.png' },
  { id: '0085', name: 'barbell romanian deadlift', body: 'upper legs', equip: 'barbell', target: 'hamstrings', image: '/assets/ex-barbell.png' },
  { id: '0291', name: 'dumbbell lunge', body: 'upper legs', equip: 'dumbbell', target: 'quads', image: '/assets/ex-dumbbell.png' },
  { id: '0300', name: 'dumbbell goblet squat', body: 'upper legs', equip: 'dumbbell', target: 'quads', image: '/assets/ex-dumbbell.png' },
  { id: '1409', name: 'glute bridge', body: 'upper legs', equip: 'body weight', target: 'glutes', image: '/assets/ex-stretch.png' },
  { id: '0585', name: 'sled 45° leg press', body: 'upper legs', equip: 'sled machine', target: 'quads', image: '/assets/ex-stretch.png' },
  { id: '0417', name: 'standing calf raise', body: 'lower legs', equip: 'body weight', target: 'calves', image: '/assets/ex-rope.png' },
  { id: '0405', name: 'dumbbell seated shoulder press', body: 'shoulders', equip: 'dumbbell', target: 'delts', image: '/assets/ex-dumbbell.png' },
  { id: '0334', name: 'dumbbell lateral raise', body: 'shoulders', equip: 'dumbbell', target: 'delts', image: '/assets/ex-dumbbell.png' },
  { id: '0294', name: 'dumbbell biceps curl', body: 'upper arms', equip: 'dumbbell', target: 'biceps', image: '/assets/ex-dumbbell.png' },
  { id: '0201', name: 'cable pushdown', body: 'upper arms', equip: 'cable', target: 'triceps', image: '/assets/ex-rope.png' },
  { id: '0001', name: '3/4 sit-up', body: 'waist', equip: 'body weight', target: 'abs', image: '/assets/ex-stretch.png' },
  { id: '0003', name: 'air bike', body: 'waist', equip: 'body weight', target: 'abs', image: '/assets/ex-stretch.png' },
  { id: '3220', name: 'astride jumps (male)', body: 'cardio', equip: 'body weight', target: 'cardiovascular system', image: '/assets/ex-rope.png' }
]

const rawExercises = existsSync(EXERCISE_DB_PATH)
  ? JSON.parse(readFileSync(EXERCISE_DB_PATH, 'utf8'))
  : FALLBACK_EXERCISES

export const EXERCISE_DB_LOADED = existsSync(EXERCISE_DB_PATH)
export const EXERCISE_COUNT = rawExercises.length

const exerciseIndex = rawExercises.map((ex) => {
  const zhTitle = zhExerciseName(ex.name)
  const muscle = TARGET_ZH[ex.target] ?? TARGET_ZH[ex.body] ?? ex.target ?? ex.body ?? '综合肌群'
  return {
    raw: ex,
    zhTitle,
    muscle,
    searchText: `${ex.id} ${ex.name} ${zhTitle} ${ex.body ?? ''} ${ex.equip ?? ''} ${ex.target ?? ''} ${muscle}`.toLowerCase()
  }
})

const BODY_ALIASES = {
  胸: ['chest'],
  胸部: ['chest'],
  背: ['back'],
  背部: ['back'],
  圆肩: ['back', 'shoulders'],
  腿: ['upper legs', 'lower legs'],
  臀: ['upper legs'],
  臀腿: ['upper legs', 'lower legs'],
  下肢: ['upper legs', 'lower legs'],
  肩: ['shoulders'],
  肩部: ['shoulders'],
  臂: ['upper arms', 'lower arms'],
  手臂: ['upper arms', 'lower arms'],
  二头: ['upper arms'],
  三头: ['upper arms'],
  腹: ['waist'],
  腰腹: ['waist'],
  核心: ['waist'],
  有氧: ['cardio'],
  心肺: ['cardio']
}

const EQUIP_ALIASES = {
  哑铃: ['dumbbell'],
  杠铃: ['barbell', 'ez barbell', 'olympic barbell'],
  自重: ['body weight'],
  徒手: ['body weight'],
  居家: ['body weight', 'dumbbell', 'band'],
  在家: ['body weight', 'dumbbell', 'band'],
  绳索: ['cable', 'rope'],
  龙门架: ['cable'],
  器械: ['leverage machine', 'machine', 'sled machine', 'smith machine'],
  弹力带: ['band', 'resistance band'],
  壶铃: ['kettlebell']
}

/**
 * 检索动作库（供 Agent Tool `search_exercises` 与智能课表生成器调用）
 */
export function searchExerciseDb({ bodyPart = '', equipment = '', keyword = '', limit = 8 } = {}) {
  const cap = Math.min(50, Math.max(1, Number(limit) || 8))
  const bpRaw = String(bodyPart).trim().toLowerCase()
  const eqRaw = String(equipment).trim().toLowerCase()
  const kwRaw = String(keyword).trim().toLowerCase()

  const bpTargets = bpRaw ? (BODY_ALIASES[bpRaw] ?? [bpRaw]) : []
  const eqTargets = eqRaw ? (EQUIP_ALIASES[eqRaw] ?? [eqRaw]) : []

  const scored = []
  for (const row of exerciseIndex) {
    const ex = row.raw
    const bodyL = String(ex.body ?? '').toLowerCase()
    const equipL = String(ex.equip ?? '').toLowerCase()
    const targetL = String(ex.target ?? '').toLowerCase()

    // 过滤纯拉伸动作，除非用户明确搜拉伸
    const isStretch = ex.name.toLowerCase().includes('stretch')
    if (isStretch && !kwRaw.includes('拉伸') && !kwRaw.includes('stretch')) continue

    if (bpTargets.length > 0) {
      const bpHit = bpTargets.some((b) => bodyL.includes(b) || targetL.includes(b) || row.muscle.toLowerCase().includes(b))
      if (!bpHit) continue
    }
    if (eqTargets.length > 0) {
      const eqHit = eqTargets.some((e) => equipL.includes(e))
      if (!eqHit) continue
    }

    let score = 50
    if (kwRaw) {
      if (row.zhTitle.toLowerCase() === kwRaw || ex.name.toLowerCase() === kwRaw) score += 200
      else if (row.zhTitle.toLowerCase().includes(kwRaw)) score += 120
      else if (row.searchText.includes(kwRaw)) score += 80
      else continue
    }
    // 优先经典简洁动作（名字较短、非过度冷门变式）
    score -= Math.min(30, Math.floor(ex.name.length / 2))
    if (['barbell', 'dumbbell', 'cable', 'body weight', 'leverage machine'].includes(equipL)) {
      score += 10
    }
    scored.push({ row, score })
  }

  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, cap).map(({ row }) => ({
    exerciseId: row.raw.id,
    name: row.zhTitle,
    en: row.raw.name,
    bodyPart: row.raw.body ?? '',
    equipment: row.raw.equip ?? '',
    target: row.raw.target ?? '',
    muscle: row.muscle,
    img: row.raw.image || '/assets/ex-dumbbell.png',
    gif: row.raw.gif || null
  }))
}

/**
 * 食物营养库高分排序搜索（精确命中 > 前缀命中 > 别名精确/前缀 > 包含命中）
 * 供 `GET /api/foods?q=...&limit=24` 与 Agent `search_food_nutrition` 直接调用。
 */
export function searchFoodDb(q = '', limit = 24) {
  const cap = Math.min(100, Math.max(1, Number(limit) || 24))
  const key = normalizeFoodKey(q)
  if (!key) return foods.slice(0, cap)

  const scored = []
  for (const row of foodIndex) {
    const { food, mainKey, aliasKeys } = row
    let score = 0
    if (mainKey === key) {
      score = 1000
    } else if (mainKey.startsWith(key)) {
      score = 840 - Math.min(80, mainKey.length - key.length)
    } else if (aliasKeys.some((a) => a === key)) {
      score = 780 - Math.min(60, mainKey.length)
    } else if (aliasKeys.some((a) => a.startsWith(key))) {
      score = 680 - Math.min(60, mainKey.length)
    } else if (mainKey.includes(key)) {
      score = 580 - Math.min(80, mainKey.length - key.length)
    } else if (aliasKeys.some((a) => a.includes(key))) {
      score = 460 - Math.min(60, mainKey.length)
    } else if (key.length >= 2 && mainKey.length >= 2 && key.includes(mainKey)) {
      score = 320 + Math.min(50, mainKey.length * 8)
    }

    if (score > 0) scored.push({ food, score })
  }

  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, cap).map((s) => s.food)
}

/**去掉 JSON 外面可能包的 ```json 围栏 */
export function parseModelJson(text = '') {
  const t = String(text)
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim()
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start < 0 || end < 0 || end <= start) throw new Error('模型没有输出合法 JSON')
  return JSON.parse(t.slice(start, end + 1))
}

/** 在库里找最匹配的一条：主名精确 > 别名精确 > 主名前缀/包含 > 别名包含 > 反向包含 */
export function matchFood(name = '', fallbackEn = '') {
  const candidates = [normalizeFoodKey(name), normalizeFoodKey(fallbackEn)].filter(Boolean)
  if (candidates.length === 0) return null

  let best = null
  for (const key of candidates) {
    for (const row of foodIndex) {
      let score = 0
      if (row.mainKey === key) {
        score = 1000 + key.length
      } else if (row.aliasKeys.includes(key)) {
        score = 920 + key.length - Math.min(30, row.mainKey.length)
      } else if (row.mainKey.startsWith(key) || (key.length >= 2 && row.mainKey.includes(key))) {
        score = 720 - Math.min(60, Math.abs(row.mainKey.length - key.length) * 5)
      } else if (key.length >= 2 && row.mainKey.length >= 2 && key.includes(row.mainKey)) {
        score = 620 + row.mainKey.length * 12
      } else {
        for (const ak of row.aliasKeys) {
          if (ak.length < 2) continue
          let s = 0
          if (ak.startsWith(key) || (key.length >= 2 && ak.includes(key))) {
            s = 560 - Math.min(50, Math.abs(ak.length - key.length) * 4)
          } else if (key.length >= 2 && key.includes(ak)) {
            s = 480 + Math.min(60, ak.length * 10)
          }
          if (s > score) score = s
        }
      }
      if (score > 0 && (!best || score > best.score)) {
        best = { food: row.food, score }
      }
    }
    if (best && best.score >= 900) break
  }
  return best
}

const round1 = (n) => Math.round(n * 10) / 10
const clampAnchor = (v) => Math.round(Math.min(86, Math.max(14, v)))

/** 多食材餐盘智能锚点分布（归一化百分比 0..100） */
const PLATE_LAYOUTS = {
  1: [[50, 48]],
  2: [
    [36, 44],
    [66, 52]
  ],
  3: [
    [34, 38],
    [67, 42],
    [49, 68]
  ],
  4: [
    [33, 36],
    [67, 37],
    [35, 67],
    [66, 66]
  ],
  5: [
    [32, 34],
    [68, 34],
    [50, 52],
    [32, 70],
    [68, 70]
  ],
  6: [
    [30, 34],
    [52, 30],
    [72, 38],
    [30, 66],
    [52, 70],
    [72, 66]
  ]
}

/**
 * 将模型给出的 anchor / box_2d 转换为前端毛玻璃标签锚点 [x%, y%]，未给出时按餐盘拓扑智能分布。
 */
export function resolveItemAnchor(raw = {}, idx = 0, total = 1) {
  if (Array.isArray(raw.anchor) && raw.anchor.length >= 2) {
    let [x, y] = raw.anchor.map(Number)
    if (Number.isFinite(x) && Number.isFinite(y)) {
      if (x <= 1 && y <= 1 && (x > 0 || y > 0)) {
        x *= 100
        y *= 100
      } else if (x > 100 || y > 100) {
        x /= 10
        y /= 10
      }
      return [clampAnchor(x), clampAnchor(y)]
    }
  }
  // Gemini 原生 2D 检测框 [ymin, xmin, ymax, xmax]（0..1000 或 0..1）
  if (Array.isArray(raw.box_2d) && raw.box_2d.length >= 4) {
    const [ymin, xmin, ymax, xmax] = raw.box_2d.map(Number)
    if ([ymin, xmin, ymax, xmax].every(Number.isFinite)) {
      const scale = Math.max(ymin, xmin, ymax, xmax) <= 1.01 ? 100 : 0.1
      const cx = ((xmin + xmax) / 2) * scale
      const cy = ((ymin + ymax) / 2) * scale
      return [clampAnchor(cx), clampAnchor(cy)]
    }
  }
  const layout = PLATE_LAYOUTS[Math.min(6, Math.max(1, total))] ?? PLATE_LAYOUTS[4]
  return layout[idx % layout.length]
}

/**
 * 一条模型识别原始项 → 对齐本地 1,780 条食物库后的权威营养项。
 * 绝不采信 raw.kcal / raw.calories！
 */
export function toItem(raw = {}, idx = 0, total = 1) {
  const grams = Math.max(1, Math.round(Number(raw.portion_g ?? raw.grams) || 100))
  const anchor = resolveItemAnchor(raw, idx, total)
  const confidence =
    raw.confidence !== undefined && raw.confidence !== null
      ? Math.max(0, Math.min(1, Number(raw.confidence)))
      : null

  const hit = matchFood(raw.name, raw.en)
  if (!hit) {
    return {
      name: String(raw.name || '未知食物').trim(),
      en: raw.en ?? '',
      portion_g: grams,
      confidence,
      anchor,
      matched: false,
      kcal: 0,
      carb: 0,
      protein: 0,
      fat: 0,
      per100: { kcal: 0, carb: 0, protein: 0, fat: 0 }
    }
  }

  const f = hit.food
  const k = grams / 100
  return {
    name: f.name,
    en: raw.en ?? '',
    portion_g: grams,
    confidence,
    anchor,
    matched: true,
    foodId: f.id,
    kcal: Math.round(f.kcal * k),
    carb: round1(f.carb * k),
    protein: round1(f.protein * k),
    fat: round1(f.fat * k),
    per100: {
      kcal: f.kcal,
      carb: f.carb,
      protein: f.protein,
      fat: f.fat
    }
  }
}

export function summarize(items = []) {
  const sum = (key) => round1(items.reduce((a, i) => a + (Number(i[key]) || 0), 0))
  return {
    kcal: Math.round(items.reduce((a, i) => a + (Number(i.kcal) || 0), 0)),
    carb: sum('carb'),
    protein: sum('protein'),
    fat: sum('fat')
  }
}

const CN_NUM = { 半: 0.5, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4 }

function inferGramsFromSegment(seg = '', foodName = '') {
  const gMatch = seg.match(/(\d+(?:\.\d+)?)\s*(?:g|克|ml|毫升)/i)
  if (gMatch) return Math.max(5, Math.min(2000, Math.round(Number(gMatch[1]))))

  const qMatch = seg.match(/([半一二两三四]|\d+(?:\.\d+)?)\s*(碗|盘|份|杯|盒|个|颗|只|片|根|勺)/)
  const mult = qMatch ? (CN_NUM[qMatch[1]] ?? (Number(qMatch[1]) || 1)) : 1
  const unit = qMatch?.[2] ?? ''

  if (unit === '个' || unit === '颗' || unit === '只') {
    if (/蛋/.test(foodName)) return Math.round(55 * mult)
    if (/苹果|橙|桃|梨|番茄|西红柿|红薯|玉米|香蕉/.test(foodName)) return Math.round(150 * mult)
    return Math.round(80 * mult)
  }
  if (unit === '片') return Math.round(35 * mult)
  if (unit === '勺') return Math.round(15 * mult)
  if (unit === '杯' || unit === '盒' || /奶|豆浆|咖啡|拿铁|酸奶|汁/.test(foodName)) {
    return Math.round(250 * mult)
  }
  if (/面|粉|米线|螺蛳粉|麻辣烫|饺|馄饨/.test(foodName)) return Math.round(450 * mult)
  if (/粥|汤/.test(foodName)) return Math.round(300 * mult)
  if (/饭/.test(foodName)) return Math.round(200 * mult)
  if (/蛋/.test(foodName)) return Math.round(55 * mult)
  return Math.round(160 * mult)
}

/**
 * 本地无 Key（mock 模式）智能解析器：
 * 从用户填写的 note 文本中拆分多道食物与份量，并在 1,780 条 foods.json 中做真实匹配！
 */
export function buildSmartMockRecognition(note = '') {
  const clean = String(note || '').trim()
  if (!clean) {
    return {
      dish: '香煎鸡胸肉藜麦减脂碗',
      items: [
        { name: '鸡胸肉', en: 'chicken breast', portion_g: 160, confidence: 0.91, anchor: [36, 40] },
        { name: '西兰花', en: 'broccoli', portion_g: 110, confidence: 0.89, anchor: [67, 42] },
        { name: '糙米饭', en: 'brown rice', portion_g: 150, confidence: 0.86, anchor: [48, 68] }
      ]
    }
  }

  const rawParts = clean
    .split(/[+＋,，、；;\n]|(?:还有|加上|搭配|配|以及|和|加)/)
    .map((s) => s.trim())
    .filter(Boolean)

  const parsedItems = []
  for (const seg of rawParts) {
    const stripped = seg
      .replace(/(\d+(?:\.\d+)?)\s*(?:g|克|ml|毫升)/gi, '')
      .replace(/([半一二两三四]|\d+)\s*(?:碗|盘|份|杯|盒|个|颗|只|片|根|勺)/g, '')
      .replace(/^(?:吃了|来份|一份|一碗|半碗|大约|大概)/, '')
      .trim()
    if (!stripped) continue

    const hit = matchFood(stripped)
    const chosenName = hit ? hit.food.name : stripped
    const grams = inferGramsFromSegment(seg, chosenName)
    parsedItems.push({
      name: chosenName,
      en: hit?.food.aliases?.find((a) => /^[a-z\s-]+$/i.test(a)) ?? '',
      portion_g: grams,
      confidence: hit ? 0.88 : 0.45
    })
    if (parsedItems.length >= 6) break
  }

  if (parsedItems.length === 0) {
    return {
      dish: clean,
      items: [
        { name: '牛肉面', en: 'braised beef noodles', portion_g: 480, confidence: 0.84 },
        { name: '卤蛋', en: 'braised egg', portion_g: 55, confidence: 0.81 }
      ]
    }
  }

  return {
    dish: parsedItems.map((i) => i.name).join(' + '),
    items: parsedItems
  }
}
