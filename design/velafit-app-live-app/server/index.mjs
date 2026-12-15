/**
 * VelaFit 云端服务端统一入口（零第三方 npm 依赖，纯 Node.js 22 内置模块）。
 *
 * 路由总览：
 *   GET  /api/health               服务健康、模型配置、食物库/动作库状态
 *   GET  /api/foods?q=...&limit=24 权威 1,780 条食物成分库检索
 *   POST /api/uploads/sign         签发 GCS V4 直传 URL（无桶时降级为本机直传）
 *   PUT  /api/uploads/local/:id    本地开发无桶直传写入槽位
 *   GET  /api/uploads/local/:id    本地开发无桶直传预览读取
 *   POST /api/recognize            食物识别（支持 gcsUri / local:// / image dataURL / note + 低置信度级联升级）
 *   POST /api/agent/chat           VelaFit AI 吃+练双域教练（确定性 Tool-Calling + 本地规则兜底）
 *   GET  /api/sync?uid=...         拉取用户云端同步状态（Firestore / 本地 JSON）
 *   PUT  /api/sync                 写入用户云端同步状态
 *
 * 铁律：热量（kcal）与宏量营养素一律由本地 1,780 条 foods.json 确定性计算，绝不采信模型心算值。
 */
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { runVelaFitAgent } from './agent.mjs'
import {
  getLocalUpload,
  MAX_UPLOAD_BYTES,
  putLocalUpload,
  signUpload
} from './gcs.mjs'
import { EXERCISE_COUNT, EXERCISE_DB_LOADED, FOOD_COUNT, searchFoodDb } from './lib.mjs'
import { config, recognizeWithCascade } from './providers.mjs'
import { getUserSyncState, isFirestoreEnabled, putUserSyncState } from './syncStore.mjs'

const HOST = process.env.HOST ?? '0.0.0.0'
// Legacy Node server. FastAPI owns 8787 (Vite proxy / Cloud Run default); keep
// the legacy server on 8788 unless explicitly overridden.
const PORT = Number(process.env.PORT ?? 8788)
const MAX_JSON_BODY = 10 * 1024 * 1024 // 10 MB（兼容 base64 图片兜底）
const cache = new Map() // sha256(gcsUri|image + note) -> result，重复识别不再计费
const rate = new Map() // ip -> { count, resetAt }

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, PUT, OPTIONS'
}

function sendJson(res, code, data) {
  const body = JSON.stringify(data)
  res.writeHead(code, {
    ...CORS_HEADERS,
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
  })
  res.end(body)
}

function readRawBuffer(req, maxBytes = MAX_JSON_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > maxBytes) {
        reject(new Error(`请求体过大（上限 ${Math.round(maxBytes / 1024 / 1024)} MB）`))
        req.destroy()
      } else {
        chunks.push(chunk)
      }
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

async function readJsonBody(req, maxBytes = MAX_JSON_BODY) {
  const buf = await readRawBuffer(req, maxBytes)
  const raw = buf.toString('utf8').trim()
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    throw new Error('请求体不是合法 JSON')
  }
}

/** 简单内存限流：每 IP 每分钟 40 次（仅作用于 AI 识别与 Agent 路由） */
function isRateLimited(ip, limit = 40) {
  const now = Date.now()
  const slot = rate.get(ip) ?? { count: 0, resetAt: now + 60_000 }
  if (now > slot.resetAt) {
    slot.count = 0
    slot.resetAt = now + 60_000
  }
  slot.count++
  rate.set(ip, slot)
  return slot.count > limit
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for']
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim()
  }
  return req.socket.remoteAddress ?? 'unknown'
}

function getRequestOrigin(req) {
  const proto =
    (typeof req.headers['x-forwarded-proto'] === 'string' && req.headers['x-forwarded-proto'].split(',')[0].trim()) ||
    'http'
  const host = req.headers['x-forwarded-host'] || req.headers.host || `127.0.0.1:${PORT}`
  return `${proto}://${host}`
}

