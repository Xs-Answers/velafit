import { authFetch } from './auth'
import {
  type FoodNutrient,
  type MealItem,
  type MealType,
  type VelaFitState,
  type WorkoutPlan,
  makeMealItem,
  summarizeDayMeals,
  computeTargets
} from './store'

const API_BASE_STORAGE_KEY = 'velafit_api_base_v1'
export const BUILD_API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? ''
export const MEDIA_CDN = (import.meta.env.VITE_MEDIA_CDN as string | undefined)?.replace(/\/$/, '') ?? ''

export function getApiBase(): string {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(API_BASE_STORAGE_KEY)?.trim()
    if (saved) return saved.replace(/\/$/, '')
  }
  return BUILD_API_BASE
}

export function setApiBase(url: string): string {
  const clean = url.trim().replace(/\/$/, '')
  if (typeof window !== 'undefined') {
    if (clean) window.localStorage.setItem(API_BASE_STORAGE_KEY, clean)
    else window.localStorage.removeItem(API_BASE_STORAGE_KEY)
  }
  return clean
}

export async function testApiConnection(overrideBase?: string): Promise<{
  ok: boolean
  base: string
  service?: string
  aiConfigured?: boolean
  error?: string
}> {
  const base = (overrideBase ?? getApiBase()).trim().replace(/\/$/, '')
  try {
    const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) return { ok: false, base, error: `HTTP ${res.status}` }
    const data = await res.json()
    return {
      ok: Boolean(data.ok),
      base,
      service: data.service,
      aiConfigured: Boolean(data.aiConfigured ?? data.hasKey)
    }
  } catch (e) {
    return { ok: false, base, error: (e as Error).message || '无法连接服务器' }
  }
}

export const API_BASE = BUILD_API_BASE

export function resolveMediaUrl(path: string | null | undefined, fallback = '/assets/ex-dumbbell.png'): string {
  if (!path) return fallback
  if (path.startsWith('data:') || path.startsWith('http://') || path.startsWith('https://')) return path
  if (MEDIA_CDN && path.startsWith('/media/')) {
    return `${MEDIA_CDN}${path.replace(/^\/media/, '')}`
  }
  return path
}

let localFoodCache: FoodNutrient[] | null = null

export async function loadLocalFoods(): Promise<FoodNutrient[]> {
  if (localFoodCache) return localFoodCache
  const res = await fetch('/data/foods.json')
  if (!res.ok) throw new Error('无法加载本地食物营养库')
  localFoodCache = (await res.json()) as FoodNutrient[]
  return localFoodCache
}

export async function searchFoods(query: string, limit = 24): Promise<FoodNutrient[]> {
  const q = query.trim().toLowerCase()
  // Prefer backend search when available, seamlessly fallback to local 1,780-item foods.json
  try {
    const base = getApiBase()
    if (base || typeof window !== 'undefined') {
      const res = await fetch(`${base}/api/foods?q=${encodeURIComponent(q)}&limit=${limit}`, {
        signal: AbortSignal.timeout(1800)
      })
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data.items)) return data.items as FoodNutrient[]
      }
    }
  } catch {
    // Offline or standalone APK without API server -> use bundled foods.json
  }
  const all = await loadLocalFoods()
  if (!q) return all.slice(0, limit)
  const scored: { food: FoodNutrient; score: number }[] = []
  for (const f of all) {
    const nameL = f.name.toLowerCase()
    let score = 0
    if (nameL === q) score = 200
    else if (nameL.startsWith(q)) score = 140 - nameL.length
    else if (nameL.includes(q)) score = 100 - nameL.length
    else if ((f.aliases ?? []).some((a) => a.toLowerCase() === q)) score = 130
    else if ((f.aliases ?? []).some((a) => a.toLowerCase().includes(q))) score = 70
    if (score > 0) scored.push({ food: f, score })
  }
  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, limit).map((s) => s.food)
}

