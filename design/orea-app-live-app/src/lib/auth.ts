import { useSyncExternalStore } from 'react'

export type AuthUser = {
  id: string
  username: string
  nickname: string
  isGuest: boolean
  joinedDays: number
  createdAt?: string
}

type AuthState = {
  token: string | null
  user: AuthUser | null
}

const AUTH_STORAGE_KEY = 'orea_jwt_auth_v1'
const DEVICE_ID_KEY = 'orea_device_id_v1'
const API_BASE_STORAGE_KEY = 'orea_api_base_v1'
const BUILD_API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? ''

function getAuthApiBase(): string {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(API_BASE_STORAGE_KEY)?.trim()
    if (saved) return saved.replace(/\/$/, '')
  }
  return BUILD_API_BASE
}

function loadAuth(): AuthState {
  if (typeof window === 'undefined') return { token: null, user: null }
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY)
    if (!raw) return { token: null, user: null }
    const parsed = JSON.parse(raw) as Partial<AuthState>
    return {
      token: typeof parsed.token === 'string' ? parsed.token : null,
      user: parsed.user ?? null
    }
  } catch {
    return { token: null, user: null }
  }
}

let authState: AuthState = loadAuth()
const authListeners = new Set<() => void>()

function saveAuth(next: AuthState) {
  authState = next
  if (typeof window !== 'undefined') {
    try {
      if (next.token) {
        window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next))
      } else {
        window.localStorage.removeItem(AUTH_STORAGE_KEY)
      }
    } catch {
      // ignore storage errors
    }
  }
  authListeners.forEach((fn) => fn())
}

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'web-device'
  let id = window.localStorage.getItem(DEVICE_ID_KEY)
  if (!id) {
    id = `dev_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`
    window.localStorage.setItem(DEVICE_ID_KEY, id)
  }
  return id
}

export function getAuthToken(): string | null {
  return authState.token
}

export function getAuthHeaders(): Record<string, string> {
  return authState.token ? { Authorization: `Bearer ${authState.token}` } : {}
}

export function useAuth(): AuthState {
  return useSyncExternalStore(
    (listener) => {
      authListeners.add(listener)
      return () => authListeners.delete(listener)
    },
    () => authState,
    () => authState
  )
}

export async function registerAccount(opts: {
  username: string
  password: string
  nickname?: string
}): Promise<{ ok: boolean; user?: AuthUser; error?: string }> {
  try {
    const res = await fetch(`${getAuthApiBase()}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(opts),
      signal: AbortSignal.timeout(8000)
    })
    const data = await res.json()
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.detail || '注册失败，请检查账号和密码' }
    }
    saveAuth({ token: data.token, user: data.user })
    return { ok: true, user: data.user }
  } catch {
    return { ok: false, error: '无法连接 FastAPI 服务器，请确认后端已启动' }
  }
}

export async function loginAccount(opts: {
  username: string
  password: string
}): Promise<{ ok: boolean; user?: AuthUser; error?: string }> {
  try {
    const res = await fetch(`${getAuthApiBase()}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(opts),
      signal: AbortSignal.timeout(8000)
    })
    const data = await res.json()
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.detail || '账号或密码不正确' }
    }
    saveAuth({ token: data.token, user: data.user })
    return { ok: true, user: data.user }
  } catch {
    return { ok: false, error: '无法连接 FastAPI 服务器，请确认后端已启动' }
  }
}

export async function loginAsGuest(nickname?: string): Promise<{ ok: boolean; user?: AuthUser; error?: string }> {
  try {
    const res = await fetch(`${getAuthApiBase()}/api/auth/guest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deviceId: getOrCreateDeviceId(), nickname }),
      signal: AbortSignal.timeout(8000)
    })
    const data = await res.json()
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.detail || '游客登录失败' }
    }
    saveAuth({ token: data.token, user: data.user })
    return { ok: true, user: data.user }
  } catch {
    return { ok: false, error: '无法连接 FastAPI 服务器，请确认后端已启动' }
  }
}

export function logoutAccount() {
  saveAuth({ token: null, user: null })
}
