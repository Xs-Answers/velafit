/**
 * API 客户端。开发时走 Vite 代理（/api → 127.0.0.1:8787），
 * 打进 Capacitor 时用 VITE_API_BASE 指向局域网里的服务地址。
 *
 * 真机上还能在「我的 → 开发连接」里改地址（存在 localStorage），
 * 这样同一个 APK 换一台电脑/换一个 Wi-Fi 都不用重新打包。
 */
const BUILD_BASE = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/$/, '');
const API_BASE_KEY = 'orea.apiBase';
/** 记住了探测成功的地址，避免每次都重新试 */
let resolvedBase: string | null = null;

export function getApiBase(): string {
  try {
    const override = localStorage.getItem(API_BASE_KEY);
    if (override && override.trim()) return override.trim().replace(/\/$/, '');
  } catch {
    /* 隐私模式/无 localStorage 时忽略 */
  }
  return resolvedBase ?? BUILD_BASE;
}

export function setApiBase(value: string): void {
  try {
    const trimmed = value.trim();
    if (trimmed) localStorage.setItem(API_BASE_KEY, trimmed.replace(/\/$/, ''));
    else localStorage.removeItem(API_BASE_KEY);
    resolvedBase = null;
  } catch {
    /* 忽略 */
  }
}

export function buildApiBase(): string {
  return BUILD_BASE;
}

/**
 * 候选地址：打包时的地址优先，然后是模拟器/真机常见的两个兜底
 * （`adb reverse tcp:8787 tcp:8787` 之后 localhost 就通了；10.0.2.2 是模拟器访问宿主的固定别名）。
 */
function candidateBases(): string[] {
  const list = [getApiBase(), 'http://localhost:8787', 'http://10.0.2.2:8787'];
  return [...new Set(list.filter((b) => b !== ''))];
}