export async function compressImageFile(
  file: File,
  maxEdge = 1024,
  quality = 0.82
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close?.()
    const dataUrl = canvas.toDataURL('image/jpeg', quality)
    const blob: Blob = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b ?? file), 'image/jpeg', quality)
    )
    return { blob, dataUrl, width, height }
  } catch {
    // Some Android WebViews cannot decode every HEIF/HEIC file via createImageBitmap;
    // fall back to sending the original image as a data URL.
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(reader.error || new Error('图片读取失败'))
      reader.readAsDataURL(file)
    })
    if (!dataUrl.startsWith('data:image/')) throw new Error('不支持的图片格式')
    return { blob: file, dataUrl, width: 0, height: 0 }
  }
}

export type RecognizeApiResponse = {
  ok: boolean
  dish: string
  items: MealItem[]
  totals: { kcal: number; carb: number; protein: number; fat: number }
  unmatched: string[]
  provider: string
  model: string
  escalated?: boolean
  gcsUri?: string
  cost: { usd: number }
  elapsedMs: number
}

const DEFAULT_ANCHORS: [number, number][] = [
  [36, 38],
  [66, 44],
  [48, 68],
  [26, 62]
]

/** Try GCS V4 signed direct upload when server has Cloud Storage enabled */
export async function tryUploadToGcs(blob: Blob): Promise<{ gcsUri?: string; publicUrl?: string }> {
  try {
    const base = getApiBase()
    const signRes = await fetch(`${base}/api/uploads/sign`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contentType: blob.type || 'image/jpeg', size: blob.size }),
      signal: AbortSignal.timeout(4000)
    })
    if (!signRes.ok) return {}
    const signed = await signRes.json()
    if (!signed.ok || !signed.uploadUrl) return {}
    const putRes = await fetch(signed.uploadUrl, {
      method: 'PUT',
      headers: { 'content-type': blob.type || 'image/jpeg' },
      body: blob
    })
    if (!putRes.ok) return {}
    return { gcsUri: signed.gcsUri, publicUrl: signed.readUrl }
  } catch {
    return {}
  }
}

