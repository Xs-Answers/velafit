/**
 * 食物识别 API：一张照片 → 结构化营养结果。
 *
 *   npm run dev:api          （默认 http://127.0.0.1:8787）
 *   GET  /api/health         当前 provider / model / 食物库条数
 *   POST /api/recognize      { image: "data:image/jpeg;base64,...", note?: string, meal?: string }
 *
 * 链路：图片 → 多模态大模型（只出「是什么 + 多少克」）→ 本地食物库对齐 → 本地算热量 → 返回。
 * 热量永不由模型给，模型报的 kcal 不采信。
 */
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { config, estimateCost, recognizeWith } from './providers.mjs'
import { parseModelJson, summarize, toItem } from './lib.mjs'

const PORT = Number(process.env.PORT ?? 8787)
const MAX_BODY = 8 * 1024 * 1024 // 8 MB：手机直出图够用
const cache = new Map() // sha256(image+note) → result，重复照片不再计费
const rate = new Map() // ip → { count, resetAt }

const json = (res, code, data) => {
  const body = JSON.stringify(data)
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'POST, GET, OPTIONS',
    'cache-control': 'no-store'
  })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(new Error('图片太大（上限 8 MB）'))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/** 简单限流：每 IP 每分钟 20 次 */
function limited(ip) {
  const now = Date.now()
  const slot = rate.get(ip) ?? { count: 0, resetAt: now + 60_000 }
  if (now > slot.resetAt) {
    slot.count = 0
    slot.resetAt = now + 60_000
  }
  slot.count++
  rate.set(ip, slot)
  return slot.count > 20
}

async function recognize({ image, note, meal }) {
  if (image && !image.startsWith('data:image/')) throw new Error('image 需要是 data:image/... 的 base64')
  if (!image && !note) throw new Error('图片和描述至少给一个')
  const key = createHash('sha256').update(image ?? '').update(note ?? '').digest('hex')
  const hit = cache.get(key)
  if (hit) return { ...hit, cached: true }

  const t0 = Date.now()
  const { text, usage, provider } = await recognizeWith(image, note)
  const parsed = parseModelJson(text)
  const items = (parsed.items ?? []).slice(0, 6).map(toItem)
  const result = {
    ok: true,
    meal: meal ?? null,
    dish: parsed.dish ?? '',
    provider,
    model: config.provider === 'mock' ? 'mock' : config.model,
    items,
    totals: summarize(items),
    unmatched: items.filter((i) => !i.matched).map((i) => i.name),
    cost: estimateCost(config.provider === 'mock' ? 'mock' : config.model, usage),
    elapsedMs: Date.now() - t0
  }
  cache.set(key, result)
  if (cache.size > 500) cache.delete(cache.keys().next().value)
  console.log(
    `[recognize] ${result.model} ${result.items.length} 项 ${result.totals.kcal} kcal ` +
      `${result.elapsedMs}ms $${result.cost.usd.toFixed(6)}`
  )
  return result
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)

  if (req.method === 'OPTIONS') return json(res, 204, {})
  if (url.pathname === '/api/health') {
    const foods = (await import('./lib.mjs')).matchFood('米饭')
    return json(res, 200, {
      ok: true,
      provider: config.provider,
      model: config.provider === 'mock' ? 'mock' : config.model,
      hasKey: Boolean(config.apiKey),
      foodDb: Boolean(foods),
      cacheSize: cache.size
    })
  }
  if (url.pathname !== '/api/recognize' || req.method !== 'POST') {
    return json(res, 404, { ok: false, error: 'not found' })
  }

  const ip = req.socket.remoteAddress ?? 'unknown'
  if (limited(ip)) return json(res, 429, { ok: false, error: '太频繁了，歇一分钟再试' })

  try {
    const body = JSON.parse(await readBody(req))
    const result = await recognize(body)
    json(res, 200, result)
  } catch (e) {
    console.error('[recognize] 失败:', e.message)
    json(res, 500, { ok: false, error: e.message })
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`食物识别 API → http://127.0.0.1:${PORT}`)
  console.log(`provider=${config.provider} model=${config.provider === 'mock' ? 'mock（未配 key，返回示例数据）' : config.model}`)
})
