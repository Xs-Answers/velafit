#!/usr/bin/env node
/**
 * Android 构建资源体积分析与瘦身脚本。
 *
 * 用法：
 *   node scripts/optimize-android-assets.mjs --mode=report   仅统计 android/app/src/main/assets/public 各目录体积
 *   node scripts/optimize-android-assets.mjs --mode=lean     移除离线 media/videos/*.gif（约 122.8 MB，改走 GCP CDN），将 APK 压至 ~30 MB
 *
 * 注意：仅操作 Capacitor 同步后的 Android 构建产物目录 `android/app/src/main/assets/public`，
 * 绝不修改仓库源码或 `public/media` 原始素材。
 */
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const APP_ROOT = resolve(HERE, '..')
const ANDROID_PUBLIC_DIR = join(APP_ROOT, 'android', 'app', 'src', 'main', 'assets', 'public')

function parseMode(argv) {
  const arg = argv.find((a) => a.startsWith('--mode='))
  const mode = (arg ? arg.slice('--mode='.length) : 'report').trim().toLowerCase()
  if (mode !== 'report' && mode !== 'lean') {
    console.error(`不支持的模式: ${mode}（请使用 --mode=report 或 --mode=lean）`)
    process.exit(1)
  }
  return mode
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function measureDir(dirPath) {
  if (!existsSync(dirPath)) return { bytes: 0, files: 0 }
  let bytes = 0
  let files = 0
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const full = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      const sub = measureDir(full)
      bytes += sub.bytes
      files += sub.files
    } else if (entry.isFile()) {
      bytes += statSync(full).size
      files += 1
    }
  }
  return { bytes, files }
}

function collectBreakdown(rootDir) {
  const entries = readdirSync(rootDir, { withFileTypes: true })
  const rows = []
  let rootFilesBytes = 0
  let rootFilesCount = 0

  for (const entry of entries) {
    const full = join(rootDir, entry.name)
    if (entry.isDirectory()) {
      const m = measureDir(full)
      rows.push({ name: `${entry.name}/`, ...m })
      // 细化展开 media/ 子目录（区分静态封面与 122.8 MB GIF 动图）
      if (entry.name === 'media') {
        for (const sub of readdirSync(full, { withFileTypes: true })) {
          if (sub.isDirectory()) {
            const sm = measureDir(join(full, sub.name))
            rows.push({ name: `  media/${sub.name}/`, ...sm, isSub: true })
          }
        }
      }
    } else if (entry.isFile()) {
      rootFilesBytes += statSync(full).size
      rootFilesCount += 1
    }
  }

  if (rootFilesCount > 0) {
    rows.push({ name: '(root files)', bytes: rootFilesBytes, files: rootFilesCount })
  }

  const total = measureDir(rootDir)
  return { rows, total }
}

function printReport(title, rootDir) {
  const { rows, total } = collectBreakdown(rootDir)
  console.log(`\n=== ${title} ===`)
  console.log(`目录: ${rootDir}`)
  console.log('------------------------------------------------------------')
  for (const row of rows) {
    const namePad = row.name.padEnd(26, ' ')
    const sizePad = formatMB(row.bytes).padStart(12, ' ')
    const filesPad = `${row.files} files`.padStart(12, ' ')
    console.log(`${namePad} ${sizePad}   ${filesPad}`)
  }
  console.log('------------------------------------------------------------')
  console.log(`${'TOTAL'.padEnd(26, ' ')} ${formatMB(total.bytes).padStart(12, ' ')}   ${`${total.files} files`.padStart(12, ' ')}`)
  return total
}

function main() {
  const mode = parseMode(process.argv.slice(2))

  if (!existsSync(ANDROID_PUBLIC_DIR)) {
    console.warn(`未找到目录: ${ANDROID_PUBLIC_DIR}`)
    console.warn('请先执行 `pnpm build && npx cap sync android` 后再运行本脚本。')
    process.exit(0)
  }

  const before = printReport('Android Assets 体积分析（当前）', ANDROID_PUBLIC_DIR)

  const videosDir = join(ANDROID_PUBLIC_DIR, 'media', 'videos')
  if (mode === 'report') {
    if (existsSync(videosDir)) {
      const gifStats = measureDir(videosDir)
      console.log(
        `\n提示：检测到离线动作动图目录 media/videos/ 占用 ${formatMB(gifStats.bytes)}（${gifStats.files} 个文件）。`
      )
      console.log(
        '如需将 APK 从 ~150 MB 瘦身至 ~30 MB（改走 VITE_MEDIA_CDN），请运行：'
      )
      console.log('  node scripts/optimize-android-assets.mjs --mode=lean')
    }
    return
  }

  // --mode=lean：移除 media/videos/*.gif（保留静态封面图与 foods.json / exercises.json）
  if (!existsSync(videosDir)) {
    console.log('\n[lean] 未发现 media/videos/ 目录，无需额外清理。')
    return
  }

  let removedCount = 0
  let removedBytes = 0
  for (const entry of readdirSync(videosDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.gif')) {
      const full = join(videosDir, entry.name)
      removedBytes += statSync(full).size
      rmSync(full, { force: true })
      removedCount += 1
    }
  }

  console.log(
    `\n[lean] 已移除 ${removedCount} 个离线 GIF 动图，释放 ${formatMB(removedBytes)}（将由 VITE_MEDIA_CDN 按需加载）。`
  )
  const after = printReport('Android Assets 体积分析（瘦身后）', ANDROID_PUBLIC_DIR)
  console.log(`\n净缩减: ${formatMB(before.bytes - after.bytes)} -> 最终 assets 体积 ${formatMB(after.bytes)}`)
}

main()
