/**
 * 生成食物营养库 public/data/foods.json（AI 识别结果要靠它算热量）
 *
 * 数据源：food_bank.csv（506 条，带别名与每 100g 热量/三大营养素）
 *        nutrients_data_cn.csv（1356 条，kJ + 三大营养素，无表头）
 * 用法：node scripts/build-foods.mjs [rawDir]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const RAW = resolve(process.argv[2] ?? join(ROOT, '../../android-app/apps/api/data/raw'))
const OUT = join(ROOT, 'public/data/foods.json')

const num = (v) => {
  const n = Number(String(v ?? '').replace(/[^\d.]/g, ''))
  return Number.isFinite(n) ? n : 0
}

/** 极简 CSV 解析：支持引号内的逗号与换行 */
function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(cell)
      cell = ''
    } else if (c === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (c !== '\r') cell += c
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

const foods = []
const seen = new Set()

// 1) food_bank.csv：带别名，最可信
const bank = join(RAW, 'food_bank.csv')
if (existsSync(bank)) {
  const rows = parseCsv(readFileSync(bank, 'utf8'))
  const head = rows.shift()
  for (const r of rows) {
    const zhList = (r[4] || '').split(',').map((s) => s.trim()).filter(Boolean)
    const name = zhList[0] ?? ''
    if (!name) continue
    const aliases = [...zhList, ...(r[5] || '').split(',').map((s) => s.trim()).filter(Boolean)]
    const id = `fb_${foods.length + 1}`
    if (seen.has(name)) continue
    seen.add(name)
    foods.push({
      id,
      name,
      aliases: [...new Set(aliases)],
      cat: (r[0] || '').trim(),
      icon: (r[3] || '').trim(),
      kcal: num(r[6]),
      carb: num(r[7]),
      protein: num(r[9]),
      fat: num(r[8]),
      source: 'food_bank'
    })
  }
  console.log(`food_bank: ${foods.length} 条`)
}

// 2) nutrients_data_cn.csv：无表头，能量是 kJ
const nut = join(RAW, 'nutrients_data_cn.csv')
if (existsSync(nut)) {
  const rows = parseCsv(readFileSync(nut, 'utf8'))
  let added = 0
  for (const r of rows) {
    const name = (r[0] || '').trim()
    if (!name || seen.has(name)) continue
    const kj = num(r[1])
    if (!kj) continue
    seen.add(name)
    foods.push({
      id: `cn_${foods.length + 1}`,
      name,
      aliases: [name],
      cat: '',
      icon: '',
      kcal: Math.round((kj / 4.184) * 10) / 10,
      carb: num(r[2]),
      protein: num(r[4]),
      fat: num(r[3]),
      source: 'nutrients_cn'
    })
    added++
  }
  console.log(`nutrients_cn: +${added} 条`)
}

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(foods), 'utf8')
console.log(`写入 ${OUT}：${foods.length} 条，${(Buffer.byteLength(JSON.stringify(foods)) / 1024).toFixed(0)} KB`)
