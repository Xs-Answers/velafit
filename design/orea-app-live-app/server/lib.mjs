/**
 * 识别结果落地的三步：解析 → 对齐食物库 → 算热量。
 * 热量一律由本地营养库算（每 100g × 克数），模型只负责「是什么、多少克」。
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const FOOD_DB = join(resolve(HERE, '..'), 'public/data/foods.json')

const foods = JSON.parse(readFileSync(FOOD_DB, 'utf8'))
const index = foods.map((f) => ({
  food: f,
  keys: [...new Set([f.name, ...(f.aliases ?? [])].map((k) => k.replace(/\s/g, '')))].filter((k) => k.length >= 2)
}))

/** 去掉 JSON 外面可能包的 ```json 围栏 */
export function parseModelJson(text) {
  const t = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start < 0 || end < 0) throw new Error('模型没有输出 JSON')
  return JSON.parse(t.slice(start, end + 1))
}

/** 在库里找最匹配的一条：完全命中 > 包含 > 反向包含，取名字最长的 */
export function matchFood(name = '') {
  const key = name.replace(/[\s（）()]/g, '')
  if (!key) return null
  let best = null
  for (const row of index) {
    for (const k of row.keys) {
      let score = 0
      if (k === key) score = 100 + k.length
      else if (k.includes(key) || key.includes(k)) score = 50 + Math.min(k.length, key.length)
      if (score && (!best || score > best.score)) best = { food: row.food, score }
    }
  }
  return best
}

const round1 = (n) => Math.round(n * 10) / 10

/** 一条模型结果 → 带营养值的一条记录 */
export function toItem(raw) {
  const grams = Math.max(1, Number(raw.portion_g) || 100)
  const hit = matchFood(raw.name)
  if (!hit) {
    return {
      name: raw.name,
      en: raw.en ?? '',
      portion_g: grams,
      confidence: raw.confidence ?? null,
      matched: false,
      kcal: 0,
      carb: 0,
      protein: 0,
      fat: 0
    }
  }
  const f = hit.food
  const k = grams / 100
  return {
    name: f.name,
    en: raw.en ?? '',
    portion_g: grams,
    confidence: raw.confidence ?? null,
    matched: true,
    foodId: f.id,
    kcal: Math.round(f.kcal * k),
    carb: round1(f.carb * k),
    protein: round1(f.protein * k),
    fat: round1(f.fat * k)
  }
}

export function summarize(items) {
  const sum = (key) => round1(items.reduce((a, i) => a + (i[key] ?? 0), 0))
  return { kcal: Math.round(items.reduce((a, i) => a + (i.kcal ?? 0), 0)), carb: sum('carb'), protein: sum('protein'), fat: sum('fat') }
}
