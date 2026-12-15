import { useSyncExternalStore } from 'react'

export type AuthUser = {
  id: string
  username: string
  email?: string | null
  phone?: string | null
  nickname: string
  avatarUrl?: string | null
  isGuest: boolean
  emailBound?: boolean
  phoneBound?: boolean
  wechatBound?: boolean
  providers?: string[]
  joinedDays: number
  createdAt?: string
}

export type DeviceSession = {
  id: string
  deviceInfo: string
  createdAt: string
  expiresAt: string
}

type AuthState = {
  token: string | null
  refreshToken: string | null
  user: AuthUser | null
}

const AUTH_STORAGE_KEY = 'velafit_jwt_auth_v1'
const DEVICE_ID_KEY = 'velafit_device_id_v1'
const API_BASE_STORAGE_KEY = 'velafit_api_base_v1'
const BUILD_API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? ''

function getAuthApiBase(): string {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(API_BASE_STORAGE_KEY)?.trim()
    if (saved) return saved.replace(/\/$/, '')
  }
  return BUILD_API_BASE
}

function loadAuth(): AuthState {
  if (typeof window === 'undefined') return { token: null, refreshToken: null, user: null }
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY)
    if (!raw) return { token: null, refreshToken: null, user: null }
    const parsed = JSON.parse(raw) as Partial<AuthState>
    return {
      token: typeof parsed.token === 'string' ? parsed.token : null,
      refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
      user: parsed.user ?? null
    }
  } catch {
    return { token: null, refreshToken: null, user: null }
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

let refreshInFlight: Promise<boolean> | null = null

function isAccessTokenExpired(token: string): boolean {
  try {
    const parts = token.split('.')
    if (parts.length < 2) return true
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
    const payload = JSON.parse(atob(padded)) as { exp?: number }
    if (typeof payload.exp !== 'number') return false
    return payload.exp * 1000 <= Date.now() + 30_000
  } catch {
    return true
  }
}

export async function refreshAccessToken(): Promise<boolean> {
  if (!authState.refreshToken) return false
  if (refreshInFlight) return refreshInFlight
  const refreshToken = authState.refreshToken
  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${getAuthApiBase()}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
        signal: AbortSignal.timeout(8000)
      })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        saveAuth({ token: null, refreshToken: null, user: null })
        return false
      }
      saveAuth({
        token: data.accessToken || data.token,
        refreshToken: data.refreshToken || refreshToken,
        user: data.user || authState.user
      })
      return true
    } catch {
      return false
    }
  })().finally(() => {
    refreshInFlight = null
  })
  return refreshInFlight
}

/**
 * Make sure we have a usable access token:
 * 1. keep a valid, non-expired token;
 * 2. otherwise rotate the refresh token;
 * 3. otherwise create/restore the device guest account.
 */
export async function ensureAuth(): Promise<boolean> {
  if (authState.token && !isAccessTokenExpired(authState.token)) return true
  if (authState.refreshToken) {
    const refreshed = await refreshAccessToken()
    if (refreshed && authState.token && !isAccessTokenExpired(authState.token)) return true
  }
  if (!authState.token || isAccessTokenExpired(authState.token)) {
    const guest = await loginAsGuest()
    return guest.ok && Boolean(authState.token) && !isAccessTokenExpired(authState.token as string)
  }
  return Boolean(authState.token)
}

/**
 * Fetch with Bearer auth. A 401 triggers one refresh-token retry (and a guest
 * fallback if the stored session can no longer be refreshed).
 */
export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs?: number
): Promise<Response> {
  const buildInit = (): RequestInit => {
    const headers = new Headers(init.headers)
    for (const [key, value] of Object.entries(getAuthHeaders())) headers.set(key, value)
    const next: RequestInit = { ...init, headers }
    if (timeoutMs && !init.signal) next.signal = AbortSignal.timeout(timeoutMs)
    return next
  }
  await ensureAuth()
  let res = await fetch(input, buildInit())
  if (res.status === 401) {
    const refreshed = await refreshAccessToken()
    if (!refreshed) {
      const guest = await loginAsGuest()
      if (!guest.ok) return res
    }
    res = await fetch(input, buildInit())
  }
  return res
}

