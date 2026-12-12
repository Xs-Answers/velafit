/**
 * Google Cloud 零依赖鉴权 + Cloud Storage V4 签名直传 + 本地开发无桶直传兜底。
 *
 * 支持两种 GCP 生产凭据（纯 Node.js 内置 node:crypto + fetch）：
 *   1. GOOGLE_APPLICATION_CREDENTIALS（或 GOOGLE_SERVICE_ACCOUNT_JSON）：
 *      使用 RSA-SHA256 本地签发 JWT 换取 OAuth2 Access Token，并本地直接完成 GCS V4 URL 签名（0 网络开销）。
 *   2. Cloud Run / GCE Metadata Server（ADC）：
 *      自动访问 http://metadata.google.internal 获取实例服务账号邮箱与 Access Token，
 *      并通过 IAM Credentials `signBlob` REST API 完成 GCS V4 URL 签名。
 *
 * 本地开发未配置 USER_MEDIA_BUCKET 时：
 *   自动降级为 `mode: 'local'`，返回本机 `PUT /api/uploads/local/:id` 直传地址与 `local://<id>` URI，
 *   让本地无需 GCP 账号也能 100% 跑通「申请签名 → PUT 二进制图片 → 传 URI 识别」生产级链路。
 */
import { createHash, createSign, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

const METADATA_BASE = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default'
const METADATA_HEADERS = { 'Metadata-Flavor': 'Google' }
const GCP_SCOPE = 'https://www.googleapis.com/auth/cloud-platform'

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024 // 8 MB
const LOCAL_TTL_MS = 30 * 60 * 1000 // 本地临时上传保留 30 分钟
const MAX_LOCAL_ITEMS = 64

const ALLOWED_MIMES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/webp', 'webp'],
  ['image/png', 'png'],
  ['image/gif', 'gif'],
  ['image/heic', 'heic']
])

/** 内存态本地直传存储：id -> { id, uid, contentType, ext, objectPath, buffer, size, createdAt, expiresAt } */
const localUploads = new Map()

function cleanupExpiredLocalUploads() {
  const now = Date.now()
  for (const [id, item] of localUploads.entries()) {
    if (now > item.expiresAt) localUploads.delete(id)
  }
  while (localUploads.size > MAX_LOCAL_ITEMS) {
    const oldestKey = localUploads.keys().next().value
    if (!oldestKey) break
    localUploads.delete(oldestKey)
  }
}

const base64UrlEncode = (input) =>
  Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')

let cachedSaKey = undefined
function loadServiceAccountKey() {
  if (cachedSaKey !== undefined) return cachedSaKey
  try {
    if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
      cachedSaKey = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON)
      return cachedSaKey
    }
    const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS
    if (credPath && existsSync(credPath)) {
      const parsed = JSON.parse(readFileSync(credPath, 'utf8'))
      if (parsed.client_email && parsed.private_key) {
        cachedSaKey = parsed
        return cachedSaKey
      }
    }
  } catch (err) {
    console.warn('[gcp-auth] 解析服务账号 JSON 失败:', err.message)
  }
  cachedSaKey = null
  return null
}

let tokenCache = { accessToken: '', expiresAt: 0 }
let metadataEmailCache = ''

/**
 * 判断当前环境是否具备 GCP 凭据（服务账号 JSON 或 Cloud Run 环境）
 */
export function hasGcpCredentialsHint() {
  if (loadServiceAccountKey()) return true
  if (process.env.K_SERVICE || process.env.CLOUD_RUN_JOB || process.env.GAE_SERVICE) return true
  if (process.env.GCP_ACCESS_TOKEN) return true
  return false
}

/**
 * 获取 Google Cloud OAuth2 Access Token（带内存缓存，过期前 120 秒自动刷新）
 */
