import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { SectionHead, Statusbar, Tabbar } from '../components'
import {
  AiCustomPlanModal,
  FitnessCalendarModal,
  ProgramDetailModal,
  RECOMMENDED_PROGRAMS,
  programToWorkoutPlan,
  type RecommendedProgram
} from '../components/FitnessProgramModals'
import { AiCoachSheet, AmbientBackdrop, SharePosterModal } from '../components/LiquidVisuals'
import { resolveMediaUrl } from '../lib/api'
import { triggerHaptic } from '../lib/native'
import {
  BASE_WEEK_DATES,
  TODAY_DATE,
  oreaActions,
  setState,
  useOreaStore,
  type WorkoutLog,
  type WorkoutPlan
} from '../lib/store'
import './workout.css'

type SportCatalogItem = {
  id: string
  label: string
  icon: string
  color: string
  kind: 'strength' | 'walk' | 'cardio'
  kcalPerMin: number
  kmPerMin?: number
  defaultHr: number
}

const SPORT_CATALOG: SportCatalogItem[] = [
  { id: 'indoor-walk', label: '室内步行', icon: '🚶', color: '#3b82f6', kind: 'walk', kcalPerMin: 4.6, kmPerMin: 0.08, defaultHr: 108 },
  { id: 'outdoor-run', label: '户外跑步', icon: '🏃', color: '#f97316', kind: 'cardio', kcalPerMin: 10.2, kmPerMin: 0.16, defaultHr: 148 },
  { id: 'incline-walk', label: '爬坡快走', icon: '⛰️', color: '#10b981', kind: 'walk', kcalPerMin: 7.4, kmPerMin: 0.085, defaultHr: 132 },
  { id: 'badminton', label: '羽毛球', icon: '🏸', color: '#06b6d4', kind: 'cardio', kcalPerMin: 8.6, defaultHr: 142 },
  { id: 'swim', label: '泳池游泳', icon: '🏊', color: '#0ea5e9', kind: 'cardio', kcalPerMin: 9.4, kmPerMin: 0.04, defaultHr: 138 },
  { id: 'yoga', label: '瑜伽拉伸', icon: '🧘', color: '#8b5cf6', kind: 'walk', kcalPerMin: 3.8, defaultHr: 98 },
  { id: 'rope', label: '燃脂跳绳', icon: '🪢', color: '#f43f5e', kind: 'cardio', kcalPerMin: 11.5, defaultHr: 156 },
  { id: 'cycling', label: '户外骑行', icon: '🚴', color: '#22c55e', kind: 'cardio', kcalPerMin: 8.2, kmPerMin: 0.32, defaultHr: 136 },
  { id: 'basketball', label: '篮球对抗', icon: '🏀', color: '#ea580c', kind: 'cardio', kcalPerMin: 9.2, defaultHr: 150 },
  { id: 'tennis', label: '网球练习', icon: '🎾', color: '#84cc16', kind: 'cardio', kcalPerMin: 8.0, defaultHr: 138 },
  { id: 'strength', label: '力量训练', icon: '🏋️', color: '#f87050', kind: 'strength', kcalPerMin: 7.2, defaultHr: 126 },
  { id: 'hiit', label: 'HIIT 间歇', icon: '⚡', color: '#ec4899', kind: 'cardio', kcalPerMin: 11.8, defaultHr: 162 }
]

function inferSportMeta(log: WorkoutLog): { icon: string; color: string; hr: number } {
  const byCategory = SPORT_CATALOG.find((s) => s.id === log.sportCategory || log.title.includes(s.label))
  if (byCategory) {
    return {
      icon: log.sportIcon || byCategory.icon,
      color: byCategory.color,
      hr: log.avgHr || byCategory.defaultHr
    }
  }
  if (log.kind === 'strength') return { icon: log.sportIcon || '🏋️', color: '#f87050', hr: log.avgHr || 124 + log.intensity * 4 }
  if (log.kind === 'walk') return { icon: log.sportIcon || '🚶', color: '#3b82f6', hr: log.avgHr || 104 + log.intensity * 5 }
  return { icon: log.sportIcon || '🏃', color: '#f97316', hr: log.avgHr || 132 + log.intensity * 5 }
}

function buildHeartRateSeries(avgHr: number, intensity: number): number[] {
  const peak = Math.min(188, avgHr + 12 + intensity * 3)
  const warm = Math.max(84, avgHr - 24)
  const cool = Math.max(90, avgHr - 18)
  return [
    warm,
    Math.round((warm + avgHr) / 2),
    avgHr - 4,
    avgHr + 6,
    peak - 4,
    peak,
    avgHr + 8,
    peak - 2,
    avgHr + 5,
    avgHr - 2,
    Math.round((avgHr + cool) / 2),
    cool
  ]
}

function buildHrZones(avgHr: number): { label: string; range: string; pct: number; color: string }[] {
  if (avgHr >= 148) {
    return [
      { label: '极限区', range: '165+', pct: 16, color: '#ef4444' },
      { label: '无氧耐力', range: '150-164', pct: 34, color: '#f97316' },
      { label: '有氧强化', range: '135-149', pct: 30, color: '#f59e0b' },
      { label: '燃脂区间', range: '115-134', pct: 14, color: '#22c55e' },
      { label: '热身恢复', range: '<115', pct: 6, color: '#3b82f6' }
    ]
  }
  if (avgHr >= 125) {
    return [
      { label: '极限区', range: '165+', pct: 4, color: '#ef4444' },
      { label: '无氧耐力', range: '150-164', pct: 14, color: '#f97316' },
      { label: '有氧强化', range: '135-149', pct: 32, color: '#f59e0b' },
      { label: '燃脂区间', range: '115-134', pct: 38, color: '#22c55e' },
      { label: '热身恢复', range: '<115', pct: 12, color: '#3b82f6' }
    ]
  }
  return [
    { label: '极限区', range: '165+', pct: 0, color: '#ef4444' },
    { label: '无氧耐力', range: '150-164', pct: 4, color: '#f97316' },
    { label: '有氧强化', range: '135-149', pct: 14, color: '#f59e0b' },
    { label: '燃脂区间', range: '115-134', pct: 48, color: '#22c55e' },
    { label: '热身恢复', range: '<115', pct: 34, color: '#3b82f6' }
  ]
}

function formatPace(durationMin: number, distanceKm?: number): string {
  if (!distanceKm || distanceKm <= 0) return '—'
  const paceMin = durationMin / distanceKm
  const mins = Math.floor(paceMin)
  const secs = Math.round((paceMin - mins) * 60)
  return `${mins}'${String(secs).padStart(2, '0')}"/km`
}