async function handleRecognize({ gcsUri = '', image = '', mimeType = '', note = '', meal = null } = {}) {
  const cleanGcsUri = String(gcsUri || '').trim()
  const cleanImage = String(image || '').trim()
  const cleanNote = String(note || '').trim()

  if (!cleanGcsUri && !cleanImage && !cleanNote) {
    throw new Error('图片（gcsUri/image）和文字描述（note）至少提供一个')
  }

  const cacheKey = createHash('sha256')
    .update(cleanGcsUri)
    .update('\0')
    .update(cleanImage)
    .update('\0')
    .update(cleanNote)
    .digest('hex')

  const hit = cache.get(cacheKey)
  if (hit) {
    return { ...hit, meal: meal ?? hit.meal, cached: true }
  }

  const t0 = Date.now()
  const out = await recognizeWithCascade({
    gcsUri: cleanGcsUri,
    image: cleanImage,
    mimeType: String(mimeType || '').trim(),
    note: cleanNote
  })

  const result = {
    ok: true,
    meal: meal ?? null,
    dish: out.dish,
    provider: out.provider,
    model: out.model,
    ...(out.primaryModel ? { primaryModel: out.primaryModel } : {}),
    escalated: Boolean(out.escalated),
    ...(cleanGcsUri ? { gcsUri: cleanGcsUri } : {}),
    items: out.items,
    totals: out.totals,
    unmatched: out.unmatched,
    cost: out.cost,
    elapsedMs: Date.now() - t0
  }

  cache.set(cacheKey, result)
  if (cache.size > 500) cache.delete(cache.keys().next().value)

  console.log(
    `[recognize] provider=${result.provider} model=${result.model}` +
      `${result.escalated ? ' (escalated)' : ''} items=${result.items.length} ` +
      `kcal=${result.totals.kcal} ${result.elapsedMs}ms $${Number(result.cost?.usd ?? 0).toFixed(6)}`
  )
  return result
}

