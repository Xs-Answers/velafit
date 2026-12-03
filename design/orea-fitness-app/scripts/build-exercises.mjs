/**
 * 生成 public/data/exercises.json（动作库数据）
 *
 * 数据源：hasaneyldrm/exercises-dataset —— 1324 个动作，MIT 数据，素材 © Gym visual
 *   https://github.com/hasaneyldrm/exercises-dataset
 *
 * 用法：
 *   node scripts/build-exercises.mjs                  # 默认读仓库里的 android-app 那份
 *   node scripts/build-exercises.mjs path/to/exercises-dataset.json
 *
 * 也可以先下载再跑：
 *   curl -L -o exercises-dataset.json \
 *     "https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/data/exercises.json"
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const MEDIA = 'https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@main/'

const defaultSrc = resolve(
  ROOT,
  '../../android-app/apps/api/data/raw/exercises-dataset.json'
)
const src = resolve(process.argv[2] ?? defaultSrc)
const out = resolve(ROOT, 'public/data/exercises.json')

if (!existsSync(src)) {
  console.error(`找不到数据源：${src}`)
  console.error('先下载数据集，或把路径作为第一个参数传进来。')
  process.exit(1)
}

const raw = JSON.parse(readFileSync(src, 'utf8'))
const slim = raw.map((x) => {
  const ins = x.instructions ?? {}
  return {
    id: x.id,
    name: x.name,
    body: x.body_part,
    equip: x.equipment,
    target: x.target ?? null,
    group: x.muscle_group ?? null,
    secondary: x.secondary_muscles ?? [],
    image: x.image ? MEDIA + x.image : null,
    gif: x.gif_url ? MEDIA + x.gif_url : null,
    zh: ins.zh ?? '',
    en: ins.en ?? '',
    attr: x.attribution ?? ''
  }
})

mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify(slim), 'utf8')
console.log(`写入 ${out}`)
console.log(`动作 ${slim.length} 条，${(Buffer.byteLength(JSON.stringify(slim)) / 1024 / 1024).toFixed(2)} MB`)