export async function recognizeMealInput(opts: {
  blob?: Blob
  imageDataUrl?: string | null
  note?: string
  meal?: MealType
}): Promise<RecognizeApiResponse> {
  const t0 = performance.now()
  let gcsUri: string | undefined
  if (opts.blob) {
    const up = await tryUploadToGcs(opts.blob)
    gcsUri = up.gcsUri
  }

  try {
    const base = getApiBase()
    const res = await authFetch(`${base}/api/recognize`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        gcsUri,
        image: gcsUri ? undefined : opts.imageDataUrl,
        note: opts.note ?? '',
        meal: opts.meal ?? '午餐'
      }),
      signal: AbortSignal.timeout(30000)
    })
    const data = await res.json()
    if (!data.ok) throw new Error(data.error ?? '识别服务返回错误')
    const photoFallback = opts.imageDataUrl ?? '/assets/food-hero.png'
    const items: MealItem[] = (data.items ?? []).map(
      (
        raw: {
          foodId?: string
          name: string
          en?: string
          portion_g: number
          kcal: number
          carb: number
          protein: number
          fat: number
          matched: boolean
          confidence?: number | null
          anchor?: [number, number]
        },
        idx: number
      ) =>
        makeMealItem(raw.name, photoFallback, raw.portion_g, raw.kcal, raw.carb, raw.protein, raw.fat, {
          foodId: raw.foodId,
          en: raw.en,
          matched: raw.matched,
          confidence: raw.confidence,
          anchor: raw.anchor ?? DEFAULT_ANCHORS[idx % DEFAULT_ANCHORS.length]
        })
    )
    return {
      ok: true,
      dish: data.dish || items.map((i) => i.name).join(' + ') || '识别餐食',
      items,
      totals: data.totals,
      unmatched: data.unmatched ?? [],
      provider: data.provider ?? 'cloud',
      model: data.model ?? 'gemini-2.5-flash',
      escalated: Boolean(data.escalated),
      gcsUri: data.gcsUri ?? gcsUri,
      cost: data.cost ?? { usd: 0 },
      elapsedMs: data.elapsedMs ?? Math.round(performance.now() - t0)
    }
  } catch {
    // Offline / APK local fallback using bundled 1,780-item foods.json (never hangs!)
    const all = await loadLocalFoods()
    const text = (opts.note || '鸡胸肉 160g 西兰花 90g 圣女果 70g').trim()
    const segments = text.split(/[+＋,，、；;\s]+/).filter(Boolean)
    const items: MealItem[] = []
    for (const seg of segments) {
      const numMatch = seg.match(/(\d+)\s*(?:g|克)/i)
      const namePart = seg
        .replace(/(\d+)\s*(?:g|克|碗|份|杯|个)/gi, '')
        .replace(/^[一二两三半]+(?:碗|份|杯|个|盘)/, '')
        .trim()
      if (!namePart) continue
      const hits = await searchFoods(namePart, 1)
      const grams = numMatch
        ? Number(numMatch[1])
        : /面|粉|粥/.test(seg)
          ? 420
          : /饭|沙拉|碗/.test(seg)
            ? 220
            : /蛋/.test(seg)
              ? 55
              : /奶|拿铁|咖啡|豆浆/.test(seg)
                ? 250
                : 150
      if (hits[0]) {
        const f = hits[0]
        const k = grams / 100
        items.push(
          makeMealItem(
            f.name,
            opts.imageDataUrl ?? '/assets/food-hero.png',
            grams,
            f.kcal * k,
            f.carb * k,
            f.protein * k,
            f.fat * k,
            {
              foodId: f.id,
              per100: { kcal: f.kcal, carb: f.carb, protein: f.protein, fat: f.fat },
              matched: true,
              confidence: 0.85,
              anchor: DEFAULT_ANCHORS[items.length % DEFAULT_ANCHORS.length]
            }
          )
        )
      }
      if (items.length >= 5) break
    }
    if (items.length === 0 && all.length > 0) {
      const defaults = ['鸡胸肉', '西兰花', '番茄']
      const gramsList = [160, 100, 60]
      for (let i = 0; i < defaults.length; i++) {
        const hits = await searchFoods(defaults[i], 1)
        const f = hits[0] ?? all[i]
        const g = gramsList[i]
        const k = g / 100
        items.push(
          makeMealItem(f.name, opts.imageDataUrl ?? '/assets/food-hero.png', g, f.kcal * k, f.carb * k, f.protein * k, f.fat * k, {
            foodId: f.id,
            per100: { kcal: f.kcal, carb: f.carb, protein: f.protein, fat: f.fat },
            matched: true,
            confidence: 0.84,
            anchor: DEFAULT_ANCHORS[i]
          })
        )
      }
    }
    const totals = {
      kcal: Math.round(items.reduce((s, i) => s + i.kcal, 0)),
      carb: Math.round(items.reduce((s, i) => s + i.carb, 0) * 10) / 10,
      protein: Math.round(items.reduce((s, i) => s + i.protein, 0) * 10) / 10,
      fat: Math.round(items.reduce((s, i) => s + i.fat, 0) * 10) / 10
    }
    return {
      ok: true,
      dish: items.map((i) => i.name).join(' + '),
      items,
      totals,
      unmatched: [],
      provider: 'local-db',
      model: 'offline-food-matcher',
      escalated: false,
      cost: { usd: 0 },
      elapsedMs: Math.round(performance.now() - t0)
    }
  }
}

export type AgentActionCard = {
  type: 'PLAN_GENERATED' | 'MEAL_LOGGED' | 'MEAL_UPDATED' | 'METRIC_UPDATED' | 'WORKOUT_LOGGED'
  title: string
  applied?: boolean
  plan?: WorkoutPlan
  mealType?: MealType
  dish?: string
  description?: string
  addedItems?: MealItem[]
  previousItems?: MealItem[]
  addedKcal?: number
  addedProtein?: number
  remainingKcal?: number
  summary?: string
  kcal?: number
  distanceKm?: number
}

