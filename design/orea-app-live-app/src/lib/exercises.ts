/**
 * 动作库数据层：hasaneyldrm/exercises-dataset（1324 个动作，MIT 数据 / 素材 © Gym visual）
 * 精简版 JSON 放在 public/data/exercises.json，支持本地 /media 与 VITE_MEDIA_CDN 云端加速。
 */
import { resolveMediaUrl } from './api'
import { zhName } from './exerciseNames'
import type { PlanExercise } from './store'

export type Exercise = {
  id: string
  name: string
  body: string
  equip: string
  target: string | null
  group: string | null
  secondary: string[]
  image: string | null
  gif: string | null
  zh: string
  en: string
  attr: string
}

export const BODY_PARTS: { key: string; label: string }[] = [
  { key: 'chest', label: '胸部' },
  { key: 'back', label: '背部' },
  { key: 'shoulders', label: '肩部' },
  { key: 'upper arms', label: '上臂' },
  { key: 'lower arms', label: '前臂' },
  { key: 'waist', label: '核心' },
  { key: 'upper legs', label: '大腿' },
  { key: 'lower legs', label: '小腿' },
  { key: 'cardio', label: '有氧' },
  { key: 'neck', label: '颈部' }
]

export const EQUIP_FILTERS: { key: string; label: string }[] = [
  { key: 'all', label: '全部器械' },
  { key: 'body weight', label: '自重' },
  { key: 'dumbbell', label: '哑铃' },
  { key: 'barbell', label: '杠铃' },
  { key: 'cable', label: '绳索' },
  { key: 'leverage machine', label: '器械' },
  { key: 'band', label: '弹力带' }
]

const BODY_ZH: Record<string, string> = Object.fromEntries(BODY_PARTS.map((b) => [b.key, b.label]))

const EQUIP_ZH: Record<string, string> = {
  'body weight': '自重',
  dumbbell: '哑铃',
  barbell: '杠铃',
  'ez barbell': '曲杆',
  'olympic barbell': '奥林匹克杠',
  cable: '绳索',
  band: '弹力带',
  'resistance band': '弹力带',
  'leverage machine': '器械',
  'smith machine': '史密斯',
  kettlebell: '壶铃',
  weighted: '负重',
  'stability ball': '瑞士球',
  'bosu ball': '波速球',
  assisted: '辅助',
  'sled machine': '雪橇',
  'medicine ball': '药球',
  rope: '绳',
  roller: '泡沫轴',
  'wheel roller': '健腹轮',
  hammer: '锤',
  tire: '轮胎',
  'trap bar': '六角杠',
  'stationary bike': '动感单车',
  'elliptical machine': '椭圆机',
  'stepmill machine': '踏步机',
  'skierg machine': '滑雪机',
  'upper body ergometer': '手摇车'
}

const MUSCLE_ZH: Record<string, string> = {
  pectorals: '胸大肌',
  chest: '胸部',
  lats: '背阔肌',
  traps: '斜方肌',
  'upper back': '上背',
  spine: '竖脊肌',
  delts: '三角肌',
  deltoids: '三角肌',
  biceps: '肱二头肌',
  triceps: '肱三头肌',
  forearms: '前臂',
  abs: '腹肌',
  obliques: '腹斜肌',
  quads: '股四头肌',
  quadriceps: '股四头肌',
  hamstrings: '腘绳肌',
  glutes: '臀大肌',
  calves: '小腿',
  adductors: '内收肌',
  abductors: '外展肌',
  'hip flexors': '髂腰肌',
  'serratus anterior': '前锯肌',
  'cardiovascular system': '心肺',
  'levator scapulae': '肩胛提肌',
  neck: '颈部',
  wrists: '腕部',
  ankles: '踝部',
  hands: '手部',
  feet: '足部',
  'traps (mid-back)': '中背斜方肌',
  'lower back': '下背',
  'upper chest': '上胸',
  rhomboids: '菱形肌',
  core: '核心',
  shoulders: '肩部',
  back: '背部'
}

export const bodyLabel = (k: string | null | undefined) => (k ? BODY_ZH[k] ?? k : '')
export const equipLabel = (k: string | null | undefined) => (k ? EQUIP_ZH[k] ?? k : '')
export const muscleLabel = (k: string | null | undefined) => (k ? MUSCLE_ZH[k] ?? k : '')

let cache: Exercise[] | null = null

export async function loadExercises(): Promise<Exercise[]> {
  if (cache) return cache
  const res = await fetch('/data/exercises.json')
  if (!res.ok) throw new Error(`动作库加载失败：${res.status}`)
  const raw = (await res.json()) as Exercise[]
  cache = raw.map((e) => ({
    ...e,
    image: e.image ? resolveMediaUrl(e.image) : null,
    gif: e.gif ? resolveMediaUrl(e.gif) : null
  }))
  return cache
}

function matchesEquipFilter(equip: string, filterKey: string): boolean {
  if (!filterKey || filterKey === 'all') return true
  if (equip === filterKey) return true
  if (filterKey === 'band') return equip === 'resistance band'
  if (filterKey === 'barbell') return equip === 'ez barbell' || equip === 'olympic barbell' || equip === 'trap bar'
  if (filterKey === 'leverage machine') return equip === 'smith machine' || equip === 'sled machine'
  return false
}

export function filterExercises(
  list: Exercise[],
  opts: { q?: string; body?: string; equip?: string; idsOnly?: string[] } = {}
): Exercise[] {
  const q = (opts.q ?? '').trim().toLowerCase()
  const idSet = opts.idsOnly ? new Set(opts.idsOnly) : null

  return list.filter((e) => {
    if (idSet && !idSet.has(e.id)) return false
    if (opts.body && opts.body !== 'all' && e.body !== opts.body) return false
    if (opts.equip && opts.equip !== 'all' && !matchesEquipFilter(e.equip, opts.equip)) return false
    if (!q) return true

    const zhTitle = zhName(e.name).toLowerCase()
    return (
      zhTitle.includes(q) ||
      e.name.toLowerCase().includes(q) ||
      bodyLabel(e.body).toLowerCase().includes(q) ||
      (e.body ?? '').toLowerCase().includes(q) ||
      equipLabel(e.equip).toLowerCase().includes(q) ||
      (e.equip ?? '').toLowerCase().includes(q) ||
      muscleLabel(e.target).toLowerCase().includes(q) ||
      (e.target ?? '').toLowerCase().includes(q) ||
      muscleLabel(e.group).toLowerCase().includes(q) ||
      e.secondary.some((m) => muscleLabel(m).toLowerCase().includes(q)) ||
      (e.zh ?? '').toLowerCase().includes(q)
    )
  })
}

export function exerciseToPlanItem(ex: Exercise): PlanExercise {
  const isBodyweight = ex.equip === 'body weight' || ex.body === 'cardio'
  return {
    exerciseId: ex.id,
    name: zhName(ex.name),
    en: ex.name,
    img: ex.image ?? '/assets/ex-dumbbell.png',
    sets: 4,
    reps: isBodyweight ? 15 : 10,
    weightKg: isBodyweight ? 0 : ex.equip === 'dumbbell' ? 12 : 20,
    muscle: muscleLabel(ex.target) || bodyLabel(ex.body) || '综合'
  }
}