export default function Workout() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const store = useOreaStore()
  const { plan, workoutLogs, selectedDate, profile } = store

  const activeTab = params.get('tab') === 'history' ? 'history' : 'plan'
  const qDay = params.get('day')

  const [viewMode, setViewMode] = useState<'sport' | 'fitness'>(() =>
    params.get('view') === 'fitness' || params.get('tab') === 'plan' || params.get('tab') === 'history'
      ? 'fitness'
      : 'sport'
  )
  const [statsRange, setStatsRange] = useState<'week' | 'month'>('week')
  const [selectedProgram, setSelectedProgram] = useState<RecommendedProgram | null>(null)
  const [customPlanModalOpen, setCustomPlanModalOpen] = useState(false)
  const [fitnessCalendarOpen, setFitnessCalendarOpen] = useState(false)
  const [detailLog, setDetailLog] = useState<WorkoutLog | null>(null)
  const [shareOpts, setShareOpts] = useState({
    progress: true,
    hrChart: true,
    hrZones: true
  })

  const [idx, setIdx] = useState(() => {
    if (qDay) {
      const byDay = BASE_WEEK_DATES.findIndex((d) => d.d === qDay)
      if (byDay >= 0) return byDay
    }
    const bySelected = BASE_WEEK_DATES.findIndex((d) => d.date === selectedDate)
    return bySelected >= 0 ? bySelected : 4
  })

  const [posterOpen, setPosterOpen] = useState(false)
  const [coachOpen, setCoachOpen] = useState(false)
  const [shareCodeOpen, setShareCodeOpen] = useState(false)
  const [importInput, setImportInput] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [quickLogOpen, setQuickLogOpen] = useState(false)

  useEffect(() => {
    if (params.get('quick') === 'log') {
      setQuickLogOpen(true)
      const next = new URLSearchParams(params)
      next.delete('quick')
      setParams(next, { replace: true })
    }
  }, [params, setParams])
  const [quickSportId, setQuickSportId] = useState<string>('outdoor-run')
  const [quickTitle, setQuickTitle] = useState('户外跑步')
  const [quickMin, setQuickMin] = useState(30)
  const [quickCustomKcal, setQuickCustomKcal] = useState<string>('')
  const [quickCustomKm, setQuickCustomKm] = useState<string>('')

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600)
  }

  const weekMeta = BASE_WEEK_DATES[idx] ?? BASE_WEEK_DATES[4]
  const activeDate = weekMeta.date
  const planDay = plan.days[idx] ?? plan.days[4]
  const isTraining = planDay.enabled && planDay.exercises.length > 0

  const trainDaysCount = useMemo(() => plan.days.filter((d) => d.enabled).length, [plan.days])
  const progressPct = Math.min(100, Math.round((plan.completedSessions / Math.max(1, plan.totalSessions)) * 100))

  const dayStrengthLogs = useMemo(
    () => workoutLogs.filter((l) => l.date === activeDate && l.kind === 'strength'),
    [workoutLogs, activeDate]
  )

  const totalPlannedSets = useMemo(
    () => planDay.exercises.reduce((sum, e) => sum + e.sets, 0),
    [planDay.exercises]
  )

  const estMinutes = planDay.estimatedMin || Math.max(30, planDay.exercises.length * 15)

  const dayTag = !isTraining
    ? '休息'
    : activeDate === TODAY_DATE
      ? dayStrengthLogs.length > 0
        ? '今天 · 已打卡'
        : '今天'
      : dayStrengthLogs.length > 0
        ? '已完成'
        : activeDate < TODAY_DATE
          ? '未打卡'
          : '未开始'

  const dayDesc = isTraining
    ? `${planDay.exercises.length} 个动作 · ${totalPlannedSets} 组 · 约 ${estMinutes} 分钟`
    : '今天不赶进度，给肌肉恢复和超量补偿的时间'

  const dayStats: [string, string, string][] = useMemo(() => {
    if (dayStrengthLogs.length > 0 && activeDate !== TODAY_DATE) {
      const sets = dayStrengthLogs.reduce((s, l) => s + l.completedSets, 0)
      const volT = (dayStrengthLogs.reduce((s, l) => s + l.totalVolumeKg, 0) / 1000).toFixed(2)
      const mins = dayStrengthLogs.reduce((s, l) => s + l.durationMin, 0)
      return [
        [String(planDay.exercises.length || sets), '动作', '完成动作'],
        [volT, 't', '总容量'],
        [String(mins), 'min', '训练时长']
      ]
    }
    if (isTraining) {
      return [
        [String(planDay.exercises.length), '动作', '计划动作'],
        [String(totalPlannedSets), '组', '计划组数'],
        [String(estMinutes), 'min', '预计时长']
      ]
    }
    const anyLogs = workoutLogs.filter((l) => l.date === activeDate)
    const walkMin = anyLogs.reduce((s, l) => s + l.durationMin, 0)
    const walkKcal = anyLogs.reduce((s, l) => s + l.kcal, 0)
    return [
      [String(anyLogs.length), '次', '活动记录'],
      [String(walkKcal), 'kcal', '运动消耗'],
      [String(walkMin), 'min', '活动时长']
    ]
  }, [dayStrengthLogs, activeDate, isTraining, planDay.exercises.length, totalPlannedSets, estMinutes, workoutLogs])

  // 动态推算下一个 enabled === true 的训练日
  const nextTrainInfo = useMemo(() => {
    for (let offset = 1; offset <= 7; offset++) {
      const candidateIdx = (idx + offset) % 7
      const candidateDay = plan.days[candidateIdx]
      if (candidateDay && candidateDay.enabled && candidateDay.exercises.length > 0) {
        return {
          dayIdx: candidateIdx,
          meta: BASE_WEEK_DATES[candidateIdx],
          planDay: candidateDay
        }
      }
    }
    return null
  }, [idx, plan.days])

  const historySummary = useMemo(() => {
    const totalCount = workoutLogs.length
    const totalTons = (workoutLogs.reduce((s, l) => s + l.totalVolumeKg, 0) / 1000).toFixed(1)
    const totalKcal = workoutLogs.reduce((s, l) => s + l.kcal, 0)
    const totalMin = workoutLogs.reduce((s, l) => s + l.durationMin, 0)
    return { totalCount, totalTons, totalKcal, totalMin }
  }, [workoutLogs])

  const switchTab = (tab: 'plan' | 'history') => (e: React.MouseEvent) => {
    e.preventDefault()
    void triggerHaptic('tick')
    const next = new URLSearchParams(params)
    if (tab === 'history') next.set('tab', 'history')
    else next.delete('tab')
    setParams(next, { replace: true })
  }

  const pickDay = (i: number) => (e: React.MouseEvent) => {
    e.preventDefault()
    void triggerHaptic('tick')
    setIdx(i)
    oreaActions.setSelectedDate(BASE_WEEK_DATES[i].date)
  }

  const handleStartTraining = () => {
    void triggerHaptic('medium')
    oreaActions.startSession({ dayIndex: idx, date: activeDate })
    navigate('/session')
  }

  const handleSwapExercise = (e: React.MouseEvent) => {
    e.preventDefault()
    void triggerHaptic('light')
    if (isTraining) {
      oreaActions.setPickerContext({ source: 'workout', dayIndex: idx })
      navigate('/library?mode=pick')
    } else {
      navigate('/library')
    }
  }

  const handleApplyAiPlan = () => {
    const isLoss = profile.goalWeightKg <= profile.currentWeightKg
    const smartPlan: WorkoutPlan = {
      ...plan,
      id: `plan-ai-${Date.now()}`,
      name: isLoss ? 'AI 四分化燃脂塑形计划' : 'AI 四分化增肌突破计划',
      mode: 'fixed',
      defaultRestSec: isLoss ? 75 : 90,
      note: `由 Orea AI 教练根据当前 ${profile.currentWeightKg}kg → 目标 ${profile.goalWeightKg}kg 智能生成，每周 4 练。`,
      weekNumber: 1,
      totalWeeks: 8,
      days: [
        {
          dayIndex: 0,
          weekday: '一',
          enabled: true,
          title: '上肢推力与胸肩',
          level: '智能定制',
          estimatedMin: 55,
          exercises: [
            { exerciseId: '0025', name: '杠铃卧推', en: 'Barbell bench press', img: '/assets/ex-barbell.png', sets: 4, reps: isLoss ? 12 : 8, weightKg: 35, muscle: '胸大肌' },
            { exerciseId: '0314', name: '上斜哑铃推举', en: 'Incline dumbbell press', img: '/assets/ex-pushup.png', sets: 4, reps: 12, weightKg: 14, muscle: '上胸' },
            { exerciseId: '0334', name: '哑铃侧平举', en: 'Dumbbell lateral raise', img: '/assets/ex-dumbbell.png', sets: 4, reps: 15, weightKg: 8, muscle: '三角肌中束' },
            { exerciseId: '0201', name: '绳索下压', en: 'Cable pushdown', img: '/assets/ex-rope.png', sets: 3, reps: 15, weightKg: 20, muscle: '肱三头肌' }
          ]
        },
        { dayIndex: 1, weekday: '二', enabled: false, title: '休息日', level: '恢复', estimatedMin: 0, exercises: [] },
        {
          dayIndex: 2,
          weekday: '三',
          enabled: true,
          title: '背部宽度与厚度',
          level: '智能定制',
          estimatedMin: 60,
          exercises: [
            { exerciseId: '0150', name: '高位下拉', en: 'Cable bar lateral pulldown', img: '/assets/ex-stretch.png', sets: 4, reps: 12, weightKg: 35, muscle: '背阔肌' },
            { exerciseId: '0027', name: '杠铃划船', en: 'Barbell bent over row', img: '/assets/ex-barbell.png', sets: 4, reps: 10, weightKg: 25, muscle: '背部' },
            { exerciseId: '0292', name: '单臂哑铃划船', en: 'Dumbbell one arm bent-over row', img: '/assets/ex-dumbbell.png', sets: 3, reps: 12, weightKg: 16, muscle: '背阔肌' },
            { exerciseId: '0203', name: '面拉', en: 'Cable rear delt row', img: '/assets/ex-rope.png', sets: 3, reps: 15, weightKg: 15, muscle: '三角肌后束' }
          ]
        },
        { dayIndex: 3, weekday: '四', enabled: false, title: '休息日', level: '恢复', estimatedMin: 0, exercises: [] },
        {
          dayIndex: 4,
          weekday: '五',
          enabled: true,
          title: '臀腿代谢强化日',
          level: '智能定制',
          estimatedMin: 65,
          exercises: [
            { exerciseId: '0043', name: '杠铃深蹲', en: 'Barbell full squat', img: '/assets/ex-barbell.png', sets: 4, reps: 10, weightKg: 55, muscle: '股四头肌' },
            { exerciseId: '0085', name: '罗马尼亚硬拉', en: 'Barbell romanian deadlift', img: '/assets/ex-barbell.png', sets: 4, reps: 10, weightKg: 45, muscle: '腘绳肌' },
            { exerciseId: '0585', name: '器械腿举', en: 'Sled 45° leg press', img: '/assets/ex-stretch.png', sets: 4, reps: 12, weightKg: 90, muscle: '股四头肌' },
            { exerciseId: '0417', name: '站姿提踵', en: 'Standing calf raise', img: '/assets/ex-rope.png', sets: 3, reps: 15, weightKg: 30, muscle: '小腿' }
          ]
        },
        {
          dayIndex: 5,
          weekday: '六',
          enabled: true,
          title: '肩臂雕刻与核心',
          level: '智能定制',
          estimatedMin: 45,
          exercises: [
            { exerciseId: '0405', name: '哑铃肩上推举', en: 'Dumbbell seated shoulder press', img: '/assets/ex-dumbbell.png', sets: 4, reps: 10, weightKg: 14, muscle: '三角肌' },
            { exerciseId: '0308', name: '哑铃飞鸟', en: 'Dumbbell fly', img: '/assets/ex-dumbbell.png', sets: 3, reps: 12, weightKg: 10, muscle: '胸大肌' },
            { exerciseId: '0662', name: '俯卧撑', en: 'Push-up', img: '/assets/ex-pushup.png', sets: 3, reps: 15, weightKg: 0, muscle: '胸大肌' }
          ]
        },
        { dayIndex: 6, weekday: '日', enabled: false, title: '休息日', level: '恢复', estimatedMin: 0, exercises: [] }
      ]
    }
    oreaActions.savePlan(smartPlan)
    void triggerHaptic('success')
    setCoachOpen(false)
    showToast('已应用 AI 智能四分化训练计划')
  }

  const currentShareCode = useMemo(() => (shareCodeOpen ? oreaActions.exportSharePlanCode() : ''), [shareCodeOpen, plan])

  const handleCopyShareCode = async () => {
    const code = oreaActions.exportSharePlanCode()
    try {
      await navigator.clipboard.writeText(code)
      void triggerHaptic('success')
      showToast('计划分享码已复制到剪贴板')
    } catch {
      setImportInput(code)
      showToast('已生成分享码，可长按输入框复制')
    }
  }

  const handleImportShareCode = () => {
    if (!importInput.trim()) {
      showToast('请先粘贴 OREA- 开头的分享码')
      return
    }
    const ok = oreaActions.importSharePlanCode(importInput)
    if (ok) {
      void triggerHaptic('success')
      setShareCodeOpen(false)
      setImportInput('')
      showToast('训练计划导入成功')
    } else {
      void triggerHaptic('warning')
      showToast('分享码格式无效，请检查后重试')
    }
  }

  const selectedSport = useMemo(
    () => SPORT_CATALOG.find((s) => s.id === quickSportId) ?? SPORT_CATALOG[1],
    [quickSportId]
  )

  const sportStats = useMemo(() => {
    const weekDates = BASE_WEEK_DATES.map((d) => d.date)
    const weekDateSet = new Set<string>(weekDates)
    const currentMonthPrefix = activeDate.slice(0, 7)

    const scopedLogs =
      statsRange === 'week'
        ? workoutLogs.filter((l) => weekDateSet.has(l.date))
        : workoutLogs.filter((l) => l.date.startsWith(currentMonthPrefix))

    const effectiveLogs = scopedLogs.length > 0 ? scopedLogs : workoutLogs
    const totalKcal = effectiveLogs.reduce((s, l) => s + l.kcal, 0)
    const totalMin = effectiveLogs.reduce((s, l) => s + l.durationMin, 0)
    const daysDivisor = statsRange === 'week' ? 7 : 30
    const avgDailyKcal = Math.round(totalKcal / daysDivisor)

    const weightedHrSum = effectiveLogs.reduce((s, l) => {
      const m = inferSportMeta(l)
      return s + m.hr * Math.max(1, l.durationMin)
    }, 0)
    const avgHr = totalMin > 0 ? Math.round(weightedHrSum / totalMin) : 132

    const weekDayBuckets = BASE_WEEK_DATES.map((d) => {
      const logs = workoutLogs.filter((l) => l.date === d.date)
      const kcal = logs.reduce((s, l) => s + l.kcal, 0)
      const primary = logs[0] ? inferSportMeta(logs[0]) : null
      return {
        ...d,
        logs,
        kcal,
        primary
      }
    })

    const weekActiveCount = weekDayBuckets.filter((b) => b.logs.length > 0).length

    const chartBars =
      statsRange === 'week'
        ? weekDayBuckets.map((b) => ({
            key: b.date,
            label: `周${b.w}`,
            kcal: b.kcal,
            active: b.date === activeDate
          }))
        : [0, 1, 2, 3].map((wk) => {
            const startDay = wk * 7 + 1
            const endDay = wk === 3 ? 31 : (wk + 1) * 7
            const wkKcal = workoutLogs
              .filter((l) => {
                if (!l.date.startsWith(currentMonthPrefix)) return false
                const dayNum = Number(l.date.slice(8, 10))
                return dayNum >= startDay && dayNum <= endDay
              })
              .reduce((s, l) => s + l.kcal, 0)
            return {
              key: `wk-${wk}`,
              label: `第${wk + 1}周`,
              kcal: wkKcal,
              active: wk === 1
            }
          })

    const maxBarKcal = Math.max(200, ...chartBars.map((b) => b.kcal))

    return {
      totalKcal,
      totalMin,
      avgDailyKcal,
      avgHr,
      weekDayBuckets,
      weekActiveCount,
      chartBars,
      maxBarKcal,
      count: effectiveLogs.length
    }
  }, [workoutLogs, statsRange, activeDate])

  const handleSaveQuickWorkout = () => {
    const sport = selectedSport
    const estKcal = Math.round(quickMin * sport.kcalPerMin)
    const kcal = quickCustomKcal.trim() ? Math.max(10, Math.round(Number(quickCustomKcal) || estKcal)) : estKcal
    const estKm = sport.kmPerMin ? Math.round(quickMin * sport.kmPerMin * 10) / 10 : undefined
    const distanceKm = quickCustomKm.trim()
      ? Math.max(0.1, Math.round((Number(quickCustomKm) || 0) * 10) / 10)
      : estKm
    const volume = sport.kind === 'strength' ? quickMin * 55 : 0
    const sets = sport.kind === 'strength' ? Math.max(4, Math.round(quickMin / 3.5)) : 1
    const newLog: WorkoutLog = {
      id: `wl-${Date.now()}`,
      date: activeDate,
      weekdayLabel: `周${weekMeta.w}`,
      title: quickTitle.trim() || sport.label,
      kind: sport.kind,
      durationMin: quickMin,
      completedSets: sets,
      totalVolumeKg: volume,
      distanceKm,
      avgHr: sport.defaultHr,
      sportIcon: sport.icon,
      sportCategory: sport.id,
      kcal,
      intensity: sport.defaultHr >= 150 ? 4 : sport.defaultHr >= 130 ? 3 : 2
    }
    setState((s) => {
      const prevM = s.metricsByDate[activeDate] ?? {
        steps: 6842,
        waterMl: 1400,
        sleepMin: 432,
        weightKg: s.profile.currentWeightKg,
        extraBurnKcal: 0
      }
      return {
        ...s,
        workoutLogs: [newLog, ...s.workoutLogs],
        metricsByDate: {
          ...s.metricsByDate,
          [activeDate]: { ...prevM, extraBurnKcal: prevM.extraBurnKcal + kcal }
        }
      }
    })
    void triggerHaptic('success')
    setQuickLogOpen(false)
    setQuickCustomKcal('')
    setQuickCustomKm('')
    showToast(`已记录「${newLog.title}」· 消耗 ${kcal} kcal`)
  }

  const handleExportWorkoutDetailPng = (log: WorkoutLog) => {
    const meta = inferSportMeta(log)
    const activeKcal = Math.round(log.kcal * 0.84)
    const monthPrefix = log.date.slice(0, 7)
    const monthTotalKcal = Math.max(
      log.kcal,
      workoutLogs.filter((l) => l.date.startsWith(monthPrefix)).reduce((s, l) => s + l.kcal, 0)
    )
    const contribPct = Math.min(100, Math.round((log.kcal / monthTotalKcal) * 100))
    const series = buildHeartRateSeries(meta.hr, log.intensity)
    const zones = buildHrZones(meta.hr)

    const canvas = document.createElement('canvas')
    canvas.width = 780
    canvas.height = 1120
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const bgGrad = ctx.createLinearGradient(0, 0, 780, 1120)
    bgGrad.addColorStop(0, '#0f172a')
    bgGrad.addColorStop(1, '#1e293b')
    ctx.fillStyle = bgGrad
    ctx.fillRect(0, 0, 780, 1120)

    ctx.fillStyle = meta.color
    ctx.globalAlpha = 0.16
    ctx.beginPath()
    ctx.arc(660, 120, 220, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1

    ctx.fillStyle = 'rgba(255,255,255,0.68)'
    ctx.font = '600 22px system-ui, -apple-system, sans-serif'
    ctx.fillText(`OREA SPORT · ${log.date} ${log.weekdayLabel}`, 48, 72)

    ctx.fillStyle = '#ffffff'
    ctx.font = '800 44px system-ui, -apple-system, sans-serif'
    ctx.fillText(`${meta.icon} ${log.title}`, 48, 134)

    const metrics: [string, string][] = [
      ['运动时长', `${log.durationMin} min`],
      ['总消耗 / 动态', `${log.kcal} / ${activeKcal} kcal`],
      [log.distanceKm ? '运动距离' : '训练容量', log.distanceKm ? `${log.distanceKm} km` : `${log.totalVolumeKg} kg`],
      [log.distanceKm ? '平均配速' : '平均心率', log.distanceKm ? formatPace(log.durationMin, log.distanceKm) : `${meta.hr} bpm`]
    ]
    metrics.forEach(([k, v], i) => {
      const col = i % 2
      const row = Math.floor(i / 2)
      const x = 48 + col * 352
      const y = 178 + row * 124
      ctx.fillStyle = 'rgba(255,255,255,0.08)'
      ctx.beginPath()
      ctx.roundRect(x, y, 332, 106, 22)
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.62)'
      ctx.font = '500 20px system-ui, -apple-system, sans-serif'
      ctx.fillText(k, x + 22, y + 38)
      ctx.fillStyle = '#ffffff'
      ctx.font = '800 32px system-ui, -apple-system, sans-serif'
      ctx.fillText(v, x + 22, y + 82)
    })

    let cursorY = 450

    if (shareOpts.progress) {
      ctx.fillStyle = 'rgba(255,255,255,0.08)'
      ctx.beginPath()
      ctx.roundRect(48, cursorY, 684, 118, 22)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = '700 24px system-ui, -apple-system, sans-serif'
      ctx.fillText(`本月消耗贡献 · ${contribPct}%`, 72, cursorY + 42)
      ctx.fillStyle = 'rgba(255,255,255,0.16)'
      ctx.beginPath()
      ctx.roundRect(72, cursorY + 66, 636, 20, 10)
      ctx.fill()
      ctx.fillStyle = meta.color
      ctx.beginPath()
      ctx.roundRect(72, cursorY + 66, Math.max(24, (636 * contribPct) / 100), 20, 10)
      ctx.fill()
      cursorY += 144
    }

    if (shareOpts.hrChart) {
      ctx.fillStyle = 'rgba(255,255,255,0.08)'
      ctx.beginPath()
      ctx.roundRect(48, cursorY, 684, 204, 22)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = '700 24px system-ui, -apple-system, sans-serif'
      ctx.fillText(`心率曲线 · 平均 ${meta.hr} bpm`, 72, cursorY + 40)

      const minV = Math.min(...series) - 10
      const maxV = Math.max(...series) + 10
      ctx.strokeStyle = '#fb7185'
      ctx.lineWidth = 5
      ctx.beginPath()
      series.forEach((v, i) => {
        const px = 76 + (i / (series.length - 1)) * 628
        const py = cursorY + 176 - ((v - minV) / Math.max(1, maxV - minV)) * 108
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      })
      ctx.stroke()
      cursorY += 228
    }

    if (shareOpts.hrZones) {
      ctx.fillStyle = 'rgba(255,255,255,0.08)'
      ctx.beginPath()
      ctx.roundRect(48, cursorY, 684, 210, 22)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = '700 24px system-ui, -apple-system, sans-serif'
      ctx.fillText('心率区间分布', 72, cursorY + 38)
      zones.forEach((z, i) => {
        const y = cursorY + 60 + i * 28
        ctx.fillStyle = 'rgba(255,255,255,0.75)'
        ctx.font = '500 18px system-ui, -apple-system, sans-serif'
        ctx.fillText(`${z.label}`, 72, y + 14)
        ctx.fillStyle = 'rgba(255,255,255,0.14)'
        ctx.beginPath()
        ctx.roundRect(176, y + 2, 440, 14, 7)
        ctx.fill()
        ctx.fillStyle = z.color
        ctx.beginPath()
        ctx.roundRect(176, y + 2, Math.max(8, (440 * z.pct) / 100), 14, 7)
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.fillText(`${z.pct}%`, 632, y + 14)
      })
    }

    const url = canvas.toDataURL('image/png')
    const a = document.createElement('a')
    a.href = url
    a.download = `orea-workout-${log.date}.png`
    a.click()
    void triggerHaptic('success')
    showToast('运动详情分享卡已导出 PNG')
  }

  const posterArgs = useMemo(
    () => ({
      badge: 'OREA · 训练课表分享',
      title: plan.name,
      subtitle: `${planDay.title} · 每周 ${trainDaysCount} 练`,
      primaryStat: `${plan.completedSessions}/${plan.totalSessions}`,
      primaryUnit: `已完成课次 · 第 ${plan.weekNumber} 周`,
      stats: [
        { label: '今日焦点', value: planDay.title },
        { label: '计划动作', value: `${planDay.exercises.length} 个动作` },
        { label: '组间休息', value: `${plan.defaultRestSec} 秒` },
        { label: '累计打卡', value: `${workoutLogs.length} 次记录` }
      ],
      accent: '#f87050'
    }),
    [plan, planDay, trainDaysCount, workoutLogs.length]
  )

  return (
    <>
      <div className="screen p-workout">
        <AmbientBackdrop mood="coral" />
        <Statusbar />

        {toast ? (
          <div
            role="status"
            style={{
              position: 'fixed',
              top: 60,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 90,
              background: 'rgba(11, 26, 51, 0.92)',
              color: '#fff',
              padding: '9px 16px',
              borderRadius: '999px',
              fontSize: 'var(--fs-12)',
              fontWeight: 600,
              boxShadow: 'var(--shadow-md)',
              whiteSpace: 'nowrap'
            }}
          >
            {toast}
          </div>
        ) : null}

        <div className="topbar">
          <div className="topbar-row">
            <div
              role="tablist"
              aria-label="运动与健身双视角切换"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: 4,
                borderRadius: 999,
                background: 'rgba(11, 26, 51, 0.06)'
              }}
            >
              {(
                [
                  ['sport', '运动'],
                  ['fitness', '健身']
                ] as const
              ).map(([m, label]) => {
                const active = viewMode === m
                return (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      void triggerHaptic('tick')
                      setViewMode(m)
                    }}
                    style={{
                      height: 34,
                      padding: '0 16px',
                      borderRadius: 999,
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: 'var(--fs-15)',
                      fontWeight: active ? 800 : 600,
                      background: active ? '#fff' : 'transparent',
                      color: active ? 'var(--ink)' : 'var(--muted)',
                      boxShadow: active ? '0 2px 8px rgba(11, 26, 51, 0.08)' : 'none',
                      transition: 'all .18s ease'
                    }}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
            <div className="top-actions">
              {viewMode === 'fitness' ? (
                <button
                  type="button"
                  onClick={() => {
                    void triggerHaptic('light')
                    setFitnessCalendarOpen(true)
                  }}
                  style={{
                    height: 34,
                    padding: '0 12px',
                    borderRadius: 999,
                    border: '1px solid var(--line)',
                    background: 'var(--surface)',
                    color: 'var(--ink)',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  📅 健身日历
                </button>
              ) : (
                <button
                  type="button"
                  className="dot-btn"
                  aria-label="快速记录运动"
                  onClick={() => {
                    void triggerHaptic('light')
                    setQuickLogOpen(true)
                  }}
                >
                  <span style={{ fontSize: 18, fontWeight: 700, lineHeight: 1 }}>＋</span>
                </button>
              )}
              <Link className="dot-btn" to="/insights" aria-label="训练分布">
                <svg width="19" height="19" aria-hidden="true">
                  <use href="/icons.svg#chart"></use>
                </svg>
              </Link>
              <button
                type="button"
                className="dot-btn"
                aria-label="分享计划"
                onClick={() => {
                  void triggerHaptic('light')
                  setPosterOpen(true)
                }}
              >
                <svg width="18" height="18" aria-hidden="true">
                  <use href="/icons.svg#share"></use>
                </svg>
              </button>
            </div>
          </div>

          {viewMode === 'fitness' ? (
            <>
              <nav className="tabs" aria-label="训练分栏">
                <a
                  href="#history"
                  aria-current={activeTab === 'history' ? 'page' : undefined}
                  onClick={switchTab('history')}
                >
                  健身记录
                </a>
                <a
                  href="#plan"
                  aria-current={activeTab === 'plan' ? 'page' : undefined}
                  onClick={switchTab('plan')}
                >
                  训练计划
                </a>
                <Link to="/library">全部动作</Link>
              </nav>

              <div className="week" aria-label="本周">
                {BASE_WEEK_DATES.map((d, i) => {
                  const enabled = plan.days[i]?.enabled
                  return (
                    <a
                      key={d.date}
                      className={i === idx ? 'day on' : 'day'}
                      data-day={d.d}
                      href={`#day-${d.d}`}
                      aria-current={i === idx ? 'date' : undefined}
                      onClick={pickDay(i)}
                    >
                      <span className="day-w">{d.w}</span>
                      <span className="day-n">{d.d}</span>
                      <i
                        className="day-d"
                        style={
                          enabled && i !== idx
                            ? { background: 'var(--c-burn)', width: 5, height: 5 }
                            : undefined
                        }
                      ></i>
                    </a>
                  )
                })}
              </div>
            </>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingTop: 6
              }}
            >
              <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                有氧 · 球类 · 步行与心率统计
              </span>
              <div
                style={{
                  display: 'inline-flex',
                  gap: 4,
                  padding: 3,
                  borderRadius: 999,
                  background: 'rgba(11, 26, 51, 0.06)'
                }}
              >
                {(
                  [
                    ['week', '按周查看'],
                    ['month', '按月查看']
                  ] as const
                ).map(([r, label]) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      void triggerHaptic('tick')
                      setStatsRange(r)
                    }}
                    style={{
                      height: 28,
                      padding: '0 10px',
                      borderRadius: 999,
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: 11,
                      fontWeight: statsRange === r ? 700 : 500,
                      background: statsRange === r ? '#fff' : 'transparent',
                      color: statsRange === r ? 'var(--ink)' : 'var(--muted)'
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {viewMode === 'sport' ? (
          <main className="content">
            {/* 🔥 运动消耗柱状图卡片 */}
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)', fontWeight: 600 }}>
                    🔥 {statsRange === 'week' ? '本周运动消耗' : '本月运动消耗'}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                    <b className="num" style={{ fontSize: 30, lineHeight: 1.05, color: 'var(--ink)' }}>
                      {sportStats.totalKcal.toLocaleString()}
                    </b>
                    <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>kcal</span>
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--c-burn)',
                    background: 'var(--c-burn-soft)',
                    padding: '4px 10px',
                    borderRadius: 999
                  }}
                >
                  日均 {sportStats.avgDailyKcal} kcal
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${sportStats.chartBars.length}, 1fr)`,
                  gap: 8,
                  alignItems: 'end',
                  height: 118,
                  paddingTop: 14
                }}
              >
                {sportStats.chartBars.map((bar) => {
                  const pct = bar.kcal > 0 ? Math.max(12, Math.round((bar.kcal / sportStats.maxBarKcal) * 100)) : 4
                  return (
                    <div
                      key={bar.key}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 6,
                        height: '100%',
                        justifyContent: 'flex-end'
                      }}
                    >
                      <span className="num" style={{ fontSize: 10, color: bar.kcal > 0 ? 'var(--ink-soft)' : 'transparent' }}>
                        {bar.kcal}
                      </span>
                      <div
                        style={{
                          width: '100%',
                          maxWidth: 26,
                          height: `${pct}%`,
                          borderRadius: '8px 8px 4px 4px',
                          background:
                            bar.kcal > 0
                              ? bar.active
                                ? 'linear-gradient(180deg, #ff6b4a 0%, #f87050 100%)'
                                : 'linear-gradient(180deg, rgba(248,112,80,.78) 0%, rgba(248,112,80,.42) 100%)'
                              : 'rgba(11, 26, 51, 0.07)',
                          transition: 'height .25s ease'
                        }}
                      />
                      <span style={{ fontSize: 11, color: bar.active ? 'var(--ink)' : 'var(--muted)', fontWeight: bar.active ? 700 : 500 }}>
                        {bar.label}
                      </span>
                    </div>
                  )
                })}
              </div>
            </section>

            {/* 双列指标卡：运动时长 + 平均心率 */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)', fontWeight: 600 }}>🕒 运动时长</span>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                  <b className="num" style={{ fontSize: 22, color: 'var(--ink)' }}>
                    {Math.floor(sportStats.totalMin / 60)}小时 {sportStats.totalMin % 60}分钟
                  </b>
                </div>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                  {statsRange === 'week' ? '9月14日 - 9月20日' : '2026年9月'} · 共 {sportStats.count} 次
                </span>
              </section>

              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)', fontWeight: 600 }}>💗 平均心率</span>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                  <b className="num" style={{ fontSize: 24, color: '#e11d48' }}>
                    {sportStats.avgHr}
                  </b>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>bpm</span>
                </div>
                <span style={{ fontSize: 11, color: '#e11d48', fontWeight: 600 }}>
                  {sportStats.avgHr >= 145 ? '高效有氧区' : sportStats.avgHr >= 120 ? '黄金燃脂区' : '轻松恢复区'}
                </span>
              </section>
            </div>

            {/* 📅 7 日彩色运动图标打卡条 */}
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <b style={{ fontSize: 'var(--fs-15)' }}>📅 本周已运动 {sportStats.weekActiveCount} 次</b>
                <button
                  type="button"
                  className="btn btn-soft"
                  style={{ height: 30, padding: '0 10px', fontSize: 11, borderRadius: 999 }}
                  onClick={() => {
                    void triggerHaptic('light')
                    setQuickLogOpen(true)
                  }}
                >
                  + 记录运动
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
                {sportStats.weekDayBuckets.map((b) => (
                  <button
                    key={b.date}
                    type="button"
                    onClick={() => {
                      void triggerHaptic('tick')
                      if (b.logs[0]) {
                        setDetailLog(b.logs[0])
                      } else {
                        const targetIdx = BASE_WEEK_DATES.findIndex((d) => d.date === b.date)
                        if (targetIdx >= 0) setIdx(targetIdx)
                        setQuickLogOpen(true)
                      }
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 5,
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      cursor: 'pointer'
                    }}
                  >
                    <span style={{ fontSize: 11, color: 'var(--muted)' }}>{b.w}</span>
                    <span
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: '50%',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: b.primary ? 17 : 12,
                        background: b.primary ? `${b.primary.color}1F` : 'rgba(11,26,51,0.04)',
                        border: b.primary ? `1.5px solid ${b.primary.color}` : '1.5px dashed rgba(11,26,51,0.14)',
                        color: 'var(--muted)'
                      }}
                    >
                      {b.primary ? b.primary.icon : '·'}
                    </span>
                    <span className="num" style={{ fontSize: 10, color: b.kcal > 0 ? 'var(--ink-soft)' : 'var(--muted-2)' }}>
                      {b.kcal > 0 ? `${b.kcal}` : '休'}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <SectionHead title={`运动记录明细（${workoutLogs.length}）`} href="/insights" more="更多洞察" />

            <section className="card ex-list">
              {workoutLogs.map((log) => {
                const meta = inferSportMeta(log)
                return (
                  <div
                    key={log.id}
                    className="ex"
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      void triggerHaptic('light')
                      setDetailLog(log)
                    }}
                  >
                    <span
                      className="ex-thumb"
                      style={{
                        background: `${meta.color}1A`,
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: 22
                      }}
                    >
                      {meta.icon}
                    </span>
                    <span className="ex-body">
                      <span className="ex-name">{log.title}</span>
                      <span className="ex-meta">
                        {log.date.slice(5)} {log.weekdayLabel}
                        <i></i>
                        {log.durationMin} 分钟
                        <i></i>
                        💗 {meta.hr} bpm
                        {log.distanceKm ? (
                          <>
                            <i></i>
                            {log.distanceKm} km
                          </>
                        ) : null}
                      </span>
                    </span>
                    <span
                      className="num"
                      style={{ fontSize: 'var(--fs-13)', fontWeight: 700, color: 'var(--c-burn)', whiteSpace: 'nowrap' }}
                    >
                      -{log.kcal} kcal
                    </span>
                  </div>
                )
              })}
            </section>
          </main>
        ) : activeTab === 'history' ? (
          <main className="content">
            <section className="card stats">
              <div className="stat">
                <b>
                  {historySummary.totalCount}
                  <span style={{ fontSize: 'var(--fs-12)' }}>次</span>
                </b>
                <span>累计打卡</span>
              </div>
              <div className="stat">
                <b>
                  {historySummary.totalTons}
                  <span style={{ fontSize: 'var(--fs-12)' }}>t</span>
                </b>
                <span>累计吨位</span>
              </div>
              <div className="stat">
                <b>
                  {historySummary.totalKcal}
                  <span style={{ fontSize: 'var(--fs-12)' }}>kcal</span>
                </b>
                <span>总消耗</span>
              </div>
            </section>

            <section
              className="card"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--s3)' }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <b style={{ fontSize: 'var(--fs-15)' }}>自由有氧 / 力量快速打卡</b>
                <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                  记录慢跑、骑行、步行或额外加练，自动计入今日热量消耗
                </span>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ height: 42, padding: '0 14px', fontSize: 'var(--fs-13)', flex: '0 0 auto' }}
                onClick={() => {
                  void triggerHaptic('light')
                  setQuickLogOpen(true)
                }}
              >
                + 记一笔
              </button>
            </section>

            <SectionHead title={`全部训练记录（${workoutLogs.length}）`} href="/insights" more="运动洞察" />

            <section className="card ex-list">
              {workoutLogs.map((log) => (
                <div
                  key={log.id}
                  className="ex"
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    void triggerHaptic('light')
                    setDetailLog(log)
                  }}
                >
                  <span
                    className="ex-thumb"
                    style={{
                      background:
                        log.kind === 'strength'
                          ? 'var(--primary-soft)'
                          : log.kind === 'walk'
                            ? 'var(--c-run-soft)'
                            : 'var(--c-burn-soft)'
                    }}
                  >
                    <img
                      src={
                        log.kind === 'strength'
                          ? '/assets/ex-barbell.png'
                          : log.kind === 'walk'
                            ? '/assets/ex-stretch.png'
                            : '/assets/ex-rope.png'
                      }
                      alt=""
                    />
                  </span>
                  <span className="ex-body">
                    <span className="ex-name">{log.title}</span>
                    <span className="ex-meta">
                      {log.date.slice(5)} {log.weekdayLabel}
                      <i></i>
                      {log.durationMin} 分钟
                      {log.totalVolumeKg > 0 ? (
                        <>
                          <i></i>
                          {log.totalVolumeKg.toLocaleString()} kg
                        </>
                      ) : log.distanceKm ? (
                        <>
                          <i></i>
                          {log.distanceKm} km
                        </>
                      ) : null}
                    </span>
                  </span>
                  <span
                    className="num"
                    style={{ fontSize: 'var(--fs-13)', fontWeight: 700, color: 'var(--c-burn)', whiteSpace: 'nowrap' }}
                  >
                    -{log.kcal} kcal
                  </span>
                </div>
              ))}
            </section>
          </main>
        ) : (
          <main className="content">
            {/* ① 小卡-健身同款：「定制专属运动计划」Hero 卡片 */}
            <section
              className="card"
              style={{
                display: 'grid',
                gridTemplateColumns: '1.25fr 1fr',
                gap: 10,
                alignItems: 'center',
                padding: '16px 14px'
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <b style={{ fontSize: 17, color: 'var(--ink)', lineHeight: 1.25 }}>定制专属运动计划</b>
                <span style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.45 }}>
                  根据目标、习惯和时间，生成真正适合你的训练安排
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void triggerHaptic('medium')
                    setCustomPlanModalOpen(true)
                  }}
                  style={{
                    height: 36,
                    borderRadius: 999,
                    border: 'none',
                    background: '#16181d',
                    color: '#fff',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer',
                    marginTop: 2
                  }}
                >
                  开始定制
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {[
                  { k: '目标', v: '量身规划', bg: '#eef2ff', c: '#4f46e5', rot: '-2deg' },
                  { k: '习惯', v: '轻松坚持', bg: '#fef3c7', c: '#b45309', rot: '1.5deg' },
                  { k: '时间', v: '灵活安排', bg: '#e0f2fe', c: '#0369a1', rot: '-1.5deg' }
                ].map((pill) => (
                  <div
                    key={pill.k}
                    style={{
                      background: pill.bg,
                      borderRadius: 12,
                      padding: '6px 10px',
                      transform: `rotate(${pill.rot})`
                    }}
                  >
                    <span style={{ fontSize: 9, color: pill.c, opacity: 0.78, display: 'block' }}>{pill.k}</span>
                    <b style={{ fontSize: 12, color: pill.c }}>{pill.v}</b>
                  </div>
                ))}
              </div>
            </section>

            {/* ② 小卡-健身同款：「为你推荐」多日精品课表横向卡片 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="sec-head" style={{ marginBottom: 0 }}>
                <h2 className="sec-title">为你推荐</h2>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>点击查看 7 天课表与肌群分布</span>
              </div>
              <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 }}>
                {RECOMMENDED_PROGRAMS.map((prog) => (
                  <button
                    key={prog.id}
                    type="button"
                    className="card"
                    onClick={() => {
                      void triggerHaptic('light')
                      setSelectedProgram(prog)
                    }}
                    style={{
                      flex: '0 0 258px',
                      padding: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      textAlign: 'left',
                      cursor: 'pointer'
                    }}
                  >
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                      {prog.previewImgs.map((src, i) => (
                        <img
                          key={i}
                          src={src}
                          alt=""
                          style={{
                            width: '100%',
                            height: 66,
                            borderRadius: 10,
                            objectFit: 'cover',
                            background: 'var(--surface-2)'
                          }}
                        />
                      ))}
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--muted)' }}>{prog.level} · {prog.cycleDays}天</span>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <b style={{ fontSize: 15, color: 'var(--ink)' }}>{prog.title}</b>
                      <span
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          background: '#16181d',
                          color: '#fff',
                          display: 'grid',
                          placeItems: 'center',
                          fontSize: 13
                        }}
                      >
                        ›
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 999, background: 'var(--surface-2)', color: 'var(--muted)', fontWeight: 600 }}>
                        {prog.parts[0]}
                      </span>
                      <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 999, background: '#e0f2fe', color: '#0369a1', fontWeight: 600 }}>
                        {prog.equip}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* ③ 小卡-健身同款：「运动库」快捷筛选条直达全部动作 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h2 className="sec-title" style={{ margin: 0 }}>运动库</h2>
                <Link
                  to="/library"
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: 'var(--surface)',
                    border: '1px solid var(--line)',
                    color: 'var(--ink-soft)'
                  }}
                >
                  🔍 搜索 1324 动作
                </Link>
              </div>
              <div style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
                {['热门', '想练', '力量', '肩部', '颈部', '背部', '臀腿'].map((tag, i) => (
                  <Link
                    key={tag}
                    to="/library"
                    style={{
                      flex: '0 0 auto',
                      height: 30,
                      padding: '0 12px',
                      borderRadius: 999,
                      display: 'inline-flex',
                      alignItems: 'center',
                      fontSize: 12,
                      fontWeight: 600,
                      background: i === 0 ? '#16181d' : 'var(--surface)',
                      color: i === 0 ? '#fff' : 'var(--ink-soft)',
                      border: '1px solid var(--line)'
                    }}
                  >
                    {tag}
                  </Link>
                ))}
              </div>
            </div>

            <section className="card plan">
              <div className="plan-top">
                <div className="plan-name">
                  <b>{plan.name}</b>
                  <span>
                    第 {plan.weekNumber} 周 · 每周 {trainDaysCount} 练 ·{' '}
                    {plan.mode === 'cycle' ? '循环推进' : `共 ${plan.totalWeeks} 周`}
                  </span>
                </div>
                <div className="plan-progress">
                  <b>{plan.completedSessions}</b>
                  <span>/ {plan.totalSessions} 次</span>
                </div>
              </div>
              <div className="bar">
                <i style={{ width: `${progressPct}%` }}></i>
              </div>
            </section>

            <section className={isTraining ? 'card today' : 'card today rest-day'}>
              <div className="hero-main">
                <img
                  className="hero-img"
                  src={
                    isTraining
                      ? resolveMediaUrl(planDay.exercises[0]?.img, '/assets/ex-barbell.png')
                      : '/assets/ex-flag.png'
                  }
                  alt=""
                />
                <div className="hero-body">
                  <h3>{planDay.title}</h3>
                  <span className="hero-meta">{dayDesc}</span>
                  <div className="hero-tags">
                    <span className="chip">{dayTag}</span>
                    <span className="chip">{isTraining ? planDay.level || '中级' : '恢复'}</span>
                  </div>
                </div>
              </div>
              {isTraining ? (
                <button type="button" className="btn btn-primary btn-block" onClick={handleStartTraining}>
                  <svg width="17" height="17" aria-hidden="true">
                    <use href="/icons.svg#play"></use>
                  </svg>
                  开始训练
                </button>
              ) : (
                <Link className="btn btn-ghost btn-block" to="/plan-editor">
                  调整训练计划
                </Link>
              )}
            </section>

            <section className="card stats">
              {dayStats.map(([v, u, label]) => (
                <div className="stat" key={label}>
                  <b>
                    {v}
                    <span style={{ fontSize: 'var(--fs-12)' }}>{u}</span>
                  </b>
                  <span>{label}</span>
                </div>
              ))}
            </section>

            <div className="sec-head">
              <h2 className="sec-title">当天动作</h2>
              <a className="sec-more" href="/library" onClick={handleSwapExercise}>
                {isTraining ? '换一个动作' : '去动作库看看'}
                <svg width="14" height="14" aria-hidden="true">
                  <use href="/icons.svg#chev"></use>
                </svg>
              </a>
            </div>

            {isTraining ? (
              <section className="card ex-list">
                {planDay.exercises.map((ex, i) => (
                  <Link className="ex" to={`/exercise?id=${ex.exerciseId}`} key={`${ex.exerciseId}-${i}`}>
                    <span className="ex-no">{String(i + 1).padStart(2, '0')}</span>
                    <span className="ex-thumb">
                      <img
                        src={resolveMediaUrl(ex.img, '/assets/ex-dumbbell.png')}
                        alt={ex.name}
                        onError={(e) => {
                          ;(e.currentTarget as HTMLImageElement).src = '/assets/ex-dumbbell.png'
                        }}
                      />
                    </span>
                    <span className="ex-body">
                      <span className="ex-name">{ex.name}</span>
                      <span className="ex-meta">
                        {ex.sets} 组 × {ex.reps} 次{ex.weightKg > 0 ? ` · ${ex.weightKg}kg` : ''}
                        <i></i>
                        {ex.muscle}
                      </span>
                    </span>
                    <svg aria-hidden="true">
                      <use href="/icons.svg#chev"></use>
                    </svg>
                  </Link>
                ))}
              </section>
            ) : (
              <section className="card ex-list">
                <p className="ex-empty-text">
                  今天是休息日，没有安排动作。想动一动的话，可以去动作库挑几个轻量的拉伸或有氧动作。
                </p>
              </section>
            )}

            {nextTrainInfo ? (
              <button
                type="button"
                className="card next"
                style={{ width: '100%', textAlign: 'left', cursor: 'pointer' }}
                onClick={() => {
                  void triggerHaptic('light')
                  setIdx(nextTrainInfo.dayIdx)
                  oreaActions.setSelectedDate(nextTrainInfo.meta.date)
                }}
              >
                <span className="next-ic">
                  <svg aria-hidden="true">
                    <use href="/icons.svg#calendar"></use>
                  </svg>
                </span>
                <div className="next-body">
                  <b>
                    下个训练日：{nextTrainInfo.meta.d} 日 周{nextTrainInfo.meta.w}
                  </b>
                  <span>
                    {nextTrainInfo.planDay.title} · {nextTrainInfo.planDay.exercises.length} 个动作 · 约{' '}
                    {nextTrainInfo.planDay.estimatedMin || nextTrainInfo.planDay.exercises.length * 15} 分钟
                  </span>
                </div>
                <svg width="15" height="15" style={{ color: 'var(--muted-2)' }} aria-hidden="true">
                  <use href="/icons.svg#chev"></use>
                </svg>
              </button>
            ) : null}

            <section className="card links">
              <Link className="link-row" to="/plan-editor">
                <span>创建 / 编辑训练计划</span>
                <svg aria-hidden="true">
                  <use href="/icons.svg#chev"></use>
                </svg>
              </Link>
              <button
                type="button"
                className="link-row"
                style={{ width: '100%', textAlign: 'left' }}
                onClick={() => {
                  void triggerHaptic('light')
                  setCoachOpen(true)
                }}
              >
                <span>生成智能训练计划</span>
                <span className="lr-v">
                  AI 教练
                  <svg aria-hidden="true">
                    <use href="/icons.svg#chev"></use>
                  </svg>
                </span>
              </button>
              <button
                type="button"
                className="link-row"
                style={{ width: '100%', textAlign: 'left' }}
                onClick={() => {
                  void triggerHaptic('light')
                  setShareCodeOpen(true)
                }}
              >
                <span>通过分享码导入 / 导出计划</span>
                <svg aria-hidden="true">
                  <use href="/icons.svg#chev"></use>
                </svg>
              </button>
            </section>
          </main>
        )}

        <Tabbar active="workout" />
      </div>

      <SharePosterModal open={posterOpen} onClose={() => setPosterOpen(false)} posterArgs={posterArgs} />

      <AiCoachSheet
        open={coachOpen}
        onClose={() => setCoachOpen(false)}
        mode="generate_plan"
        initialPrompt="请根据我的目标体重和器械条件，帮我生成一套每周4练的智能分化训练计划"
        onApplyGeneratedPlan={handleApplyAiPlan}
      />

      {shareCodeOpen ? (
        <div
          className="lg-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setShareCodeOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(11, 26, 51, 0.42)',
            backdropFilter: 'blur(8px)',
            zIndex: 80,
            display: 'grid',
            alignItems: 'end',
            justifyItems: 'center'
          }}
        >
          <section
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 390,
              borderRadius: '24px 24px 0 0',
              padding: '20px 20px 32px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <b style={{ fontSize: 'var(--fs-17)' }}>训练计划分享码</b>
              <button type="button" className="dot-btn" onClick={() => setShareCodeOpen(false)} aria-label="关闭">
                ✕
              </button>
            </div>
            <div
              style={{
                background: 'var(--surface-3)',
                borderRadius: 'var(--r-md)',
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8
              }}
            >
              <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                当前计划「{plan.name}」专属分享码：
              </span>
              <code
                style={{
                  fontSize: 11,
                  wordBreak: 'break-all',
                  maxHeight: 54,
                  overflow: 'auto',
                  color: 'var(--ink-soft)'
                }}
              >
                {currentShareCode}
              </code>
              <button type="button" className="btn btn-soft" style={{ height: 42 }} onClick={handleCopyShareCode}>
                一键复制当前计划分享码
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>粘贴好友分享的 OREA-... 分享码：</span>
              <textarea
                value={importInput}
                onChange={(e) => setImportInput(e.target.value)}
                placeholder="在此粘贴 OREA-... 计划分享码"
                rows={3}
                style={{
                  width: '100%',
                  borderRadius: 'var(--r-md)',
                  border: '1px solid var(--line-strong)',
                  padding: 12,
                  font: 'inherit',
                  fontSize: 'var(--fs-13)',
                  background: 'var(--surface)',
                  color: 'var(--ink)',
                  resize: 'none'
                }}
              />
              <button type="button" className="btn btn-primary btn-block" onClick={handleImportShareCode}>
                一键导入并应用计划
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {quickLogOpen ? (
        <div
          className="lg-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setQuickLogOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(11, 26, 51, 0.42)',
            backdropFilter: 'blur(8px)',
            zIndex: 80,
            display: 'grid',
            alignItems: 'end',
            justifyItems: 'center'
          }}
        >
          <section
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 390,
              borderRadius: '24px 24px 0 0',
              padding: '20px 20px 32px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <b style={{ fontSize: 'var(--fs-17)' }}>选择运动项目（12 种）</b>
              <button type="button" className="dot-btn" onClick={() => setQuickLogOpen(false)} aria-label="关闭">
                ✕
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 8,
                maxHeight: 204,
                overflowY: 'auto'
              }}
            >
              {SPORT_CATALOG.map((sport) => {
                const active = quickSportId === sport.id
                return (
                  <button
                    key={sport.id}
                    type="button"
                    onClick={() => {
                      void triggerHaptic('tick')
                      setQuickSportId(sport.id)
                      setQuickTitle(sport.label)
                      setQuickCustomKcal('')
                      setQuickCustomKm('')
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 4,
                      padding: '8px 4px',
                      borderRadius: 12,
                      border: active ? `1.5px solid ${sport.color}` : '1px solid var(--line)',
                      background: active ? `${sport.color}18` : 'var(--surface-2)',
                      cursor: 'pointer'
                    }}
                  >
                    <span style={{ fontSize: 18 }}>{sport.icon}</span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: active ? 700 : 500,
                        color: active ? 'var(--ink)' : 'var(--muted)'
                      }}
                    >
                      {sport.label}
                    </span>
                  </button>
                )
              })}
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>项目名称</span>
              <input
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                style={{
                  height: 42,
                  borderRadius: 'var(--r-sm)',
                  border: '1px solid var(--line-strong)',
                  padding: '0 12px',
                  font: 'inherit',
                  background: 'var(--surface)',
                  color: 'var(--ink)'
                }}
              />
            </label>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                训练时长（{quickMin} 分钟 · 预估 {Math.round(quickMin * selectedSport.kcalPerMin)} kcal）
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                {[15, 30, 45, 60, 90].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="chip"
                    style={
                      quickMin === m
                        ? { flex: 1, justifyContent: 'center', background: 'var(--ink)', color: '#fff' }
                        : { flex: 1, justifyContent: 'center' }
                    }
                    onClick={() => setQuickMin(m)}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>自定义消耗 (kcal，可空)</span>
                <input
                  type="number"
                  placeholder={String(Math.round(quickMin * selectedSport.kcalPerMin))}
                  value={quickCustomKcal}
                  onChange={(e) => setQuickCustomKcal(e.target.value)}
                  style={{
                    height: 38,
                    borderRadius: 'var(--r-sm)',
                    border: '1px solid var(--line-strong)',
                    padding: '0 10px',
                    font: 'inherit',
                    fontSize: 'var(--fs-13)',
                    background: 'var(--surface)',
                    color: 'var(--ink)'
                  }}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>运动距离 (km，可空)</span>
                <input
                  type="number"
                  step="0.1"
                  placeholder={selectedSport.kmPerMin ? String(Math.round(quickMin * selectedSport.kmPerMin * 10) / 10) : '—'}
                  value={quickCustomKm}
                  onChange={(e) => setQuickCustomKm(e.target.value)}
                  style={{
                    height: 38,
                    borderRadius: 'var(--r-sm)',
                    border: '1px solid var(--line-strong)',
                    padding: '0 10px',
                    font: 'inherit',
                    fontSize: 'var(--fs-13)',
                    background: 'var(--surface)',
                    color: 'var(--ink)'
                  }}
                />
              </label>
            </div>

            <button type="button" className="btn btn-primary btn-block" onClick={handleSaveQuickWorkout}>
              保存运动记录
            </button>
          </section>
        </div>
      ) : null}

      {/* 单次运动详情 Modal（配速 + 心率区间折线 + 本月贡献进度 + 可勾选分享导出） */}
      {detailLog ? (() => {
        const meta = inferSportMeta(detailLog)
        const activeKcal = Math.round(detailLog.kcal * 0.84)
        const monthPrefix = detailLog.date.slice(0, 7)
        const monthTotalKcal = Math.max(
          detailLog.kcal,
          workoutLogs.filter((l) => l.date.startsWith(monthPrefix)).reduce((s, l) => s + l.kcal, 0)
        )
        const contribPct = Math.min(100, Math.round((detailLog.kcal / monthTotalKcal) * 100))
        const hrSeries = buildHeartRateSeries(meta.hr, detailLog.intensity)
        const hrZones = buildHrZones(meta.hr)
        const minHr = Math.min(...hrSeries) - 8
        const maxHr = Math.max(...hrSeries) + 8
        const polyPoints = hrSeries
          .map((v, i) => {
            const x = 10 + (i / (hrSeries.length - 1)) * 280
            const y = 78 - ((v - minHr) / Math.max(1, maxHr - minHr)) * 64
            return `${x.toFixed(1)},${y.toFixed(1)}`
          })
          .join(' ')
        return (
          <div
            className="lg-modal-overlay"
            role="dialog"
            aria-modal="true"
            onClick={() => setDetailLog(null)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(11, 26, 51, 0.48)',
              backdropFilter: 'blur(8px)',
              zIndex: 85,
              display: 'grid',
              alignItems: 'end',
              justifyItems: 'center'
            }}
          >
            <section
              className="card"
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 390,
                maxHeight: '88vh',
                overflowY: 'auto',
                borderRadius: '24px 24px 0 0',
                padding: '20px 18px 28px',
                display: 'flex',
                flexDirection: 'column',
                gap: 14
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 14,
                      background: `${meta.color}1E`,
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 22
                    }}
                  >
                    {meta.icon}
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <b style={{ fontSize: 'var(--fs-17)' }}>{detailLog.title}</b>
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {detailLog.date} {detailLog.weekdayLabel} · 强度 {detailLog.intensity}/5
                    </span>
                  </div>
                </div>
                <button type="button" className="dot-btn" onClick={() => setDetailLog(null)} aria-label="关闭">
                  ✕
                </button>
              </div>

              {/* 核心指标 2x3 网格 */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {[
                  ['运动时长', `${detailLog.durationMin} min`],
                  ['总热量', `${detailLog.kcal} kcal`],
                  ['动态消耗', `${activeKcal} kcal`],
                  [detailLog.distanceKm ? '距离' : '总容量', detailLog.distanceKm ? `${detailLog.distanceKm} km` : `${detailLog.totalVolumeKg} kg`],
                  [detailLog.distanceKm ? '平均配速' : '完成组数', detailLog.distanceKm ? formatPace(detailLog.durationMin, detailLog.distanceKm) : `${detailLog.completedSets} 组`],
                  ['平均心率', `${meta.hr} bpm`]
                ].map(([label, val]) => (
                  <div
                    key={label}
                    style={{
                      background: 'var(--surface-2)',
                      borderRadius: 12,
                      padding: '10px 8px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3
                    }}
                  >
                    <span style={{ fontSize: 11, color: 'var(--muted)' }}>{label}</span>
                    <b className="num" style={{ fontSize: 'var(--fs-14)', color: 'var(--ink)' }}>
                      {val}
                    </b>
                  </div>
                ))}
              </div>

              {/* 可勾选显示/分享字段 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>卡片展示字段：</span>
                {(
                  [
                    ['progress', '消耗进度'],
                    ['hrChart', '心率图表'],
                    ['hrZones', '心率区间']
                  ] as const
                ).map(([k, label]) => {
                  const on = shareOpts[k]
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        void triggerHaptic('tick')
                        setShareOpts((prev) => ({ ...prev, [k]: !prev[k] }))
                      }}
                      style={{
                        height: 26,
                        padding: '0 10px',
                        borderRadius: 999,
                        border: on ? '1px solid var(--primary)' : '1px solid var(--line-strong)',
                        background: on ? 'var(--primary-soft)' : 'transparent',
                        color: on ? 'var(--primary)' : 'var(--muted)',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      {on ? '☑' : '☐'} {label}
                    </button>
                  )
                })}
              </div>

              {/* 本月同类运动贡献进度条 */}
              {shareOpts.progress ? (
                <div
                  style={{
                    background: 'var(--surface-2)',
                    borderRadius: 14,
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <b style={{ color: 'var(--ink)' }}>本月消耗贡献</b>
                    <span className="num" style={{ color: meta.color, fontWeight: 700 }}>
                      本次占 {contribPct}% ({detailLog.kcal}/{monthTotalKcal} kcal)
                    </span>
                  </div>
                  <div style={{ height: 8, borderRadius: 999, background: 'rgba(11,26,51,0.08)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${contribPct}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: meta.color
                      }}
                    />
                  </div>
                </div>
              ) : null}

              {/* SVG 心率变化折线图 */}
              {shareOpts.hrChart ? (
                <div
                  style={{
                    background: 'var(--surface-2)',
                    borderRadius: 14,
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <b style={{ color: 'var(--ink)' }}>💗 心率变化曲线</b>
                    <span className="num" style={{ color: '#e11d48', fontWeight: 700 }}>
                      峰值 {Math.max(...hrSeries)} bpm
                    </span>
                  </div>
                  <svg viewBox="0 0 300 88" style={{ width: '100%', height: 84, overflow: 'visible' }}>
                    <defs>
                      <linearGradient id="hrAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#fb7185" stopOpacity="0.35" />
                        <stop offset="100%" stopColor="#fb7185" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>
                    <polygon points={`10,82 ${polyPoints} 290,82`} fill="url(#hrAreaGrad)" />
                    <polyline
                      points={polyPoints}
                      fill="none"
                      stroke="#e11d48"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              ) : null}

              {/* 心率区间分布 */}
              {shareOpts.hrZones ? (
                <div
                  style={{
                    background: 'var(--surface-2)',
                    borderRadius: 14,
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8
                  }}
                >
                  <b style={{ fontSize: 12, color: 'var(--ink)' }}>心率区间分布</b>
                  {hrZones.map((z) => (
                    <div key={z.label} style={{ display: 'grid', gridTemplateColumns: '64px 1fr 34px', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 11, color: 'var(--muted)' }}>{z.label}</span>
                      <div style={{ height: 7, borderRadius: 999, background: 'rgba(11,26,51,0.08)', overflow: 'hidden' }}>
                        <div style={{ width: `${z.pct}%`, height: '100%', borderRadius: 999, background: z.color }} />
                      </div>
                      <span className="num" style={{ fontSize: 11, color: 'var(--ink-soft)', textAlign: 'right' }}>
                        {z.pct}%
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              <div style={{ display: 'flex', gap: 8 }}>
                {detailLog.exerciseIds?.[0] ? (
                  <button
                    type="button"
                    className="btn btn-soft"
                    style={{ flex: 1, height: 42, fontSize: 'var(--fs-13)' }}
                    onClick={() => {
                      const exId = detailLog.exerciseIds?.[0]
                      setDetailLog(null)
                      if (exId) navigate(`/exercise?id=${exId}`)
                    }}
                  >
                    查看关联动作
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 1, height: 42, fontSize: 'var(--fs-13)' }}
                  onClick={() => handleExportWorkoutDetailPng(detailLog)}
                >
                  导出运动战报 PNG
                </button>
              </div>
            </section>
          </div>
        )
      })() : null}
      <ProgramDetailModal
        program={selectedProgram}
        onClose={() => setSelectedProgram(null)}
        onAdopt={(prog) => {
          oreaActions.savePlan(programToWorkoutPlan(prog))
          showToast(`已加入「${prog.title}」到我的训练计划`)
        }}
      />

      <AiCustomPlanModal
        open={customPlanModalOpen}
        onClose={() => setCustomPlanModalOpen(false)}
        onGenerate={(prompt) => {
          const picked =
            prompt.includes('薄肌') || prompt.includes('45')
              ? RECOMMENDED_PROGRAMS[2]
              : prompt.includes('减脂')
                ? RECOMMENDED_PROGRAMS[1]
                : RECOMMENDED_PROGRAMS[0]
          const generated = programToWorkoutPlan(picked)
          generated.name = `AI 定制 · ${prompt.slice(0, 12)}`
          oreaActions.savePlan(generated)
          showToast(`已为你生成并应用「${generated.name}」`)
        }}
      />

      <FitnessCalendarModal
        open={fitnessCalendarOpen}
        onClose={() => setFitnessCalendarOpen(false)}
        workoutLogs={workoutLogs}
      />
    </>
  )
}