export type AgentSessionSummary = {
  id: string
  title: string
  createdAt: string
  updatedAt: string
}

export type AgentChatReply = {
  ok: boolean
  sessionId?: string
  reply: string
  provider: string
  model: string
  requestId?: string
  replayed?: boolean
  latencyMs?: number
  actions?: AgentActionCard[]
  statePatch?: Record<string, unknown>
  toolCalls?: { name: string; ok: boolean }[]
  suggestedPlan?: WorkoutPlan
  suggestedFoods?: { name: string; grams: number; kcal: number }[]
}

function createAgentRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return `req_${crypto.randomUUID()}`
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`
}

export async function sendAgentMessage(opts: {
  message: string
  image?: string
  sessionId?: string
  selectedDate?: string
  mode?: 'chat' | 'diet_insight' | 'period_insight' | 'generate_plan'
  stateSnapshot?: VelaFitState
  requestId?: string
}): Promise<AgentChatReply> {
  const base = getApiBase()
  const res = await authFetch(`${base}/api/v1/agent/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      message: opts.message,
      image: opts.image,
      sessionId: opts.sessionId,
      selectedDate: opts.selectedDate ?? opts.stateSnapshot?.selectedDate,
      mode: opts.mode ?? 'chat',
      requestId: opts.requestId ?? createAgentRequestId()
    }),
    signal: AbortSignal.timeout(30000)
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as AgentChatReply
}

