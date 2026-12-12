/**
 * 用户全量状态云端同步存储（饮食记录 / 训练日志 / 计划课表 / 身体指标）。
 *
 * 双模自动切换（零第三方 npm 依赖）：
 *   1. Cloud Firestore 模式（GOOGLE_CLOUD_PROJECT 已配置且 FIRESTORE_ENABLED=true）：
 *      通过 Google Cloud Firestore v1 REST API 读写 `users/{uid}` 文档。
 *   2. 本地持久化模式（默认本机开发）：
 *      原子读写 `server/.data/users.json`（已加入 .dockerignore，不进容器镜像）。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getGcpAccessToken } from './gcs.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = join(HERE, '.data')
const LOCAL_DB_FILE = join(DATA_DIR, 'users.json')

export function isFirestoreEnabled() {
  return Boolean(
    (process.env.GOOGLE_CLOUD_PROJECT || '').trim() &&
      String(process.env.FIRESTORE_ENABLED || '').toLowerCase() === 'true'
  )
}

export function sanitizeSyncUid(uid = '') {
  const cleaned = String(uid || 'default')
    .trim()
    .replace(/[^a-zA-Z0-9_.-]/g, '_')
    .slice(0, 64)
  return cleaned || 'default'
}

function buildFirestoreDocUrl(uid) {
  const project = (process.env.GOOGLE_CLOUD_PROJECT || '').trim()
  const dbId = (process.env.FIRESTORE_DATABASE_ID || '(default)').trim()
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(project)}/databases/${encodeURIComponent(dbId)}/documents/users/${encodeURIComponent(uid)}`
}

function readLocalUsersMap() {
  try {
    if (!existsSync(LOCAL_DB_FILE)) return {}
    return JSON.parse(readFileSync(LOCAL_DB_FILE, 'utf8')) || {}
  } catch {
    return {}
  }
}

function writeLocalUsersMap(map) {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true })
  }
  const tmpFile = `${LOCAL_DB_FILE}.${process.pid}.tmp`
  writeFileSync(tmpFile, JSON.stringify(map, null, 2), 'utf8')
  renameSync(tmpFile, LOCAL_DB_FILE)
}

/**
 * GET /api/sync?uid=...
 */
export async function getUserSyncState(rawUid = 'default') {
  const uid = sanitizeSyncUid(rawUid)

  if (isFirestoreEnabled()) {
    const token = await getGcpAccessToken()
    const res = await fetch(buildFirestoreDocUrl(uid), {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000)
    })
    if (res.status === 404) {
      return { ok: true, mode: 'firestore', uid, found: false, state: null, updatedAt: null }
    }
    if (!res.ok) {
      throw new Error(`Firestore 读取失败 (${res.status}): ${(await res.text()).slice(0, 240)}`)
    }
    const doc = await res.json()
    const rawJson = doc.fields?.stateJson?.stringValue
    const updatedAt = doc.fields?.updatedAt?.timestampValue || doc.updateTime || null
    let state = null
    if (rawJson) {
      try {
        state = JSON.parse(rawJson)
      } catch {
        state = null
      }
    }
    return {
      ok: true,
      mode: 'firestore',
      uid,
      found: state !== null,
      state,
      updatedAt
    }
  }

  const all = readLocalUsersMap()
  const record = all[uid]
  if (!record) {
    return { ok: true, mode: 'local', uid, found: false, state: null, updatedAt: null }
  }
  return {
    ok: true,
    mode: 'local',
    uid,
    found: true,
    state: record.state ?? null,
    updatedAt: record.updatedAt ?? null
  }
}

/**
 * PUT /api/sync  { uid, state }
 */
export async function putUserSyncState(rawUid = 'default', state = {}) {
  const uid = sanitizeSyncUid(rawUid)
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    throw new Error('state 必须是非空 JSON 对象')
  }
  const serialized = JSON.stringify(state)
  if (serialized.length > 4 * 1024 * 1024) {
    throw new Error('同步状态体积超过 4 MB 上限，请勿将未压缩原图直接放入同步状态')
  }
  const updatedAt = new Date().toISOString()

  if (isFirestoreEnabled()) {
    const token = await getGcpAccessToken()
    const fields = {
      uid: { stringValue: uid },
      updatedAt: { timestampValue: updatedAt },
      selectedDate: { stringValue: String(state.selectedDate || '') },
      profileName: { stringValue: String(state.profile?.name || '') },
      stateJson: { stringValue: serialized }
    }
    const res = await fetch(buildFirestoreDocUrl(uid), {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ fields }),
      signal: AbortSignal.timeout(10000)
    })
    if (!res.ok) {
      throw new Error(`Firestore 写入失败 (${res.status}): ${(await res.text()).slice(0, 240)}`)
    }
    return { ok: true, mode: 'firestore', uid, updatedAt, bytes: Buffer.byteLength(serialized, 'utf8') }
  }

  const all = readLocalUsersMap()
  all[uid] = { updatedAt, state }
  writeLocalUsersMap(all)
  return { ok: true, mode: 'local', uid, updatedAt, bytes: Buffer.byteLength(serialized, 'utf8') }
}