export async function getGcpAccessToken() {
  if (process.env.GCP_ACCESS_TOKEN) return process.env.GCP_ACCESS_TOKEN

  const now = Date.now()
  if (tokenCache.accessToken && now < tokenCache.expiresAt - 120_000) {
    return tokenCache.accessToken
  }

  const sa = loadServiceAccountKey()
  if (sa) {
    const iat = Math.floor(now / 1000)
    const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token'
    const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
    const payload = base64UrlEncode(
      JSON.stringify({
        iss: sa.client_email,
        sub: sa.client_email,
        aud: tokenUri,
        scope: GCP_SCOPE,
        iat,
        exp: iat + 3600
      })
    )
    const unsigned = `${header}.${payload}`
    const signer = createSign('RSA-SHA256')
    signer.update(unsigned)
    const signature = base64UrlEncode(signer.sign(sa.private_key))
    const assertion = `${unsigned}.${signature}`

    const res = await fetch(tokenUri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion
      }),
      signal: AbortSignal.timeout(8000)
    })
    if (!res.ok) {
      throw new Error(`服务账号换取 GCP Token 失败 (${res.status}): ${(await res.text()).slice(0, 240)}`)
    }
    const data = await res.json()
    tokenCache = {
      accessToken: data.access_token,
      expiresAt: now + Number(data.expires_in || 3600) * 1000
    }
    return tokenCache.accessToken
  }

  // Cloud Run / Compute Engine 内置 Metadata Server ADC
  const res = await fetch(`${METADATA_BASE}/token`, {
    headers: METADATA_HEADERS,
    signal: AbortSignal.timeout(3500)
  })
  if (!res.ok) {
    throw new Error(`Metadata Server 获取 Token 失败 (${res.status})，请检查 GOOGLE_APPLICATION_CREDENTIALS 或 Cloud Run 服务账号配置`)
  }
  const data = await res.json()
  tokenCache = {
    accessToken: data.access_token,
    expiresAt: now + Number(data.expires_in || 3000) * 1000
  }
  return tokenCache.accessToken
}

async function getServiceAccountEmail() {
  const sa = loadServiceAccountKey()
  if (sa?.client_email) return sa.client_email
  if (process.env.GCP_SERVICE_ACCOUNT_EMAIL) return process.env.GCP_SERVICE_ACCOUNT_EMAIL
  if (metadataEmailCache) return metadataEmailCache

  const res = await fetch(`${METADATA_BASE}/email`, {
    headers: METADATA_HEADERS,
    signal: AbortSignal.timeout(3500)
  })
  if (!res.ok) {
    throw new Error(`无法从 Metadata Server 获取服务账号邮箱 (${res.status})`)
  }
  metadataEmailCache = (await res.text()).trim()
  return metadataEmailCache
}

/**
 * 使用本地私钥或 Cloud IAM `signBlob` API 对字符串做 RSA-SHA256 签名并返回十六进制编码
 */
async function signStringHex(stringToSign) {
  const sa = loadServiceAccountKey()
  if (sa?.private_key) {
    const signer = createSign('RSA-SHA256')
    signer.update(stringToSign, 'utf8')
    return signer.sign(sa.private_key, 'hex')
  }

  const [accessToken, clientEmail] = await Promise.all([getGcpAccessToken(), getServiceAccountEmail()])
  const url = `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(clientEmail)}:signBlob`
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      payload: Buffer.from(stringToSign, 'utf8').toString('base64')
    }),
    signal: AbortSignal.timeout(6000)
  })
  if (!res.ok) {
    throw new Error(
      `IAM signBlob 签名失败 (${res.status})，请确认服务账号已授予 roles/iam.serviceAccountTokenCreator: ${(await res.text()).slice(0, 240)}`
    )
  }
  const data = await res.json()
  return Buffer.from(data.signedBlob, 'base64').toString('hex')
}

const rfc3986 = (str) =>
  encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

function formatIsoBasic(date = new Date()) {
  const iso = date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
  return { timestamp: iso, datestamp: iso.slice(0, 8) }
}

/**
 * 纯原生生成 Google Cloud Storage V4 Signed URL（PUT 直传 / GET 预览）
 */