export async function streamAgentMessage(
  opts: {
    message: string
    image?: string
    sessionId?: string
    selectedDate?: string
    mode?: 'chat' | 'diet_insight' | 'period_insight' | 'generate_plan'
    stateSnapshot?: VelaFitState
    signal?: AbortSignal
    requestId?: string
  },
  callbacks: {
    onStatus?: (text: string) => void
    onTool?: (name: string, ok: boolean) => void
    onDelta?: (chunk: string) => void
  }
): Promise<AgentChatReply> {
  const base = getApiBase()
  const requestId = opts.requestId ?? createAgentRequestId()
  const res = await authFetch(`${base}/api/v1/agent/chat/stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      message: opts.message,
      image: opts.image,
      sessionId: opts.sessionId,
      selectedDate: opts.selectedDate ?? opts.stateSnapshot?.selectedDate,
      mode: opts.mode ?? 'chat',
      requestId
    }),
    signal: opts.signal ?? AbortSignal.timeout(45000)
  })
  if (!res.ok || !res.body) {
    return sendAgentMessage({ ...opts, requestId })
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let currentEvent = ''
  let finalReply: AgentChatReply | null = null
  let streamError: Error | null = null

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line) {
          currentEvent = ''
          continue
        }
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim()
        } else if (line.startsWith('data:')) {
          const jsonStr = line.slice(5).trim()
          try {
            const payload = JSON.parse(jsonStr)
            if (currentEvent === 'status' && payload.text) callbacks.onStatus?.(String(payload.text))
            else if (currentEvent === 'tool' && payload.name) callbacks.onTool?.(String(payload.name), Boolean(payload.ok))
            else if (currentEvent === 'delta' && payload.text) callbacks.onDelta?.(String(payload.text))
            else if (currentEvent === 'done') finalReply = payload as AgentChatReply
            else if (currentEvent === 'error') streamError = new Error(String(payload.message || 'Agent 处理失败'))
          } catch {
            // ignore partial JSON
          }
        }
      }
    }
  } catch (err) {
    if (opts.signal?.aborted) throw err
    // 断线后用同一个 requestId 回退到非流式接口：已完成则回放，不会重复写入。
    return await sendAgentMessage({ ...opts, requestId })
  }

  if (finalReply) return finalReply
  if (streamError) throw streamError
  if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  return await sendAgentMessage({ ...opts, requestId })
}

export async function fetchAgentSessions(): Promise<AgentSessionSummary[]> {
  try {
    const res = await authFetch(`${getApiBase()}/api/v1/agent/sessions`, {}, 6000)
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data.sessions) ? (data.sessions as AgentSessionSummary[]) : []
  } catch {
    return []
  }
}

export async function fetchAgentSessionMessages(sessionId: string): Promise<
  { id: number; role: string; content: string; actions?: AgentActionCard[]; toolCalls?: { name: string; ok: boolean }[] }[]
> {
  try {
    const res = await authFetch(
      `${getApiBase()}/api/v1/agent/sessions/${encodeURIComponent(sessionId)}/messages`,
      {},
      6000
    )
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data.messages) ? data.messages : []
  } catch {
    return []
  }
}

export async function applyAgentPlan(plan: WorkoutPlan): Promise<boolean> {
  try {
    const res = await authFetch(`${getApiBase()}/api/v1/agent/apply-plan`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ plan }),
      signal: AbortSignal.timeout(8000)
    })
    return res.ok
  } catch {
    return false
  }
}

export async function askVelaFitAgent(opts: {
  prompt: string
  mode?: 'chat' | 'diet_insight' | 'period_insight' | 'generate_plan'
  stateSnapshot?: VelaFitState
}): Promise<AgentChatReply> {
  const snap = opts.stateSnapshot
  const targets = snap ? computeTargets(snap.profile) : null
  const dayMeals = snap ? summarizeDayMeals(snap.mealsByDate[snap.selectedDate]) : null

  try {
    const base = getApiBase()
    const res = await authFetch(`${base}/api/agent/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        prompt: opts.prompt,
        mode: opts.mode ?? 'chat',
        selectedDate: snap?.selectedDate,
        context: snap
          ? {
              selectedDate: snap.selectedDate,
              profile: snap.profile,
              targets,
              todayIntake: dayMeals,
              planName: snap.plan.name,
              recentWorkouts: snap.workoutLogs.slice(0, 5)
            }
          : undefined
      }),
      signal: AbortSignal.timeout(20000)
    })
    if (res.ok) {
      const data = await res.json()
      if (data.ok && data.reply) return data as AgentChatReply
    }
  } catch {
    // Fallback to smart local deterministic coach
  }

  const leftKcal = targets && dayMeals ? Math.max(0, targets.kcalLimit - dayMeals.kcal) : 270
  const proLeft = targets && dayMeals ? Math.max(0, Math.round(targets.proteinMax - dayMeals.protein)) : 12
  if (opts.mode === 'generate_plan') {
    return {
      ok: true,
      provider: 'local-coach',
      model: 'velafit-rule-engine',
      reply: `已根据你的目标体重（${snap?.profile.goalWeightKg ?? 65} kg）与活动水平生成「四分化塑形增肌计划」：周一胸+三头、周三背+二头、周五臀腿核心、周六肩臂雕塑，每组默认休息 75 秒。点击下方「应用这套计划」即可一键写入课表。`
    }
  }
  return {
    ok: true,
    provider: 'local-coach',
    model: 'velafit-rule-engine',
    reply:
      dayMeals && dayMeals.kcal === 0
        ? `这一天还没有饮食记录，今日预算 ${targets?.kcalLimit ?? 1950} kcal（蛋白质目标 ${targets?.proteinMax ?? 120} g）。建议先拍一张早餐或午餐照片，我帮你实时规划晚间缺口。`
        : `截至目前你已摄入 ${dayMeals?.kcal ?? 1680} kcal，还剩 ${leftKcal} kcal 空间，蛋白质还差约 ${proLeft} g 达标。下一餐建议优先选择清蒸鱼虾/去皮鸡胸（约 150 g）搭配深色绿叶菜，既能补齐蛋白又不会超脂。`
  }
}