export async function registerAccount(opts: {
  username: string
  password: string
  nickname?: string
}): Promise<{ ok: boolean; user?: AuthUser; error?: string }> {
  try {
    const res = await fetch(`${getAuthApiBase()}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(opts),
      signal: AbortSignal.timeout(8000)
    })
    const data = await res.json()
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.detail || '注册失败，请检查账号和密码' }
    }
    saveAuth({ token: data.accessToken || data.token, refreshToken: data.refreshToken ?? null, user: data.user })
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
    const res = await fetch(`${getAuthApiBase()}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(opts),
      signal: AbortSignal.timeout(8000)
    })
    const data = await res.json()
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.detail || '账号或密码不正确' }
    }
    saveAuth({ token: data.accessToken || data.token, refreshToken: data.refreshToken ?? null, user: data.user })
    return { ok: true, user: data.user }
  } catch {
    return { ok: false, error: '无法连接 FastAPI 服务器，请确认后端已启动' }
  }
}

export async function loginAsGuest(nickname?: string): Promise<{ ok: boolean; user?: AuthUser; error?: string }> {
  try {
    const res = await fetch(`${getAuthApiBase()}/api/v1/auth/guest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deviceId: getOrCreateDeviceId(), nickname }),
      signal: AbortSignal.timeout(8000)
    })
    const data = await res.json()
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.detail || '游客登录失败' }
    }
    saveAuth({ token: data.accessToken || data.token, refreshToken: data.refreshToken ?? null, user: data.user })
    return { ok: true, user: data.user }
  } catch {
    return { ok: false, error: '无法连接 FastAPI 服务器，请确认后端已启动' }
  }
}

export async function loginWithWeChat(opts?: {
  code?: string
  scene?: 'app' | 'web' | 'mini' | 'mock'
  mockNickname?: string
  bindCurrent?: boolean
}): Promise<{ ok: boolean; user?: AuthUser; isNewUser?: boolean; error?: string }> {
  try {
    const base = getAuthApiBase()
    const cfgRes = await fetch(`${base}/api/v1/auth/wechat/config?scene=${opts?.scene || 'web'}`, {
      signal: AbortSignal.timeout(6000)
    })
    const cfg = await cfgRes.json()

    // If real WeChat Web OAuth is configured and no code is passed yet, redirect to WeChat QR login
    if (cfg.configured && cfg.authorizeUrl && !opts?.code && opts?.scene !== 'mock') {
      window.location.href = cfg.authorizeUrl
      return { ok: true }
    }

    const endpoint = opts?.bindCurrent ? '/api/v1/auth/wechat/bind' : '/api/v1/auth/wechat/login'
    const code = opts?.code || `wx_${getOrCreateDeviceId()}`
    const scene = opts?.code ? opts.scene || 'app' : 'mock'

    const res = await fetch(`${base}${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        code,
        state: cfg.state,
        scene,
        mockNickname: opts?.mockNickname
      }),
      signal: AbortSignal.timeout(8000)
    })
    const data = await res.json()
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.detail || '微信登录失败' }
    }
    saveAuth({ token: data.accessToken || data.token, refreshToken: data.refreshToken ?? null, user: data.user })
    return { ok: true, user: data.user, isNewUser: Boolean(data.isNewUser) }
  } catch {
    return { ok: false, error: '无法连接服务器完成微信登录' }
  }
}