export async function createGcsV4SignedUrl({
  bucket,
  objectPath,
  method = 'PUT',
  contentType = '',
  expiresInSec = 300
}) {
  const clientEmail = await getServiceAccountEmail()
  const { timestamp, datestamp } = formatIsoBasic(new Date())
  const host = 'storage.googleapis.com'
  const encodedObject = objectPath
    .split('/')
    .map((seg) => rfc3986(seg))
    .join('/')
  const canonicalUri = `/${rfc3986(bucket)}/${encodedObject}`
  const credentialScope = `${datestamp}/auto/storage/goog4_request`

  const headersToSign = { host }
  if (method === 'PUT' && contentType) {
    headersToSign['content-type'] = contentType
  }
  const sortedHeaderKeys = Object.keys(headersToSign).sort()
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headersToSign[k].trim()}\n`).join('')
  const signedHeaders = sortedHeaderKeys.join(';')

  const queryParams = {
    'X-Goog-Algorithm': 'GOOG4-RSA-SHA256',
    'X-Goog-Credential': `${clientEmail}/${credentialScope}`,
    'X-Goog-Date': timestamp,
    'X-Goog-Expires': String(expiresInSec),
    'X-Goog-SignedHeaders': signedHeaders
  }
  const canonicalQuery = Object.keys(queryParams)
    .sort()
    .map((k) => `${rfc3986(k)}=${rfc3986(queryParams[k])}`)
    .join('&')

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD'
  ].join('\n')

  const hashedRequest = createHash('sha256').update(canonicalRequest, 'utf8').digest('hex')
  const stringToSign = ['GOOG4-RSA-SHA256', timestamp, credentialScope, hashedRequest].join('\n')
  const signature = await signStringHex(stringToSign)

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Goog-Signature=${signature}`
}

const sanitizeUid = (uid = 'anon') =>
  String(uid || 'anon')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64) || 'anon'

/**
 * POST /api/uploads/sign 核心实现：
 * - 配置了 USER_MEDIA_BUCKET 时签发真实 GCS V4 PUT URL；
 * - 未配置时优雅降级为本机内存直传 URL（local://<id>）。
 */
export async function signUpload({ uid = 'anon', contentType = 'image/jpeg', size = 0, originBase = 'http://127.0.0.1:8787' }) {
  const mime = String(contentType || 'image/jpeg').toLowerCase().split(';')[0].trim()
  const ext = ALLOWED_MIMES.get(mime)
  if (!ext) {
    throw new Error(`不支持的图片格式: ${mime}（仅支持 JPEG / WebP / PNG / GIF / HEIC）`)
  }
  if (size && Number(size) > MAX_UPLOAD_BYTES) {
    throw new Error(`图片大小超出限制（最大 ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB）`)
  }

  const safeUid = sanitizeUid(uid)
  const ym = new Date().toISOString().slice(0, 7)
  const id = randomUUID()
  const objectPath = `u/${safeUid}/meals/${ym}/${id}.${ext}`
  const bucket = (process.env.USER_MEDIA_BUCKET || '').trim()

  if (bucket) {
    const [uploadUrl, readUrl] = await Promise.all([
      createGcsV4SignedUrl({
        bucket,
        objectPath,
        method: 'PUT',
        contentType: mime,
        expiresInSec: 300
      }),
      createGcsV4SignedUrl({
        bucket,
        objectPath,
        method: 'GET',
        expiresInSec: 3600
      })
    ])
    return {
      ok: true,
      mode: 'gcs',
      uploadUrl,
      readUrl,
      gcsUri: `gs://${bucket}/${objectPath}`,
      objectPath,
      expiresInSec: 300
    }
  }

  // 本地开发无桶兜底：签发本机直传槽位
  cleanupExpiredLocalUploads()
  const now = Date.now()
  const localUrl = `${originBase.replace(/\/$/, '')}/api/uploads/local/${id}`
  localUploads.set(id, {
    id,
    uid: safeUid,
    contentType: mime,
    ext,
    objectPath: `local/${id}.${ext}`,
    buffer: null,
    size: 0,
    createdAt: now,
    expiresAt: now + LOCAL_TTL_MS
  })

  return {
    ok: true,
    mode: 'local',
    uploadUrl: localUrl,
    readUrl: localUrl,
    gcsUri: `local://${id}`,
    objectPath: `local/${id}.${ext}`,
    expiresInSec: 300
  }
}

