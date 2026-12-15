import type { AgentActionCard } from './api'

export type AgentChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  image?: string
  actions?: AgentActionCard[]
  toolCalls?: { name: string; ok: boolean }[]
  provider?: string
  model?: string
  latencyMs?: number
}

export type LocalAgentSession = {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  messages: AgentChatMessage[]
}

const STORAGE_KEY = 'velafit_agent_local_history_v1'
const MAX_SESSIONS = 16
const MAX_MESSAGES_PER_SESSION = 80
const MAX_INLINE_IMAGE_CHARS = 24_000

type HistoryStore = Record<string, LocalAgentSession[]>

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
  } catch {
    return false
  }
}

function normalizeMessage(raw: unknown): AgentChatMessage | null {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as Partial<AgentChatMessage>
  if (typeof m.id !== 'string' || (m.role !== 'user' && m.role !== 'assistant')) return null
  if (typeof m.content !== 'string') return null
  const message: AgentChatMessage = { id: m.id, role: m.role, content: m.content }
  if (typeof m.image === 'string') message.image = m.image
  if (Array.isArray(m.actions)) message.actions = m.actions as AgentActionCard[]
  if (Array.isArray(m.toolCalls)) {
    message.toolCalls = m.toolCalls
      .filter((t): t is { name: string; ok: boolean } => Boolean(t) && typeof t === 'object')
      .map((t) => ({ name: String(t.name ?? ''), ok: Boolean(t.ok) }))
      .filter((t) => t.name.length > 0)
  }
  if (typeof m.provider === 'string') message.provider = m.provider
  if (typeof m.model === 'string') message.model = m.model
  if (typeof m.latencyMs === 'number' && Number.isFinite(m.latencyMs)) message.latencyMs = m.latencyMs
  return message
}

function normalizeSession(raw: unknown): LocalAgentSession | null {
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Partial<LocalAgentSession>
  if (typeof s.id !== 'string' || typeof s.title !== 'string') return null
  if (typeof s.createdAt !== 'string' || typeof s.updatedAt !== 'string') return null
  if (!Array.isArray(s.messages)) return null
  const messages = s.messages.map(normalizeMessage).filter((m): m is AgentChatMessage => m !== null)
  return { id: s.id, title: s.title, createdAt: s.createdAt, updatedAt: s.updatedAt, messages }
}

function readStore(): HistoryStore {
  if (!hasLocalStorage()) return {}
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: HistoryStore = {}
    for (const [ownerId, sessions] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(sessions)) continue
      out[ownerId] = sessions
        .map(normalizeSession)
        .filter((s): s is LocalAgentSession => s !== null)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    }
    return out
  } catch {
    return {}
  }
}

function writeStore(store: HistoryStore): boolean {
  if (!hasLocalStorage()) return false
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
    return true
  } catch {
    return false
  }
}

function compactSession(session: LocalAgentSession): LocalAgentSession {
  return {
    ...session,
    title: session.title.trim().slice(0, 48) || '新对话',
    messages: session.messages.slice(-MAX_MESSAGES_PER_SESSION).map((m) => {
      if (m.image && m.image.length > MAX_INLINE_IMAGE_CHARS) return { ...m, image: undefined }
      return m
    })
  }
}

export function makeAgentSessionTitle(input: string): string {
  const text = input.replace(/^📷\s*/, '').replace(/\s+/g, ' ').trim()
  if (!text) return '新对话'
  return text.length > 28 ? `${text.slice(0, 28)}…` : text
}

export function loadLocalAgentSessions(ownerId: string): LocalAgentSession[] {
  return readStore()[ownerId] ?? []
}

export function getLatestLocalAgentSession(ownerId: string): LocalAgentSession | null {
  return loadLocalAgentSessions(ownerId)[0] ?? null
}

export function getLocalAgentSession(ownerId: string, sessionId: string): LocalAgentSession | null {
  return loadLocalAgentSessions(ownerId).find((s) => s.id === sessionId) ?? null
}

/**
 * 保存一轮对话到手机 localStorage。只在当前账号下可见；配额不足时依次丢弃大图、
 * 缩短旧消息、减少最旧会话，最后才失败，不让一条聊天把整个页面弄崩。
 */
export function saveLocalAgentSession(
  ownerId: string,
  input: { id: string; title: string; createdAt: string; updatedAt: string; messages: AgentChatMessage[] }
): boolean {
  if (!hasLocalStorage() || !ownerId || !input.id) return false
  const store = readStore()
  const previous = store[ownerId] ?? []
  const old = previous.find((s) => s.id === input.id)
  const merged = compactSession({
    id: input.id,
    title: old?.title || makeAgentSessionTitle(input.title),
    createdAt: old?.createdAt || input.createdAt,
    updatedAt: input.updatedAt,
    messages: input.messages
  })
  let sessions = [merged, ...previous.filter((s) => s.id !== input.id)].slice(0, MAX_SESSIONS)
  if (writeStore({ ...store, [ownerId]: sessions })) return true

  // 配额不足第一步：不存图片数据，保留全部文字与动作卡片。
  sessions = sessions.map((s) => ({ ...s, messages: s.messages.map((m) => ({ ...m, image: undefined })) }))
  if (writeStore({ ...store, [ownerId]: sessions })) return true

  // 第二步：当前会话保留最近 20 条，其他会话只留最近 15 条。
  sessions = sessions.map((s, idx) => ({
    ...s,
    messages: s.messages.slice(-(idx === 0 ? 20 : 15))
  }))
  if (writeStore({ ...store, [ownerId]: sessions })) return true

  // 最后：只保留最近一半会话，绝不把异常抛到 UI。
  sessions = sessions.slice(0, Math.max(1, Math.ceil(sessions.length / 2)))
  return writeStore({ ...store, [ownerId]: sessions })
}

export function clearLocalAgentHistory(ownerId: string): void {
  if (!hasLocalStorage()) return
  try {
    const store = readStore()
    delete store[ownerId]
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    // localStorage 不可用或配额异常时静默失败
  }
}