const server = createServer(async (req, res) => {
  const origin = getRequestOrigin(req)
  const url = new URL(req.url || '/', origin)
  const { pathname } = url
  const method = req.method || 'GET'

  if (method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS)
    return res.end()
  }

  try {
    // 1. 健康检查
    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        service: 'velafit-api',
        provider: config.provider,
        model: config.provider === 'mock' ? 'mock' : config.model,
        escalateModel: config.escalateModel || null,
        agentModel: config.agentModel,
        cascadeEnabled: config.cascadeEnabled,
        hasKey: Boolean(config.apiKey),
        gcpProject: config.vertexProject || null,
        uploadMode: (process.env.USER_MEDIA_BUCKET || '').trim() ? 'gcs' : 'local',
        syncMode: isFirestoreEnabled() ? 'firestore' : 'local',
        foodDb: FOOD_COUNT > 0,
        foodCount: FOOD_COUNT,
        exerciseDb: EXERCISE_DB_LOADED,
        exerciseCount: EXERCISE_COUNT,
        cacheSize: cache.size
      })
    }

    // 2. 权威食物库检索
    if (pathname === '/api/foods' && method === 'GET') {
      const q = url.searchParams.get('q') ?? ''
      const limit = Number(url.searchParams.get('limit') ?? 24)
      const items = searchFoodDb(q, limit)
      return sendJson(res, 200, {
        ok: true,
        query: q,
        total: FOOD_COUNT,
        count: items.length,
        items
      })
    }

    // 3. 签发图片直传 URL（GCS V4 或本机直传兜底）
    if (pathname === '/api/uploads/sign' && method === 'POST') {
      const body = await readJsonBody(req, 64 * 1024)
      const signed = await signUpload({
        uid: body.uid ?? url.searchParams.get('uid') ?? 'anon',
        contentType: body.contentType ?? 'image/jpeg',
        size: Number(body.size ?? 0),
        originBase: origin
      })
      return sendJson(res, 200, signed)
    }

    // 4. 本机无桶直传写入 / 读取
    const localUploadMatch = /^\/api\/uploads\/local\/([a-zA-Z0-9_-]+)$/.exec(pathname)
    if (localUploadMatch) {
      const uploadId = localUploadMatch[1]
      if (method === 'PUT') {
        const buf = await readRawBuffer(req, MAX_UPLOAD_BYTES)
        const saved = putLocalUpload(uploadId, buf, req.headers['content-type'] || '')
        return sendJson(res, 200, saved)
      }
      if (method === 'GET') {
        const rec = getLocalUpload(uploadId)
        if (!rec) {
          return sendJson(res, 404, { ok: false, error: '本地上传文件不存在或已过期' })
        }
        res.writeHead(200, {
          ...CORS_HEADERS,
          'content-type': rec.contentType,
          'content-length': String(rec.size),
          'cache-control': 'private, max-age=600'
        })
        return res.end(rec.buffer)
      }
    }

    // 5. 多模态食物识别 + 低置信度自动级联升级
    if (pathname === '/api/recognize' && method === 'POST') {
      const ip = getClientIp(req)
      if (isRateLimited(ip)) {
        return sendJson(res, 429, { ok: false, error: '请求太频繁，请稍后再试' })
      }
      const body = await readJsonBody(req, MAX_JSON_BODY)
      const result = await handleRecognize(body)
      return sendJson(res, 200, result)
    }

    // 6. VelaFit Coach AI Agent 对话与课表生成
    if (pathname === '/api/agent/chat' && method === 'POST') {
      const ip = getClientIp(req)
      if (isRateLimited(ip)) {
        return sendJson(res, 429, { ok: false, error: '对话太频繁，请稍后再试' })
      }
      const body = await readJsonBody(req, 2 * 1024 * 1024)
      const t0 = Date.now()
      const result = await runVelaFitAgent({
        prompt: body.prompt ?? '',
        mode: body.mode ?? 'chat',
        context: body.context ?? {}
      })
      return sendJson(res, 200, {
        ...result,
        elapsedMs: Date.now() - t0
      })
    }

    // 7. 用户状态云端同步（Firestore / 本地 JSON）
    if (pathname === '/api/sync') {
      if (method === 'GET') {
        const uid = url.searchParams.get('uid') || req.headers['x-velafit-uid'] || 'default'
        const data = await getUserSyncState(String(uid))
        return sendJson(res, 200, data)
      }
      if (method === 'PUT') {
        const body = await readJsonBody(req, 5 * 1024 * 1024)
        const uid = body.uid || url.searchParams.get('uid') || req.headers['x-velafit-uid'] || 'default'
        const state = body.state !== undefined ? body.state : body
        const saved = await putUserSyncState(String(uid), state)
        return sendJson(res, 200, saved)
      }
    }

    return sendJson(res, 404, { ok: false, error: `not found: ${method} ${pathname}` })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`[api] ${method} ${pathname} 失败:`, msg)
    const status = /过大|超出限制|不是合法 JSON|至少提供|不支持|非空/.test(msg) ? 400 : 500
    return sendJson(res, status, { ok: false, error: msg })
  }
})

server.listen(PORT, HOST, () => {
  console.log(`VelaFit API listening on http://${HOST}:${PORT}`)
  console.log(
    `provider=${config.provider} model=${config.provider === 'mock' ? 'mock' : config.model} ` +
      `escalate=${config.escalateModel || 'off'} foods=${FOOD_COUNT} exercises=${EXERCISE_COUNT} ` +
      `upload=${(process.env.USER_MEDIA_BUCKET || '').trim() ? 'gcs' : 'local'} ` +
      `sync=${isFirestoreEnabled() ? 'firestore' : 'local'}`
  )
})