async function doFetch(base: string, path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${base}${path}`, {
    headers: init?.body ? { 'content-type': 'application/json' } : undefined,
    ...init
  });
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const bases = candidateBases();
  let res: Response | null = null;
  let lastError = '';

  for (const base of bases) {
    try {
      res = await doFetch(base, path, init);
      if (base !== getApiBase()) resolvedBase = base;
      break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  if (!res) {
    throw new Error(
      bases.length > 0
        ? `连不上接口（试过 ${bases.join(' / ')}）：${lastError}。手机和电脑要在同一 Wi-Fi，或在「我的 → 开发连接」里改地址`
        : '连不上 API：开发时请先跑 pnpm dev:api（:8787）'
    );
  }

  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const message = (json && (json.message || json.reason || json.error)) || `请求失败（${res.status}）`;
    throw new Error(message);
  }
  return json as T;
}

// ---------------------------------------------------------------- 类型
export type Food = {
  id: number;
  source_id: string;
  name_zh: string;
  name_en: string | null;
  brand: string | null;
  category: string | null;
  kcal: number | null;
  kj: number | null;
  protein_g: number | null;
  fat_g: number | null;
  carb_g: number | null;
  fiber_g: number | null;
  sugar_g: number | null;
  sodium_mg: number | null;
  salt_g: number | null;
  energy_basis: string | null;
  serving_g: number | null;
  barcode: string | null;
  confidence: number | null;
  image_url: string | null;
};

export type SearchHit = Food & { score: number; match: string };

export type Entry = {
  id: number;
  date: string;
  meal: string;
  food_id: number | null;
  name: string;
  quantity_g: number;
  quantity_label: string | null;
  kcal: number;
  protein_g: number;
  fat_g: number;
  carb_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
  source: string;
  created_at: string;
};

export type DayTotals = {
  date: string;
  kcal: number;
  protein_g: number;
  fat_g: number;
  carb_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
  entries: number;
};

export type Goals = { kcal: number; protein_g: number; fat_g: number; carb_g: number };

export type EntriesResponse = {
  date: string;
  totals: DayTotals;
  goals: Goals;
  mealLabels: Record<string, string>;
  entries: Entry[];
};

export type LabelParse = {
  basis: string;
  basisAmount: number | null;
  per100: Record<string, number | undefined>;
  raw: Record<string, number | undefined>;
  nrv: Record<string, number>;
  energyBasis: string;
  confidence: number;
  warnings: string[];
  matched: Record<string, string>;
};

export type AgentItem = {
  raw: string;
  query: string;
  resolved: boolean;
  foodId: number | null;
  foodName: string | null;
  grams: number;
  quantityLabel: string;
  nutrition: { name: string; kcal: number; protein_g: number; fat_g: number; carb_g: number } | null;
  confidence: number;
  match: string | null;
  alternatives: Array<{ id: number; name: string; kcal: number | null }>;
  note?: string;
};

export type AgentResponse = {
  transcript: string;
  intent: string;
  meal: string;
  items: AgentItem[];
  needsConfirm: boolean;
  message: string;
  committed: boolean;
  createdIds: number[];
  waterMl?: number;
  weightKg?: number;
  totals: DayTotals;
};

export type RangeStats = {
  from: string;
  to: string;
  label: string;
  week: { isoWeek: number; index: Array<{ label: string; date: string }> };
  goals: Goals;
  series: DayTotals[];
  totals: DayTotals;
  averages: Record<string, number> & { basisDays: number };
  best: { date: string; kcal: number } | null;
  workout: { thisWeek: number; thisMonth: number; totalVolume: number; streakDays: number };
};

export type Report = {
  week_start: string;
  week_end: string;
  status: 'ready' | 'insufficient';
  days_logged: number;
  foods_logged: number;
  headline: string | null;
  body: string | null;
  tip: string | null;
  rule: { threshold: string; progress: { daysNeed: number; foodsNeed: number } };
};

export type Exercise = {
  id: number;
  source: string;
  name: string;
  nameEn: string | null;
  difficulty: string | null;
  trainingType: string | null;
  bodyParts: string | null;
  primaryMuscles: string | null;
  secondaryMuscles: string | null;
  equipment: string | null;
  equipmentLabel: string | null;
  instructions: string | null;
  attribution: string | null;
  imageUrl: string | null;
  gifUrl: string | null;
  mediaKind: string;
  hasFemale: boolean;
};

export type PlanExercise = { exerciseId: number; name: string; sets: number; reps: string; restSec: number; equipment: string | null };
export type PlanDay = { dayIndex: number; kind: 'train' | 'rest'; title: string; focus: string[]; exercises: PlanExercise[]; estimatedMinutes: number };
export type Plan = { id: number; name: string; status: string; goal: string | null; days: PlanDay[] };

export type Me = {
  profile: {
    nickname: string | null;
    gender: string | null;
    birthday: string | null;
    heightCm: number | null;
    weightKg: number | null;
    activityLevel: string | null;
    goalType: string | null;
    targetWeightKg: number | null;
    speedKgWeek: number | null;
    waterGoalMl: number | null;
    displayCalories: number;
    homeMode: 'eaten' | 'remaining';
  };
  goals: Goals;
  today: { date: string; totals: DayTotals; waterMl: number };
  workout: { thisWeek: number; thisMonth: number; totalVolume: number; streakDays: number };
};

// ---------------------------------------------------------------- 接口
export const api = {
  health: () => request<{ ok: boolean; counts: Record<string, number> }>('/api/health'),

  searchFoods: (q: string, limit = 20) =>
    request<{ items: SearchHit[]; count: number }>(`/api/foods?q=${encodeURIComponent(q)}&limit=${limit}`),
  getFood: (id: number) => request<Food>(`/api/foods/${id}`),
  lookupBarcode: (code: string) =>
    request<{ found: boolean; food?: Food; provider?: string; reason?: string; warnings?: string[]; code: string }>(
      `/api/foods/barcode/${encodeURIComponent(code)}`
    ),
  parseLabel: (text: string) => request<LabelParse>('/api/label/parse', { method: 'POST', body: JSON.stringify({ text }) }),
  saveLabel: (payload: { text: string; name: string; brand?: string; servingG?: number }) =>
    request<{ foodId: number; food: Food; parsed: LabelParse }>('/api/label/save', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  getEntries: (date: string) => request<EntriesResponse>(`/api/entries?date=${date}`),
  addEntry: (payload: {
    date: string;
    meal: string;
    foodId?: number;
    grams: number;
    quantityLabel?: string;
    nutrition?: { name: string; kcal: number; protein_g: number; fat_g: number; carb_g: number; fiber_g?: number; sugar_g?: number; sodium_mg?: number };
    source?: string;
  }) => request<{ ok: boolean; entry: Entry; totals: DayTotals }>('/api/entries', { method: 'POST', body: JSON.stringify(payload) }),
  deleteEntry: (id: number) => request<{ ok: boolean }>(`/api/entries/${id}`, { method: 'DELETE' }),

  getWater: (date: string) => request<{ ml: number; goalMl: number }>(`/api/water?date=${date}`),
  addWater: (ml: number, date?: string) =>
    request<{ ml: number; goalMl: number }>('/api/water', { method: 'POST', body: JSON.stringify({ ml, date }) }),
  getWeight: () => request<{ series: Array<{ date: string; weight_kg: number }>; currentKg: number | null; targetKg: number | null }>('/api/weight'),
  addWeight: (kg: number) => request<{ ok: boolean }>('/api/weight', { method: 'POST', body: JSON.stringify({ kg }) }),

  dayStats: (date: string) => request<any>(`/api/stats/day?date=${date}`),
  rangeStats: (params: { anchor?: string; from?: string; to?: string } = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => !!v) as string[][]);
    return request<RangeStats>(`/api/stats/range?${qs.toString()}`);
  },
  getReport: (weekStart: string) => request<Report>(`/api/reports/${weekStart}`),
  listReports: () => request<{ weeks: Array<{ weekStart: string; weekEnd: string; label: string }>; reports: Report[]; currentWeek: string }>('/api/reports'),

  getExercises: (params: { q?: string; bodyPart?: string; difficulty?: string; trainingType?: string; source?: string; gender?: string; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return request<{ items: Exercise[]; total: number }>(`/api/exercises?${qs.toString()}`);
  },
  getTaxonomy: () =>
    request<{
      bodyParts: Array<{ id: string; name: string; count: number }>;
      equipments: Array<{ id: string; name: string; count: number }>;
      difficulties: Array<{ id: string; count: number }>;
      trainingTypes: Array<{ id: string; count: number }>;
    }>('/api/exercises/taxonomy'),
  getExercise: (id: number, gender?: string) =>
    request<any>(`/api/exercises/${id}${gender ? `?gender=${gender}` : ''}`),

  getPlan: () => request<{ plan: Plan | null; stats: any }>('/api/workout/plan'),
  generatePlan: (payload: { daysPerWeek: number; level: string; goal?: string; dryRun?: boolean }) =>
    request<{ plan: Plan | any; id?: number; dryRun?: boolean }>('/api/workout/plan/generate', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  addSession: (payload: {
    date: string;
    planId?: number;
    dayIndex?: number;
    title?: string;
    intensity?: number;
    startedAt?: string;
    sets: Array<{ exerciseId: number; exerciseName: string; setIndex: number; weightKg: number; reps: number; done?: boolean }>;
  }) => request<{ ok: boolean; session: any; stats: any }>('/api/workout/sessions', { method: 'POST', body: JSON.stringify(payload) }),
  getSessions: (limit = 20) =>
    request<{ sessions: any[]; stats: any }>(`/api/workout/sessions?limit=${limit}`),

  getMe: () => request<Me>('/api/me'),
  patchMe: (payload: Record<string, unknown>) => request<{ ok: boolean }>('/api/me', { method: 'PATCH', body: JSON.stringify(payload) }),
  recomputeTargets: () => request<any>('/api/me/targets', { method: 'POST' }),

  agentLog: (payload: { text: string; commit?: boolean; date?: string; meal?: string }) =>
    request<AgentResponse>('/api/agent/log', { method: 'POST', body: JSON.stringify(payload) }),
  agentTurns: () => request<{ turns: any[] }>('/api/agent/turns?limit=8')
};