export async function sendSmsCode(
  phone: string
): Promise<{ ok: boolean; cooldown?: number; debugCode?: string; error?: string }> {
  try {
    const res = await fetch(`${getAuthApiBase()}/api/v1/auth/sms/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone }),
      signal: AbortSignal.timeout(8000)
    })
    const data = await res.json()
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.detail || '发送验证码失败' }
    }
    return { ok: true, cooldown: data.cooldown ?? 60, debugCode: data.debugCode }
  } catch {
    return { ok: false, error: '无法连接服务器发送短信验证码' }
  }
}

export async function loginWithSms(opts: {
  phone: string
  code: string
  nickname?: string
  bindCurrent?: boolean
}): Promise<{ ok: boolean; user?: AuthUser; isNewUser?: boolean; error?: string }> {
  try {
    const endpoint = opts.bindCurrent ? '/api/v1/auth/sms/bind' : '/api/v1/auth/sms/login'
    const res = await fetch(`${getAuthApiBase()}${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ phone: opts.phone, code: opts.code, nickname: opts.nickname }),
      signal: AbortSignal.timeout(8000)
    })
    const data = await res.json()
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.detail || '短信登录失败' }
    }
    saveAuth({ token: data.accessToken || data.token, refreshToken: data.refreshToken ?? null, user: data.user })
    return { ok: true, user: data.user, isNewUser: Boolean(data.isNewUser) }
  } catch {
    return { ok: false, error: '无法连接服务器完成短信登录' }
  }
}

export async function sendEmailOtp(email: string): Promise<{
  ok: boolean
  cooldown?: number
  debugCode?: string
  provider?: string
  error?: string
}> {
  try {
    const res = await fetch(`${getAuthApiBase()}/api/v1/auth/email/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(10000)
    })
    const data = await res.json()
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.detail || '发送邮箱验证码失败' }
    }
    return { ok: true, cooldown: data.cooldown ?? 60, debugCode: data.debugCode, provider: data.provider }
  } catch {
    return { ok: false, error: '无法连接服务器发送邮箱验证码' }
  }
}

export async function loginWithEmailOtp(opts: {
  email: string
  code: string
  nickname?: string
  bindCurrent?: boolean
}): Promise<{ ok: boolean; user?: AuthUser; isNewUser?: boolean; upgradedFromGuest?: boolean; error?: string }> {
  try {
    const endpoint = opts.bindCurrent ? '/api/v1/auth/email/bind' : '/api/v1/auth/email/login'
    const deviceInfo = typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 80) : 'VelaFit Client'
    const res = await fetch(`${getAuthApiBase()}${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ email: opts.email, code: opts.code, nickname: opts.nickname, deviceInfo }),
      signal: AbortSignal.timeout(10000)
    })
    const data = await res.json()
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.detail || '邮箱验证码登录失败' }
    }
    saveAuth({ token: data.accessToken || data.token, refreshToken: data.refreshToken ?? null, user: data.user })
    return {
      ok: true,
      user: data.user,
      isNewUser: Boolean(data.isNewUser),
      upgradedFromGuest: Boolean(data.upgradedFromGuest)
    }
  } catch {
    return { ok: false, error: '无法连接服务器完成邮箱登录' }
  }
}

export async function fetchActiveDevices(): Promise<{ ok: boolean; devices: DeviceSession[]; error?: string }> {
  try {
    const res = await fetch(`${getAuthApiBase()}/api/v1/auth/devices`, {
      headers: { ...getAuthHeaders() },
      signal: AbortSignal.timeout(8000)
    })
    const data = await res.json()
    if (!res.ok || !data.ok) return { ok: false, devices: [], error: data.detail || '获取设备列表失败' }
    return { ok: true, devices: data.devices || [] }
  } catch {
    return { ok: false, devices: [], error: '无法连接服务器' }
  }
}

export async function revokeDeviceSession(tokenId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${getAuthApiBase()}/api/v1/auth/devices/${encodeURIComponent(tokenId)}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
      signal: AbortSignal.timeout(8000)
    })
    const data = await res.json()
    if (!res.ok || !data.ok) return { ok: false, error: data.detail || '下线设备失败' }
    return { ok: true }
  } catch {
    return { ok: false, error: '无法连接服务器' }
  }
}

export function logoutAccount() {
  const prevRefresh = authState.refreshToken
  const prevHeaders = getAuthHeaders()
  saveAuth({ token: null, refreshToken: null, user: null })
  if (prevRefresh) {
    void fetch(`${getAuthApiBase()}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...prevHeaders },
      body: JSON.stringify({ refreshToken: prevRefresh })
    }).catch(() => {})
  }
}