export function putLocalUpload(id, buffer, contentType = '') {
  cleanupExpiredLocalUploads()
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('上传图片内容为空')
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('上传图片超过 8 MB 上限')
  }
  const existing = localUploads.get(id)
  const mime = (contentType || existing?.contentType || 'image/jpeg').split(';')[0].trim()
  const now = Date.now()
  const record = {
    id,
    uid: existing?.uid ?? 'anon',
    contentType: ALLOWED_MIMES.has(mime) ? mime : 'image/jpeg',
    ext: ALLOWED_MIMES.get(mime) ?? 'jpg',
    objectPath: existing?.objectPath ?? `local/${id}.jpg`,
    buffer,
    size: buffer.length,
    createdAt: existing?.createdAt ?? now,
    expiresAt: now + LOCAL_TTL_MS
  }
  localUploads.set(id, record)
  return { ok: true, id, gcsUri: `local://${id}`, size: record.size, contentType: record.contentType }
}

export function getLocalUpload(id) {
  cleanupExpiredLocalUploads()
  const item = localUploads.get(id)
  if (!item || !item.buffer) return null
  return item
}

function parseGcsUri(gcsUri = '') {
  const m = /^gs:\/\/([^/]+)\/(.+)$/.exec(gcsUri)
  if (!m) throw new Error(`非法 gs:// 地址: ${gcsUri}`)
  return { bucket: m[1], objectPath: m[2] }
}

/**
 * 将客户端传入的 `{ gcsUri, image, mimeType }` 统一解析为多模态大模型可直接消费的载荷：
 * - Vertex AI + `gs://...` → `{ kind: 'gcs', gcsUri, mimeType }`（GCP 骨干网零流量直读！）
 * - `local://<id>` → 从内存临时槽取出 Buffer 转 `{ kind: 'inline', mimeType, base64, dataUrl }`
 * - `data:image/...;base64,...` → `{ kind: 'inline', mimeType, base64, dataUrl }`
 * - 非 Vertex Provider 但收到 `gs://...` → 自动调 GCS JSON API 下载转 base64
 */
export async function resolveMediaInput({ gcsUri = '', image = '', mimeType = '', preferGcsDirect = false }) {
  if (gcsUri) {
    if (gcsUri.startsWith('local://')) {
      const id = gcsUri.slice('local://'.length).trim()
      const rec = getLocalUpload(id)
      if (!rec) {
        throw new Error(`本地直传图片不存在或已过期: ${gcsUri}`)
      }
      const b64 = rec.buffer.toString('base64')
      return {
        kind: 'inline',
        mimeType: rec.contentType,
        base64: b64,
        dataUrl: `data:${rec.contentType};base64,${b64}`,
        gcsUri
      }
    }

    if (gcsUri.startsWith('gs://')) {
      const inferredMime =
        mimeType ||
        (gcsUri.endsWith('.png')
          ? 'image/png'
          : gcsUri.endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg')
      if (preferGcsDirect) {
        return { kind: 'gcs', gcsUri, mimeType: inferredMime }
      }
      // 非 Vertex 模式（如 OpenAI / Gemini API Key）收到 gs:// 时，用服务账号下载为 inline base64
      const { bucket, objectPath } = parseGcsUri(gcsUri)
      const token = await getGcpAccessToken()
      const dlUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectPath)}?alt=media`
      const res = await fetch(dlUrl, {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(12000)
      })
      if (!res.ok) throw new Error(`从 GCS 读取图片失败 (${res.status})`)
      const actualMime = res.headers.get('content-type') || inferredMime
      const buf = Buffer.from(await res.arrayBuffer())
      const b64 = buf.toString('base64')
      return {
        kind: 'inline',
        mimeType: actualMime,
        base64: b64,
        dataUrl: `data:${actualMime};base64,${b64}`,
        gcsUri
      }
    }

    throw new Error(`不支持的媒体 URI 协议: ${gcsUri}`)
  }

  if (image) {
    if (!image.startsWith('data:image/')) {
      throw new Error('image 需要是 data:image/...;base64,... 格式，或使用 gcsUri')
    }
    const commaIdx = image.indexOf(',')
    if (commaIdx < 0) throw new Error('无效的 data URL 图片编码')
    const meta = image.slice(0, commaIdx)
    const semiIdx = meta.indexOf(';')
    const mime = semiIdx > 5 ? meta.slice(5, semiIdx) : 'image/jpeg'
    const b64 = image.slice(commaIdx + 1)
    return {
      kind: 'inline',
      mimeType: mime,
      base64: b64,
      dataUrl: image
    }
  }

  return { kind: 'none' }
}
