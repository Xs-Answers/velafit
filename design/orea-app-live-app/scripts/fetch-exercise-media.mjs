/**
 * 动作库素材本地化：从 hasaneyldrm/exercises-dataset 只拉 images/ 与 videos/（稀疏检出），
 * 拷进 public/media/，再把 public/data/exercises.json 里的外链改成本地路径。
 *
 *   node scripts/fetch-exercise-media.mjs
 *
 * 数据集：MIT（数据）· 素材 © Gym visual（署名 + 只允许 180×180 使用）
 * 部署时把这个 public/media 目录原样放到服务器静态目录即可，运行期不再访问 jsDelivr。
 */
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const WORK = join(ROOT, '.media-src')
const MEDIA = join(ROOT, 'public/media')
const JSON_PATH = join(ROOT, 'public/data/exercises.json')
const REPO = 'https://github.com/hasaneyldrm/exercises-dataset.git'

if (!existsSync(WORK)) {
  console.log('稀疏检出数据集（只取 images / videos）…')
  execFileSync('git', ['clone', '--depth', '1', '--filter=blob:none', '--sparse', REPO, WORK], {
    stdio: 'inherit'
  })
  execFileSync('git', ['sparse-checkout', 'set', 'images', 'videos'], { cwd: WORK, stdio: 'inherit' })
}

for (const kind of ['images', 'videos']) {
  const from = join(WORK, kind)
  const to = join(MEDIA, kind)
  if (!existsSync(from)) {
    console.warn(`缺少 ${from}，跳过`)
    continue
  }
  mkdirSync(to, { recursive: true })
  cpSync(from, to, { recursive: true })
  const n = readdirSync(to).length
  console.log(`${kind}: ${n} 个文件 → public/media/${kind}`)
}

if (existsSync(JSON_PATH)) {
  const rows = JSON.parse(readFileSync(JSON_PATH, 'utf8'))
  let local = 0
  for (const r of rows) {
    if (r.image) {
      const name = r.image.split('/').pop()
      r.image = `/media/images/${name}`
      local++
    }
    if (r.gif) r.gif = `/media/videos/${r.gif.split('/').pop()}`
  }
  writeFileSync(JSON_PATH, JSON.stringify(rows), 'utf8')
  console.log(`exercises.json 改写完成：${local} 条改成 /media/images/<file>`)
}

rmSync(WORK, { recursive: true, force: true })
console.log('临时目录已清理。运行期不再依赖 CDN。')
