/**
 * 把设计包里的英文动作名翻成中文（词表直接读 src/lib/exerciseNames.ts，不复制字典）
 *   node scripts/localize-design-names.mjs <designDir>
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = process.argv[2] ?? '../../velafit-app-live'

// —— 从 TS 里取出 DICT 对象字面量 ——
const ts = readFileSync(new URL('../src/lib/exerciseNames.ts', import.meta.url), 'utf8')
const lbrace = ts.indexOf('{', ts.indexOf('const DICT'))
let depth = 0
let end = -1
for (let i = lbrace; i < ts.length; i++) {
  if (ts[i] === '{') depth++
  else if (ts[i] === '}') {
    depth--
    if (depth === 0) {
      end = i
      break
    }
  }
}
const DICT = eval('(' + ts.slice(lbrace, end + 1) + ')')

function zhName(en) {
  const words = en.toLowerCase().replace(/[-_()]/g, ' ').replace(/\s+/g, ' ').trim().split(' ')
  const out = []
  let i = 0
  while (i < words.length) {
    let hit = false
    for (let n = Math.min(4, words.length - i); n >= 1; n--) {
      const chunk = words.slice(i, i + n).join(' ')
      if (DICT[chunk]) {
        out.push(DICT[chunk])
        i += n
        hit = true
        break
      }
    }
    if (!hit) i += 1
  }
  return out.join('') || en
}

// —— 动作库卡片 ——
const libPath = join(DIR, 'library.html')
let lib = readFileSync(libPath, 'utf8')
let cards = 0
const sample = []
lib = lib.replace(/<span class="ex-name">([^<]+)<\/span>/g, (all, en) => {
  const zh = zhName(en)
  if (zh === en) return all
  cards++
  if (sample.length < 8) sample.push(`${en} → ${zh}`)
  return `<span class="ex-name">${zh}</span><span class="ex-en">${en}</span>`
})
writeFileSync(libPath, lib, 'utf8')
console.log(`library.html：${cards} 张卡片改成中文`)
console.log(sample.join('\n'))

// —— 动作详情图上的来源标签 ——
const exPath = join(DIR, 'exercise.html')
let ex = readFileSync(exPath, 'utf8')
const zh = zhName('barbell bent over row')
ex = ex.replace(/<span class="demo-tag">[^<]*<\/span>/, `<span class="demo-tag">${zh} · 动作库 #0027</span>`)
writeFileSync(exPath, ex, 'utf8')
console.log(`exercise.html：标签 → ${zh} · 动作库 #0027`)
