import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SectionHead, Statusbar, Tabbar } from '../components'
import { AiCoachSheet, SharePosterModal } from '../components/LiquidVisuals'
import { WeightRulerModal } from '../components/WeightRulerModal'
import { triggerHaptic } from '../lib/native'
import {
  BASE_WEEK_DATES,
  TODAY_DATE,
  computeTargets,
  formatWeightDisplay,
  velafitActions,
  summarizeDayMeals,
  useVelaFitStore
} from '../lib/store'
import './insights.css'

type WeightPoint = {
  label: string
  axisLabel: string
  weightKg: number
}

type BarItem = {
  label: string
  detailLabel: string
  inKcal: number
  outKcal: number | null
  inH: number
  outH: number | null
}

type DistItem = [name: string, width: number, color: string, value: string]

type PeriodView = {
  key: 'w' | 'm' | 'y'
  seg: string
  title: string
  delta: string
  points: WeightPoint[]
  axis: string[]
  foot: string
  kcalHead: string
  avgKcal: number
  bars: BarItem[]
  legend: [string, string]
  range: string
  dist: DistItem[]
  ai: string
}

function buildWeightSvg(points: WeightPoint[]) {
  const n = points.length
  const vals = points.map((p) => p.weightKg)
  const minVal = Math.min(...vals)
  const maxVal = Math.max(...vals)
  const pad = Math.max(0.4, (maxVal - minVal) * 0.25)
  const lo = minVal - pad
  const hi = maxVal + pad
  const span = Math.max(0.1, hi - lo)

  const coords = points.map((pt, i) => {
    const x = n <= 1 ? 160 : Math.round(14 + (i / (n - 1)) * 292)
    const y = Math.round(92 - ((pt.weightKg - lo) / span) * 68)
    return { ...pt, x, y }
  })

  const path = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x} ${c.y}`).join(' ')
  const area = `${path} L${coords[coords.length - 1].x} 116 L${coords[0].x} 116 Z`
  return { coords, path, area }
}

function formatDeltaBadge(diff: number, suffix: string) {
  if (Math.abs(diff) < 0.05) return `持平 ${suffix}`
  return diff > 0 ? `↓ ${diff.toFixed(1)} kg ${suffix}` : `↑ ${Math.abs(diff).toFixed(1)} kg ${suffix}`
}

export default function Insights() {
  const store = useVelaFitStore()
  const { profile, mealsByDate, metricsByDate, workoutLogs } = store
  const targets = useMemo(() => computeTargets(profile), [profile])

  const [params, setParams] = useSearchParams()
  const q = params.get('period')
  const quickParam = params.get('quick')

  const [idx, setIdx] = useState(() => {
    if (q === 'm') return 1
    if (q === 'y') return 2
    return 0
  })

  const [selectedWeightIdx, setSelectedWeightIdx] = useState<number | null>(null)
  const [selectedBarIdx, setSelectedBarIdx] = useState<number | null>(null)
  const [weightModalOpen, setWeightModalOpen] = useState(quickParam === 'weight')
  const [weightTargetDate, setWeightTargetDate] = useState<string>(TODAY_DATE)
  const [weightInput, setWeightInput] = useState(profile.currentWeightKg)
  const [metricTab, setMetricTab] = useState<'overview' | 'weight' | 'water' | 'steps'>(() => {
    const m = params.get('metric')
    if (m === 'weight' || m === 'water' || m === 'steps') return m
    return 'overview'
  })
  const [bodyFatDraft, setBodyFatDraft] = useState(String(profile.bodyFatPct ?? ''))
  const [waistDraft, setWaistDraft] = useState(String(profile.waistCm ?? ''))
  const [posterOpen, setPosterOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)

  useEffect(() => {
    if (quickParam === 'weight') {
      setWeightInput(profile.currentWeightKg)
      setWeightModalOpen(true)
    }
  }, [quickParam, profile.currentWeightKg])

  const periods: PeriodView[] = useMemo(() => {
    const curW = profile.currentWeightKg
    const initW = profile.initialWeightKg
    const goalW = profile.goalWeightKg
    const remainW = Math.max(0, Math.round((curW - goalW) * 10) / 10)
    const remainText = remainW <= 0 ? '已达成目标体重！' : `距离目标还有 ${remainW.toFixed(1)} kg`

    // --- Weekly (live from store) ---
    const weekPoints: WeightPoint[] = BASE_WEEK_DATES.map((d) => {
      const w = d.date === TODAY_DATE ? curW : (metricsByDate[d.date]?.weightKg ?? curW)
      return {
        label: `${d.date.slice(5).replace('-', '/')} (${d.label})`,
        axisLabel: d.date === TODAY_DATE ? '今天' : d.date.slice(5).replace('-', '/'),
        weightKg: Math.round(w * 10) / 10
      }
    })
    const weekDiff = Math.round((weekPoints[0].weightKg - curW) * 10) / 10

    const rawWeekBars = BASE_WEEK_DATES.map((d) => {
      const mealSum = summarizeDayMeals(mealsByDate[d.date])
      const extraBurn = metricsByDate[d.date]?.extraBurnKcal ?? 0
      const workoutBurn = workoutLogs.filter((w) => w.date === d.date).reduce((s, w) => s + w.kcal, 0)
      return {
        label: d.w,
        detailLabel: `${d.date.slice(5).replace('-', '/')} ${d.label}`,
        inKcal: mealSum.kcal,
        outKcal: extraBurn + workoutBurn,
        protein: mealSum.protein
      }
    })
    const maxWeekKcal = Math.max(
      targets.kcalLimit,
      ...rawWeekBars.map((b) => Math.max(b.inKcal, b.outKcal)),
      1
    )
    const weekBars: BarItem[] = rawWeekBars.map((b) => ({
      label: b.label,
      detailLabel: b.detailLabel,
      inKcal: b.inKcal,
      outKcal: b.outKcal,
      inH: b.inKcal > 0 ? Math.max(10, Math.round((b.inKcal / maxWeekKcal) * 100)) : 4,
      outH: b.outKcal > 0 ? Math.max(8, Math.round((b.outKcal / maxWeekKcal) * 100)) : 4
    }))

    const activeMealDays = rawWeekBars.filter((b) => b.inKcal > 0)
    const weekAvgIn =
      activeMealDays.length > 0
        ? Math.round(activeMealDays.reduce((s, b) => s + b.inKcal, 0) / activeMealDays.length)
        : 0
    const weekAvgProtein =
      activeMealDays.length > 0
        ? Math.round(activeMealDays.reduce((s, b) => s + b.protein, 0) / activeMealDays.length)
        : 0
    const proteinPct = Math.min(100, Math.round((weekAvgProtein / Math.max(1, targets.proteinMax)) * 100))
    const deficitDays = rawWeekBars.filter((b) => b.inKcal > 0 && b.inKcal <= targets.kcalLimit).length

    // Real workout distribution from workoutLogs
    const weekDateSet = new Set<string>(BASE_WEEK_DATES.map((d) => d.date))
    const weekWorkouts = workoutLogs.filter((w) => weekDateSet.has(w.date))
    const muscleCounts: Record<string, number> = { 背部: 0, 胸部: 0, 腿部: 0, 肩部: 0, 有氧: 0 }
    weekWorkouts.forEach((w) => {
      if (w.kind === 'walk' || w.kind === 'cardio') {
        muscleCounts['有氧'] += Math.max(1, Math.round(w.durationMin / 15))
      } else if (w.title.includes('背') || w.title.includes('力量')) {
        muscleCounts['背部'] += w.completedSets
      } else if (w.title.includes('胸')) {
        muscleCounts['胸部'] += w.completedSets
      } else if (w.title.includes('腿')) {
        muscleCounts['腿部'] += w.completedSets
      } else if (w.title.includes('肩')) {
        muscleCounts['肩部'] += w.completedSets
      } else {
        muscleCounts['背部'] += Math.max(4, Math.round(w.completedSets / 2))
      }
    })
    const maxSets = Math.max(1, ...Object.values(muscleCounts))
    const colorMap: Record<string, string> = { 背部: 'i3', 胸部: 'i2', 腿部: 'i5', 肩部: 'i1', 有氧: 'i4' }
    const weekDist: DistItem[] = (['背部', '胸部', '腿部', '肩部', '有氧'] as const).map((k) => [
      k,
      muscleCounts[k] > 0 ? Math.max(12, Math.round((muscleCounts[k] / maxSets) * 100)) : 6,
      colorMap[k],
      k === '有氧' ? `${muscleCounts[k]} 次` : `${muscleCounts[k]} 组`
    ])

    const weekAi = `本周已记录 ${activeMealDays.length} 天饮食与 ${weekWorkouts.length} 次训练，日均摄入 ${weekAvgIn.toLocaleString()} kcal（预算 ${targets.kcalLimit.toLocaleString()} kcal），${deficitDays} 天控制在目标内，蛋白质达标率 ${proteinPct}%。当前体重 ${curW.toFixed(1)} kg，${remainText}，点击我可获取 AI 个性化饮食与训练微调方案。`

    // --- Monthly ---
    const monthPoints: WeightPoint[] = [
      { label: '8/18', axisLabel: '8/18', weightKg: Math.round((curW + 2.1) * 10) / 10 },
      { label: '8/25', axisLabel: '8/25', weightKg: Math.round((curW + 1.6) * 10) / 10 },
      { label: '9/01', axisLabel: '9/01', weightKg: Math.round((curW + 1.2) * 10) / 10 },
      { label: '9/08', axisLabel: '9/08', weightKg: Math.round((curW + 0.7) * 10) / 10 },
      { label: '9/15', axisLabel: '9/15', weightKg: Math.round((curW + 0.2) * 10) / 10 },
      { label: '今天', axisLabel: '今天', weightKg: curW }
    ]
    const monthRawBars = [
      { label: '第1周', inKcal: 1740, outKcal: 1120 },
      { label: '第2周', inKcal: 1820, outKcal: 1260 },
      { label: '第3周', inKcal: weekAvgIn || 1680, outKcal: 1190 },
      { label: '第4周', inKcal: 1710, outKcal: 1320 }
    ]
    const maxMonth = Math.max(targets.kcalLimit, ...monthRawBars.map((b) => Math.max(b.inKcal, b.outKcal)))
    const monthAvg = Math.round(monthRawBars.reduce((s, b) => s + b.inKcal, 0) / monthRawBars.length)

    // --- Yearly ---
    const yearPoints: WeightPoint[] = [
      { label: '1月', axisLabel: '1月', weightKg: initW },
      { label: '3月', axisLabel: '3月', weightKg: Math.round((initW - (initW - curW) * 0.22) * 10) / 10 },
      { label: '5月', axisLabel: '5月', weightKg: Math.round((initW - (initW - curW) * 0.45) * 10) / 10 },
      { label: '7月', axisLabel: '7月', weightKg: Math.round((initW - (initW - curW) * 0.72) * 10) / 10 },
      { label: '9月', axisLabel: '9月', weightKg: curW },
      { label: '12月(预计)', axisLabel: '12月', weightKg: goalW }
    ]
    const yearRawBars: { label: string; inKcal: number; outKcal: number | null }[] = [
      { label: '1', inKcal: 1760, outKcal: 1080 },
      { label: '2', inKcal: 1690, outKcal: 1020 },
      { label: '3', inKcal: 1820, outKcal: 1180 },
      { label: '4', inKcal: 1650, outKcal: 1040 },
      { label: '5', inKcal: 1790, outKcal: 1240 },
      { label: '6', inKcal: 1860, outKcal: 1310 },
      { label: '7', inKcal: 1720, outKcal: 1120 },
      { label: '8', inKcal: 1680, outKcal: 1090 },
      { label: '9', inKcal: weekAvgIn || 1750, outKcal: 1280 },
      { label: '10', inKcal: 0, outKcal: null },
      { label: '11', inKcal: 0, outKcal: null },
      { label: '12', inKcal: 0, outKcal: null }
    ]
    const maxYear = Math.max(targets.kcalLimit, ...yearRawBars.map((b) => Math.max(b.inKcal, b.outKcal ?? 0)))
    const loggedYear = yearRawBars.filter((b) => b.inKcal > 0)
    const yearAvg = Math.round(loggedYear.reduce((s, b) => s + b.inKcal, 0) / Math.max(1, loggedYear.length))
    const totalLoss = Math.round((initW - curW) * 10) / 10

    return [
      {
        key: 'w',
        seg: '按周',
        title: '体重 · 本周',
        delta: formatDeltaBadge(weekDiff, '对比周一'),
        points: weekPoints,
        axis: weekPoints.map((pt) => pt.axisLabel),
        foot: `初始体重 ${initW.toFixed(1)} kg · 目标体重 ${goalW.toFixed(1)} kg · ${remainText}`,
        kcalHead: `本周日均 ${weekAvgIn.toLocaleString()} kcal`,
        avgKcal: weekAvgIn,
        bars: weekBars,
        legend: ['摄入热量', '消耗热量'],
        range: '本周',
        dist: weekDist,
        ai: weekAi
      },
      {
        key: 'm',
        seg: '按月',
        title: '体重 · 本月',
        delta: formatDeltaBadge(2.1, '对比上月'),
        points: monthPoints,
        axis: monthPoints.map((pt) => pt.axisLabel),
        foot: `初始体重 ${initW.toFixed(1)} kg · 目标体重 ${goalW.toFixed(1)} kg · ${remainText}`,
        kcalHead: `本月日均 ${monthAvg.toLocaleString()} kcal`,
        avgKcal: monthAvg,
        bars: monthRawBars.map((b) => ({
          label: b.label,
          detailLabel: `本月${b.label}日均`,
          inKcal: b.inKcal,
          outKcal: b.outKcal,
          inH: Math.round((b.inKcal / maxMonth) * 100),
          outH: Math.round((b.outKcal / maxMonth) * 100)
        })),
        legend: ['摄入热量', '消耗热量'],
        range: '本月',
        dist: [
          ['背部', 86, 'i3', '48 组'],
          ['胸部', 64, 'i2', '36 组'],
          ['腿部', 100, 'i5', '56 组'],
          ['肩部', 43, 'i1', '24 组'],
          ['核心', 21, 'i4', '12 组']
        ],
        ai: `本月日均摄入 ${monthAvg.toLocaleString()} kcal，当前体重 ${curW.toFixed(1)} kg，${remainText}。腿部与背部训练量扎实，建议每周补充 2 次核心稳定性训练。点击可与 AI 教练深入拆解月度节奏。`
      },
      {
        key: 'y',
        seg: '按年',
        title: '体重 · 本年',
        delta: formatDeltaBadge(totalLoss, '对比初始'),
        points: yearPoints,
        axis: yearPoints.map((pt) => pt.axisLabel),
        foot: `初始体重 ${initW.toFixed(1)} kg · 目标体重 ${goalW.toFixed(1)} kg · 累计变化 ${totalLoss >= 0 ? '-' : '+'}${Math.abs(totalLoss).toFixed(1)} kg`,
        kcalHead: `本年月均 ${yearAvg.toLocaleString()} kcal`,
        avgKcal: yearAvg,
        bars: yearRawBars.map((b) => ({
          label: b.label,
          detailLabel: `${b.label} 月日均`,
          inKcal: b.inKcal,
          outKcal: b.outKcal,
          inH: b.inKcal > 0 ? Math.round((b.inKcal / maxYear) * 100) : 0,
          outH: b.outKcal === null ? null : Math.round((b.outKcal / maxYear) * 100)
        })),
        legend: ['月均摄入', '月均消耗'],
        range: '本年',
        dist: [
          ['背部', 86, 'i3', '576 组'],
          ['胸部', 64, 'i2', '432 组'],
          ['腿部', 100, 'i5', '672 组'],
          ['肩部', 43, 'i1', '288 组'],
          ['核心', 21, 'i4', '144 组']
        ],
        ai: `本年体重从 ${initW.toFixed(1)} kg 变化至 ${curW.toFixed(1)} kg，月均摄入 ${yearAvg.toLocaleString()} kcal，节奏平稳可控。点击打开 AI 教练规划下一阶段减脂/塑形周期。`
      }
    ]
  }, [profile, mealsByDate, metricsByDate, workoutLogs, targets])

  const p = periods[idx]
  const chart = useMemo(() => buildWeightSvg(p.points), [p.points])

  const activeWeightPoint =
    selectedWeightIdx !== null && chart.coords[selectedWeightIdx] ? chart.coords[selectedWeightIdx] : null
  const activeBar = selectedBarIdx !== null && p.bars[selectedBarIdx] ? p.bars[selectedBarIdx] : null

  const openWeightModal = (dateStr = TODAY_DATE, initialKg = profile.currentWeightKg) => {
    void triggerHaptic('light')
    setWeightTargetDate(dateStr)
    setWeightInput(initialKg)
    setWeightModalOpen(true)
  }

  const closeWeightModal = () => {
    setWeightModalOpen(false)
    if (params.get('quick') === 'weight') {
      const next = new URLSearchParams(params)
      next.delete('quick')
      setParams(next, { replace: true })
    }
  }

  const weekWaterAndSteps = useMemo(() => {
    return BASE_WEEK_DATES.map((d) => {
      const m = metricsByDate[d.date]
      return {
        ...d,
        waterMl: m?.waterMl ?? 0,
        steps: m?.steps ?? 0,
        weightKg: d.date === TODAY_DATE ? profile.currentWeightKg : (m?.weightKg ?? profile.currentWeightKg)
      }
    })
  }, [metricsByDate, profile.currentWeightKg])

  const badges = useMemo(() => {
    const waterDays = weekWaterAndSteps.filter((d) => d.waterMl >= targets.waterGoalL * 1000).length
    const stepDays = weekWaterAndSteps.filter((d) => d.steps >= targets.stepsGoal).length
    const totalTons = workoutLogs.reduce((s, w) => s + w.totalVolumeKg, 0) / 1000
    const lostKg = Math.max(0, profile.initialWeightKg - profile.currentWeightKg)
    return [
      { icon: '💧', title: '水润达人', desc: `本周 ${waterDays}/7 天达标`, unlocked: waterDays >= 3 },
      { icon: '👟', title: '步数领跑', desc: `本周 ${stepDays}/7 天破目标`, unlocked: stepDays >= 2 },
      { icon: '🏋️', title: '举铁进阶', desc: `累计 ${totalTons.toFixed(1)} 吨容量`, unlocked: totalTons >= 5 },
      { icon: '🏆', title: '轻盈蜕变', desc: `已减重 ${lostKg.toFixed(1)} kg`, unlocked: lostKg >= 0.5 }
    ]
  }, [weekWaterAndSteps, targets.waterGoalL, targets.stepsGoal, workoutLogs, profile.initialWeightKg, profile.currentWeightKg])

  const curWeightFmt = formatWeightDisplay(profile.currentWeightKg, profile)
  const bmiMarkerPct = Math.max(4, Math.min(96, Math.round(((targets.bmi - 15) / (32 - 15)) * 100)))

  const posterArgs = useMemo(
    () => ({
      badge: `VelaFit · 数据洞察 (${p.seg})`,
      title: p.title,
      subtitle: `${profile.name} · BMI ${targets.bmi.toFixed(1)} (${targets.bmiLabel})`,
      primaryStat: profile.currentWeightKg.toFixed(1),
      primaryUnit: `kg · ${p.delta}`,
      stats: [
        { label: '目标体重', value: `${profile.goalWeightKg.toFixed(1)} kg` },
        { label: `${p.range}日均摄入`, value: `${p.avgKcal.toLocaleString()} kcal` },
        { label: '每日热量上限', value: `${targets.kcalLimit.toLocaleString()} kcal` },
        { label: '累计训练记录', value: `${workoutLogs.length} 次` }
      ],
      accent: '#6b85f8'
    }),
    [p, profile.name, profile.currentWeightKg, profile.goalWeightKg, targets.bmi, targets.bmiLabel, targets.kcalLimit, workoutLogs.length]
  )

  return (
    <>
      <div className="screen p-insights">
        <Statusbar />

        <div className="topbar">
          <div className="topbar-row">
            <Link className="dot-btn" to="/" aria-label="返回">
              <svg width="19" height="19" aria-hidden="true">
                <use href="/icons.svg#back"></use>
              </svg>
            </Link>
            <span className="nav-title">数据洞察</span>
            <button
              type="button"
              className="dot-btn"
              aria-label="导出数据"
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
          <div className="segmented" role="tablist" aria-label="周期">
            {periods.map((x, i) => (
              <a
                key={x.key}
                href="#"
                aria-current={i === idx ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  void triggerHaptic('tick')
                  setIdx(i)
                  setSelectedWeightIdx(null)
                  setSelectedBarIdx(null)
                }}
              >
                {x.seg}
              </a>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingTop: 8 }}>
            {(
              [
                ['overview', '📊 综合总览'],
                ['weight', '⚖️ 体重记录'],
                ['water', '💧 饮水记录'],
                ['steps', '👟 走路步数']
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  void triggerHaptic('tick')
                  setMetricTab(k)
                }}
                style={{
                  flex: '0 0 auto',
                  height: 30,
                  padding: '0 12px',
                  borderRadius: 999,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: metricTab === k ? 700 : 500,
                  background: metricTab === k ? 'var(--ink)' : 'rgba(11,26,51,0.06)',
                  color: metricTab === k ? '#fff' : 'var(--muted)'
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <main className="content">
          {metricTab === 'weight' ? (
            <>
              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>当前体重（支持 kg / 斤）</span>
                    <div className="num" style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
                      <b style={{ fontSize: 34, color: 'var(--ink)' }}>{curWeightFmt.value}</b>
                      <span style={{ fontSize: 14, color: 'var(--muted)', fontWeight: 700 }}>{curWeightFmt.unitLabel}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ height: 38, padding: '0 14px', fontSize: 12, borderRadius: 999 }}
                    onClick={() => openWeightModal(TODAY_DATE, profile.currentWeightKg)}
                  >
                    + 标尺记体重
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <b style={{ color: 'var(--ink)' }}>BMI {targets.bmi.toFixed(1)} · {targets.bmiLabel}</b>
                    <span style={{ color: 'var(--muted)' }}>
                      理想范围 {targets.suggestedRange[0]}–{targets.suggestedRange[1]} kg
                    </span>
                  </div>
                  <div style={{ position: 'relative', paddingTop: 10 }}>
                    <div
                      style={{
                        position: 'absolute',
                        top: 2,
                        left: `${bmiMarkerPct}%`,
                        transform: 'translateX(-50%)',
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: 'var(--ink)',
                        border: '2px solid #fff',
                        boxShadow: '0 2px 6px rgba(0,0,0,0.28)'
                      }}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: '18% 36% 24% 22%', height: 10, borderRadius: 999, overflow: 'hidden', gap: 2 }}>
                      <div style={{ background: '#3b82f6' }} />
                      <div style={{ background: '#22c55e' }} />
                      <div style={{ background: '#f59e0b' }} />
                      <div style={{ background: '#ef4444' }} />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--muted)', marginTop: 4 }}>
                      <span>偏瘦 &lt;18.5</span>
                      <span>标准 18.5-23.9</span>
                      <span>偏重 24-27.9</span>
                      <span>肥胖 ≥28</span>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, paddingTop: 6, borderTop: '1px solid var(--line)' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 11, color: 'var(--muted)' }}>体脂率 (%)</span>
                    <input
                      type="number"
                      step="0.1"
                      placeholder="如 21.5"
                      value={bodyFatDraft}
                      onChange={(e) => setBodyFatDraft(e.target.value)}
                      onBlur={() => {
                        const v = Number(bodyFatDraft)
                        if (v > 3 && v < 60) velafitActions.updateProfile({ bodyFatPct: Math.round(v * 10) / 10 })
                      }}
                      style={{ width: '100%', height: 34, borderRadius: 10, border: '1px solid var(--line-strong)', padding: '0 10px', font: 'inherit', fontSize: 13 }}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 11, color: 'var(--muted)' }}>腰围 (cm)</span>
                    <input
                      type="number"
                      step="0.5"
                      placeholder="如 68.0"
                      value={waistDraft}
                      onChange={(e) => setWaistDraft(e.target.value)}
                      onBlur={() => {
                        const v = Number(waistDraft)
                        if (v > 40 && v < 180) velafitActions.updateProfile({ waistCm: Math.round(v * 10) / 10 })
                      }}
                      style={{ width: '100%', height: 34, borderRadius: 10, border: '1px solid var(--line-strong)', padding: '0 10px', font: 'inherit', fontSize: 13 }}
                    />
                  </label>
                </div>
              </section>

              <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <b style={{ fontSize: 'var(--fs-15)' }}>每日体重明细（点击可补记/修改）</b>
                {weekWaterAndSteps.map((d, i) => {
                  const prevW = i > 0 ? weekWaterAndSteps[i - 1].weightKg : d.weightKg
                  const diff = Math.round((d.weightKg - prevW) * 10) / 10
                  const fmt = formatWeightDisplay(d.weightKg, profile)
                  return (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => openWeightModal(d.date, d.weightKg)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: '1px solid var(--line)',
                        background: 'var(--surface-2)',
                        cursor: 'pointer'
                      }}
                    >
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)' }}>
                        {d.date.slice(5)} 周{d.w}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 11, fontWeight: 700, color: diff < 0 ? '#16a34a' : diff > 0 ? '#e11d48' : 'var(--muted)' }}>
                          {diff === 0 ? '持平' : diff < 0 ? `↓ ${Math.abs(diff)} kg` : `↑ ${diff} kg`}
                        </span>
                        <b className="num" style={{ fontSize: 14, color: 'var(--ink)' }}>{fmt.full}</b>
                      </div>
                    </button>
                  )
                })}
              </section>
            </>
          ) : metricTab === 'water' ? (
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>本周每日饮水（目标 {targets.waterGoalL.toFixed(1)} L）</span>
                  <b className="num" style={{ fontSize: 28, display: 'block', color: '#0284c7' }}>
                    {((weekWaterAndSteps.reduce((s, d) => s + d.waterMl, 0) / 7) / 1000).toFixed(2)} L <small style={{ fontSize: 12, color: 'var(--muted)' }}>日均</small>
                  </b>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ height: 36, padding: '0 12px', fontSize: 12, borderRadius: 999 }}
                  onClick={() => {
                    velafitActions.addWater(TODAY_DATE, 250)
                    void triggerHaptic('success')
                  }}
                >
                  +250ml 喝一杯
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8, alignItems: 'end', height: 128 }}>
                {weekWaterAndSteps.map((d) => {
                  const pctH = Math.max(8, Math.min(100, Math.round((d.waterMl / Math.max(1000, targets.waterGoalL * 1000)) * 100)))
                  return (
                    <div key={d.date} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, height: '100%', justifyContent: 'flex-end' }}>
                      <span className="num" style={{ fontSize: 10, color: 'var(--muted)' }}>{(d.waterMl / 1000).toFixed(1)}</span>
                      <div style={{ width: '100%', maxWidth: 24, height: `${pctH}%`, borderRadius: '8px 8px 4px 4px', background: d.waterMl >= targets.waterGoalL * 1000 ? '#0284c7' : 'rgba(56,189,248,0.45)' }} />
                      <span style={{ fontSize: 11, color: 'var(--muted)' }}>{d.w}</span>
                    </div>
                  )
                })}
              </div>
            </section>
          ) : metricTab === 'steps' ? (
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>本周每日步数（目标 {targets.stepsGoal.toLocaleString()} 步）</span>
                  <b className="num" style={{ fontSize: 28, display: 'block', color: '#16a34a' }}>
                    {Math.round(weekWaterAndSteps.reduce((s, d) => s + d.steps, 0) / 7).toLocaleString()} <small style={{ fontSize: 12, color: 'var(--muted)' }}>步/天</small>
                  </b>
                </div>
                <button
                  type="button"
                  className="btn btn-soft"
                  style={{ height: 36, padding: '0 12px', fontSize: 12, borderRadius: 999 }}
                  onClick={() => {
                    const cur = metricsByDate[TODAY_DATE]?.steps ?? 0
                    velafitActions.updateDailyMetric(TODAY_DATE, { steps: cur + 1000 })
                    void triggerHaptic('success')
                  }}
                >
                  +1000 步
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8, alignItems: 'end', height: 128 }}>
                {weekWaterAndSteps.map((d) => {
                  const pctH = Math.max(8, Math.min(100, Math.round((d.steps / Math.max(3000, targets.stepsGoal)) * 100)))
                  return (
                    <div key={d.date} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, height: '100%', justifyContent: 'flex-end' }}>
                      <span className="num" style={{ fontSize: 9, color: 'var(--muted)' }}>{(d.steps / 1000).toFixed(1)}k</span>
                      <div style={{ width: '100%', maxWidth: 24, height: `${pctH}%`, borderRadius: '8px 8px 4px 4px', background: d.steps >= targets.stepsGoal ? '#16a34a' : 'rgba(52,199,123,0.45)' }} />
                      <span style={{ fontSize: 11, color: 'var(--muted)' }}>{d.w}</span>
                    </div>
                  )
                })}
              </div>
            </section>
          ) : null}

          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <b style={{ fontSize: 'var(--fs-15)' }}>🏆 习惯成就勋章</b>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
              {badges.map((b) => (
                <div
                  key={b.title}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '10px 10px',
                    borderRadius: 14,
                    background: b.unlocked ? 'var(--primary-soft)' : 'var(--surface-2)',
                    opacity: b.unlocked ? 1 : 0.6
                  }}
                >
                  <span style={{ fontSize: 22 }}>{b.icon}</span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <b style={{ fontSize: 12, color: 'var(--ink)' }}>{b.title}</b>
                    <span style={{ fontSize: 10, color: 'var(--muted)' }}>{b.desc}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="card trend" onClick={() => openWeightModal()} style={{ cursor: 'pointer' }}>
            <div className="trend-top">
              <div className="trend-k">
                <span>{p.title} · 点击记录今日体重</span>
                <div className="trend-v">
                  <b>{profile.currentWeightKg.toFixed(1)}</b>
                  <i>kg</i>
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                <span className="delta">{p.delta}</span>
                {activeWeightPoint ? (
                  <span
                    className="num"
                    style={{
                      fontSize: 'var(--fs-12)',
                      padding: '2px 8px',
                      borderRadius: 'var(--r-pill)',
                      background: 'var(--primary-soft)',
                      color: 'var(--primary-deep)',
                      fontWeight: 600
                    }}
                  >
                    {activeWeightPoint.label} · {activeWeightPoint.weightKg.toFixed(1)} kg
                  </span>
                ) : null}
              </div>
            </div>
            <svg
              className="chart"
              viewBox="0 0 320 116"
              preserveAspectRatio="none"
              aria-label={p.title}
              onClick={(e) => e.stopPropagation()}
            >
              <defs>
                <linearGradient id={`wg-${p.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6b85f8" stopOpacity=".22"></stop>
                  <stop offset="100%" stopColor="#6b85f8" stopOpacity="0"></stop>
                </linearGradient>
              </defs>
              <line x1="0" y1="30" x2="320" y2="30" stroke="rgba(11,26,51,.10)" strokeDasharray="4 4"></line>
              <path d={chart.area} fill={`url(#wg-${p.key})`}></path>
              <path
                d={chart.path}
                fill="none"
                stroke="#6b85f8"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              ></path>
              {chart.coords.map((pt, i) => {
                const isSel = selectedWeightIdx === i
                const isLast = i === chart.coords.length - 1
                return (
                  <g
                    key={`${p.key}-pt-${i}`}
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation()
                      void triggerHaptic('tick')
                      setSelectedWeightIdx(isSel ? null : i)
                    }}
                  >
                    <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSel ? 5.5 : isLast ? 4.5 : 3.2}
                      fill={isSel ? '#6b85f8' : '#fff'}
                      stroke="#6b85f8"
                      strokeWidth={isSel ? 3 : 2.2}
                    />
                  </g>
                )
              })}
            </svg>
            <div className="axis">
              {p.axis.map((a) => (
                <span key={a}>{a}</span>
              ))}
            </div>
            <div className="axis" style={{ color: 'var(--muted)' }}>
              <span>{p.foot}</span>
            </div>
          </section>

          <section className="card kcal">
            <div className="kcal-head">
              <b>摄入与消耗</b>
              <span>{p.kcalHead}</span>
            </div>
            {activeBar ? (
              <div
                className="num"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 10px',
                  borderRadius: 'var(--r-sm)',
                  background: 'var(--surface-2)',
                  fontSize: 'var(--fs-12)'
                }}
              >
                <b>{activeBar.detailLabel}</b>
                <span>
                  摄入 {activeBar.inKcal.toLocaleString()} · 消耗{' '}
                  {activeBar.outKcal !== null ? activeBar.outKcal.toLocaleString() : '—'} kcal
                </span>
              </div>
            ) : null}
            <div className="bars">
              {p.bars.map((bar, i) => {
                const isSel = selectedBarIdx === i
                return (
                  <button
                    type="button"
                    className="bg"
                    key={bar.label}
                    onClick={() => {
                      void triggerHaptic('tick')
                      setSelectedBarIdx(isSel ? null : i)
                    }}
                    style={{
                      border: 'none',
                      background: isSel ? 'var(--primary-soft)' : 'transparent',
                      borderRadius: '8px',
                      padding: '4px 2px 2px',
                      cursor: 'pointer',
                      font: 'inherit'
                    }}
                  >
                    <div className="pair">
                      <i className="in" style={{ height: `${bar.inH}%` }}></i>
                      {bar.outH === null ? null : <i className="out" style={{ height: `${bar.outH}%` }}></i>}
                    </div>
                    <em style={isSel ? { color: 'var(--primary-deep)', fontWeight: 700 } : undefined}>{bar.label}</em>
                  </button>
                )
              })}
            </div>
            <div className="kcal-legend">
              <span>
                <em style={{ background: 'var(--c-food)' }}></em>
                {p.legend[0]}
              </span>
              <span>
                <em style={{ background: 'var(--primary)' }}></em>
                {p.legend[1]}
              </span>
              <span style={{ marginLeft: 'auto', color: 'var(--muted-2)' }}>点击柱状图查看精确值</span>
            </div>
          </section>

          <SectionHead title="训练分布" href="/workout" more={p.range} />
          <section className="card dist">
            {p.dist.map(([name, w, color, value]) => (
              <div className="drow" key={name}>
                <span className="drow-k">{name}</span>
                <div className="bar">
                  <i style={{ width: `${w}%`, background: `var(--${color})` }}></i>
                </div>
                <span className="drow-n">{value}</span>
              </div>
            ))}
          </section>

          <section
            className="ai"
            role="button"
            tabIndex={0}
            style={{ cursor: 'pointer' }}
            onClick={() => {
              void triggerHaptic('light')
              setAiOpen(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setAiOpen(true)
              }
            }}
          >
            <span className="ai-ic">
              <svg aria-hidden="true">
                <use href="/icons.svg#spark"></use>
              </svg>
            </span>
            <div className="ai-body">
              <h4>AI 饮食洞察 · 点击对话教练</h4>
              <p>{p.ai}</p>
            </div>
          </section>
        </main>

        <Tabbar active="home" />
      </div>

      <WeightRulerModal
        open={weightModalOpen}
        onClose={closeWeightModal}
        initialKg={weightInput}
        dateLabel={weightTargetDate === TODAY_DATE ? '今天' : weightTargetDate.slice(5)}
        onSave={(kg) => {
          velafitActions.logWeight(weightTargetDate, kg)
        }}
      />

      <SharePosterModal open={posterOpen} onClose={() => setPosterOpen(false)} posterArgs={posterArgs} />

      <AiCoachSheet
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        mode="period_insight"
        initialPrompt={`请结合我${p.seg}的体重（当前 ${profile.currentWeightKg.toFixed(1)} kg，目标 ${profile.goalWeightKg.toFixed(1)} kg）与日均摄入（${p.avgKcal} kcal），给出饮食与训练优化建议。`}
      />
    </>
  )
}
