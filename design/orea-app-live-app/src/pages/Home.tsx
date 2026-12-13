import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { SectionHead, Statusbar, Tabbar } from '../components'
import { AmbientBackdrop } from '../components/LiquidVisuals'
import { WeightRulerModal } from '../components/WeightRulerModal'
import { triggerHaptic } from '../lib/native'
import {
  BASE_WEEK_DATES,
  TODAY_DATE,
  computeTargets,
  formatWeightDisplay,
  oreaActions,
  summarizeDayMeals,
  useOreaStore
} from '../lib/store'
import './home.css'

const RING = 2 * Math.PI * 66

function getDayIndex(dateStr: string): number {
  const hit = BASE_WEEK_DATES.findIndex((d) => d.date === dateStr)
  if (hit >= 0) return hit
  const dt = new Date(`${dateStr}T12:00:00`)
  if (Number.isNaN(dt.getTime())) return 4
  return (dt.getDay() + 6) % 7
}

function formatMonthDay(dateStr: string): { month: number; day: string; weekday: string; label: string } {
  const hit = BASE_WEEK_DATES.find((d) => d.date === dateStr)
  const [, mStr, dStr] = dateStr.split('-')
  const month = Number(mStr) || 9
  const day = hit ? hit.d : String(Number(dStr) || 18)
  if (hit) {
    return { month, day, weekday: hit.w, label: hit.label }
  }
  const names = ['一', '二', '三', '四', '五', '六', '日']
  const w = names[getDayIndex(dateStr)]
  return { month, day, weekday: w, label: dateStr === TODAY_DATE ? '今天' : `周${w}` }
}

type EditingMetric = null | 'steps' | 'water' | 'sleep' | 'weight'

export default function Home() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const store = useOreaStore()
  const { profile, mealsByDate, metricsByDate, plan, workoutLogs, selectedDate } = store

  const qDay = params.get('day')
  const qDate = params.get('date')
  const qPeriod = params.get('period')

  const [period, setPeriod] = useState<'d' | 'w' | 'm'>(
    qPeriod === 'w' || qPeriod === 'm' ? qPeriod : 'd'
  )

  useEffect(() => {
    if (qDate && /^\d{4}-\d{2}-\d{2}$/.test(qDate) && qDate !== selectedDate) {
      oreaActions.setSelectedDate(qDate)
      return
    }
    if (qDay) {
      const hit = BASE_WEEK_DATES.find((d) => d.d === qDay)
      if (hit && hit.date !== selectedDate) {
        oreaActions.setSelectedDate(hit.date)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qDate, qDay])

  const activeDate = selectedDate || TODAY_DATE
  const targets = computeTargets(profile)
  const dayMeals = summarizeDayMeals(mealsByDate[activeDate])
  const rawMetric = metricsByDate[activeDate] ?? {
    steps: 0,
    waterMl: 0,
    sleepMin: 0,
    weightKg: profile.currentWeightKg,
    extraBurnKcal: 0
  }

  // Day workout logs & burn calculation
  const dayLogs = workoutLogs.filter((l) => l.date === activeDate)
  const dayBurn = rawMetric.extraBurnKcal
  const dayIntake = dayMeals.kcal
  const dynamicBudget = profile.dynamicKcalBudget ?? true
  const effectiveKcalLimit = dynamicBudget ? targets.kcalLimit + dayBurn : targets.kcalLimit
  const dayLeft = Math.max(0, effectiveKcalLimit - dayIntake)
  const realtimeTotalOut = targets.tdee + dayBurn
  const realtimeDeficit = realtimeTotalOut - dayIntake

  const homeModules = profile.homeModules ?? {
    workout: true,
    steps: true,
    water: true,
    weight: true,
    deficit: true
  }
  const [weightRulerOpen, setWeightRulerOpen] = useState(false)
  const [moduleSheetOpen, setModuleSheetOpen] = useState(false)
  const curWeightFmt = formatWeightDisplay(rawMetric.weightKg, profile)
  const goalWeightFmt = formatWeightDisplay(profile.goalWeightKg, profile)

  // Training plan for activeDate
  const dayIndex = getDayIndex(activeDate)
  const planDay = plan.days[dayIndex] ?? plan.days[4]
  const isTrainDay = planDay.enabled && planDay.exercises.length > 0
  const totalDaySets = planDay.exercises.reduce((s, e) => s + e.sets, 0)

  const nextTrainInfo = (() => {
    for (let offset = 1; offset <= 7; offset++) {
      const candidate = plan.days[(dayIndex + offset) % 7]
      if (candidate && candidate.enabled && candidate.exercises.length > 0) {
        const prefix = offset === 1 ? '明天' : `周${candidate.weekday}`
        return `下个训练日：${prefix} · ${candidate.title}`
      }
    }
    return '尚未安排训练日 · 点击右上角编辑课表'
  })()

  // Weekly & Monthly dynamic aggregations from store
  const activeWeekDates = BASE_WEEK_DATES.filter((d) => {
    const m = mealsByDate[d.date]
    const met = metricsByDate[d.date]
    return (m && m.length > 0) || (met && (met.steps > 0 || met.waterMl > 0 || met.extraBurnKcal > 0))
  })
  const weekDenom = Math.max(1, activeWeekDates.length)
  const weekTotals = activeWeekDates.reduce(
    (acc, d) => {
      const ms = summarizeDayMeals(mealsByDate[d.date])
      const met = metricsByDate[d.date]
      acc.intake += ms.kcal
      acc.carb += ms.carb
      acc.pro += ms.protein
      acc.fat += ms.fat
      acc.burn += met?.extraBurnKcal ?? 0
      acc.steps += met?.steps ?? 0
      acc.waterMl += met?.waterMl ?? 0
      acc.sleepMin += met?.sleepMin ?? 0
      return acc
    },
    { intake: 0, carb: 0, pro: 0, fat: 0, burn: 0, steps: 0, waterMl: 0, sleepMin: 0 }
  )

  const monthMealKeys = Object.keys(mealsByDate).filter(
    (k) => k.startsWith('2026-09-') && (mealsByDate[k]?.length ?? 0) > 0
  )
  const monthDenom = Math.max(1, monthMealKeys.length)
  const monthIntakeAvg = Math.round(
    monthMealKeys.reduce((s, k) => s + summarizeDayMeals(mealsByDate[k]).kcal, 0) / monthDenom
  )

  const avgIntake = period === 'w' ? Math.round(weekTotals.intake / weekDenom) : monthIntakeAvg
  const avgBurn = Math.round(weekTotals.burn / weekDenom)
  const avgCarb = Math.round(weekTotals.carb / weekDenom)
  const avgPro = Math.round(weekTotals.pro / weekDenom)
  const avgFat = Math.round(weekTotals.fat / weekDenom)
  const avgSteps = Math.round(weekTotals.steps / weekDenom)
  const avgWaterL = (weekTotals.waterMl / weekDenom / 1000).toFixed(1)
  const avgSleepMin = Math.round(weekTotals.sleepMin / weekDenom)

  const displayIntake = period === 'd' ? dayIntake : avgIntake
  const displayBurn = period === 'd' ? dayBurn : avgBurn
  const displayCarb = period === 'd' ? Math.round(dayMeals.carb) : avgCarb
  const displayPro = period === 'd' ? Math.round(dayMeals.protein) : avgPro
  const displayFat = period === 'd' ? Math.round(dayMeals.fat) : avgFat

  const pct = (val: number, max: number) => (max > 0 ? Math.min(100, Math.round((val / max) * 100)) : 0)
  const ringOffset = RING * (1 - Math.min(1, Math.max(0, displayIntake / Math.max(1, targets.kcalLimit))))
  const centerVal = Math.max(0, targets.kcalLimit - displayIntake)
  const centerLbl = period === 'd' ? '还可以吃' : '日均还可以吃'

  const sleepH = Math.floor(rawMetric.sleepMin / 60)
  const sleepM = String(rawMetric.sleepMin % 60).padStart(2, '0')
  const waterL = (rawMetric.waterMl / 1000).toFixed(1)

  const weightPct = (() => {
    const span = profile.initialWeightKg - profile.goalWeightKg
    if (Math.abs(span) < 0.1) return 100
    const done = profile.initialWeightKg - rawMetric.weightKg
    return Math.min(100, Math.max(10, Math.round((done / span) * 100)))
  })()

  const md = formatMonthDay(activeDate)
  const enabledTrainDaysCount = plan.days.filter((d) => d.enabled).length

  // Quick metric editor modal state
  const [editingMetric, setEditingMetric] = useState<EditingMetric>(null)
  const [draftVal, setDraftVal] = useState<number>(0)

  const openMetricEditor = (kind: Exclude<EditingMetric, null>) => {
    void triggerHaptic('light')
    if (kind === 'weight') {
      setWeightRulerOpen(true)
      return
    }
    if (kind === 'steps') setDraftVal(rawMetric.steps)
    else if (kind === 'water') setDraftVal(rawMetric.waterMl)
    else if (kind === 'sleep') setDraftVal(rawMetric.sleepMin)
    setEditingMetric(kind)
  }

  const saveMetricEditor = () => {
    if (!editingMetric) return
    if (editingMetric === 'steps') {
      oreaActions.updateDailyMetric(activeDate, { steps: Math.max(0, Math.round(draftVal)) })
    } else if (editingMetric === 'water') {
      oreaActions.updateDailyMetric(activeDate, { waterMl: Math.max(0, Math.round(draftVal)) })
    } else if (editingMetric === 'sleep') {
      oreaActions.updateDailyMetric(activeDate, { sleepMin: Math.max(0, Math.min(960, Math.round(draftVal))) })
    } else if (editingMetric === 'weight') {
      oreaActions.logWeight(activeDate, Number(draftVal.toFixed(1)))
    }
    void triggerHaptic('success')
    setEditingMetric(null)
  }

  const periodLogs = period === 'd' ? dayLogs : workoutLogs

  return (
    <>
      <div className="screen p-home">
        <AmbientBackdrop mood="day" />
        <Statusbar />

        <div className="topbar">
          <div className="topbar-row">
            <div className="greet">
              <span className="date">
                {period === 'd'
                  ? `${md.month} 月 ${md.day} 日 周${md.weekday}`
                  : `9 月 18 日 · ${period === 'w' ? '本周' : '本月'}`}
              </span>
              <h1 className="page-title">
                {period === 'd' ? md.label : period === 'w' ? '本周' : '本月'}
              </h1>
            </div>
            <div className="top-actions">
              <button
                type="button"
                className="dot-btn"
                aria-label="自定义首页模块"
                onClick={() => {
                  void triggerHaptic('light')
                  setModuleSheetOpen(true)
                }}
              >
                <span style={{ fontSize: 15, lineHeight: 1 }}>⚙️</span>
              </button>
              <Link to="/insights" className="dot-btn" aria-label="数据趋势">
                <svg width="18" height="18" aria-hidden="true">
                  <use href="/icons.svg#trend"></use>
                </svg>
              </Link>
              <Link to="/me" className="avatar" aria-label="我的">
                {profile.avatarPhotoUrl ? (
                  <img
                    src={profile.avatarPhotoUrl}
                    alt={profile.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
                  />
                ) : (
                  profile.avatarText || 'YS'
                )}
              </Link>
            </div>
          </div>
          <div className="segmented" role="tablist" aria-label="周期">
            {([
              ['d', '按天'],
              ['w', '按周'],
              ['m', '按月']
            ] as const).map(([k, label]) => (
              <a
                key={k}
                href="#"
                aria-current={period === k ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  void triggerHaptic('tick')
                  setPeriod(k)
                }}
              >
                {label}
              </a>
            ))}
          </div>
        </div>

        <main className="content">
          {period === 'd' ? (
            <div className="wk" aria-label="本周">
              {BASE_WEEK_DATES.map((d) => {
                const isSel = d.date === activeDate
                return (
                  <a
                    key={d.date}
                    className={isSel ? 'wk-d today' : 'wk-d'}
                    data-day={d.d}
                    href="#"
                    aria-current={isSel ? 'date' : undefined}
                    onClick={(e) => {
                      e.preventDefault()
                      void triggerHaptic('tick')
                      oreaActions.setSelectedDate(d.date)
                    }}
                  >
                    <b>{d.w}</b>
                    <span>{d.d}</span>
                  </a>
                )
              })}
            </div>
          ) : null}

          <section className="card hero">
            <div className="hero-top">
              <Link to={`/nutrition?date=${activeDate}`} className="ring-wrap" aria-label="查看饮食预算">
                <svg viewBox="0 0 160 160" aria-hidden="true">
                  <defs>
                    <linearGradient id="ringgrad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#8fa5ff"></stop>
                      <stop offset="60%" stopColor="#6b85f8"></stop>
                      <stop offset="100%" stopColor="#4a63d8"></stop>
                    </linearGradient>
                  </defs>
                  <circle className="ring-track" cx="80" cy="80" r="66"></circle>
                  <circle
                    className="ring-val"
                    cx="80"
                    cy="80"
                    r="66"
                    strokeDasharray="414.7"
                    strokeDashoffset={ringOffset}
                  ></circle>
                </svg>
                <div className="ring-center">
                  <span className="lbl">{centerLbl}</span>
                  <span className="val num">
                    {(period === 'd' ? dayLeft : centerVal).toLocaleString('en-US')}
                  </span>
                  <span className="unit">kcal</span>
                </div>
              </Link>
              <div className="hero-stats">
                <div className="hs">
                  <span className="hs-lbl">{period === 'd' ? '摄入热量' : '日均摄入'}</span>
                  <span className="hs-line">
                    <span className="hs-val num">{displayIntake.toLocaleString('en-US')}</span>
                    <span className="hs-unit">kcal</span>
                  </span>
                  <div className="bar">
                    <i style={{ width: `${pct(displayIntake, targets.kcalLimit)}%` }}></i>
                  </div>
                </div>
                <div className="hs">
                  <span className="hs-lbl">{period === 'd' ? '热量消耗' : '日均消耗'}</span>
                  <span className="hs-line">
                    <span className="hs-val num">{displayBurn.toLocaleString('en-US')}</span>
                    <span className="hs-unit">kcal</span>
                  </span>
                  <div className="bar">
                    <i className="burn" style={{ width: `${pct(displayBurn, targets.burnGoal)}%` }}></i>
                  </div>
                </div>
              </div>
            </div>
            <div className="hero-foot">
              <span>
                {period === 'd' ? '动态预算' : `${period === 'w' ? '本周' : '本月'}摄入`}（上限{' '}
                <b>{(period === 'd' ? effectiveKcalLimit : targets.kcalLimit).toLocaleString('en-US')}</b> kcal）
              </span>
              <button
                type="button"
                onClick={() => {
                  void triggerHaptic('tick')
                  oreaActions.updateProfile({ dynamicKcalBudget: !dynamicBudget })
                }}
                style={{
                  border: 'none',
                  background: dynamicBudget ? 'var(--primary-soft)' : 'rgba(11,26,51,0.06)',
                  color: dynamicBudget ? 'var(--primary)' : 'var(--muted)',
                  borderRadius: 999,
                  padding: '3px 9px',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                {dynamicBudget ? '⚡ 运动加回预算' : '静态预算'}
              </button>
            </div>
          </section>

          {/* 实时热量缺口看板 */}
          {period === 'd' && homeModules.deficit ? (
            <section
              className="card"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '12px 16px'
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>
                  今日实时热量缺口（支出 {realtimeTotalOut} vs 摄入 {dayIntake}）
                </span>
                <b className="num" style={{ fontSize: 18, color: realtimeDeficit > 650 ? '#d97706' : realtimeDeficit >= 0 ? '#16a34a' : '#e11d48' }}>
                  {realtimeDeficit >= 0 ? `缺口 ${realtimeDeficit} kcal` : `盈余 +${Math.abs(realtimeDeficit)} kcal`}
                </b>
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '4px 10px',
                  borderRadius: 999,
                  background: realtimeDeficit > 650 ? '#fef3c7' : realtimeDeficit >= 200 ? '#dcfce7' : '#fee2e2',
                  color: realtimeDeficit > 650 ? '#92400e' : realtimeDeficit >= 200 ? '#166534' : '#991b1b',
                  whiteSpace: 'nowrap'
                }}
              >
                {realtimeDeficit > 650 ? '⚠️ 缺口偏大' : realtimeDeficit >= 200 ? '✓ 黄金燃脂' : '接近平衡'}
              </span>
            </section>
          ) : null}

          <section className="card macros" aria-label="每日营养预算">
            <div className="m">
              <span className="m-name">碳水</span>
              <div className="m-top">
                <span className="m-val num">{displayCarb}</span>
                <span className="m-max">/ {targets.carbMax} g</span>
              </div>
              <div className="bar">
                <i className="carb" style={{ width: `${pct(displayCarb, targets.carbMax)}%` }}></i>
              </div>
            </div>
            <div className="m">
              <span className="m-name">蛋白质</span>
              <div className="m-top">
                <span className="m-val num">{displayPro}</span>
                <span className="m-max">/ {targets.proteinMax} g</span>
              </div>
              <div className="bar">
                <i className="pro" style={{ width: `${pct(displayPro, targets.proteinMax)}%` }}></i>
              </div>
            </div>
            <div className="m">
              <span className="m-name">脂肪</span>
              <div className="m-top">
                <span className="m-val num">{displayFat}</span>
                <span className="m-max">/ {targets.fatMax} g</span>
              </div>
              <div className="bar">
                <i className="fat" style={{ width: `${pct(displayFat, targets.fatMax)}%` }}></i>
              </div>
            </div>
          </section>

          <button
            type="button"
            className="card"
            onClick={() => {
              void triggerHaptic('light')
              navigate('/agent')
            }}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              padding: '13px 16px',
              textAlign: 'left',
              cursor: 'pointer',
              background: 'linear-gradient(135deg, rgba(107,133,248,0.12), rgba(56,189,248,0.08))',
              border: '1px solid rgba(107,133,248,0.22)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 12,
                  background: '#0b1a33',
                  color: '#fff',
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 16,
                  flexShrink: 0
                }}
              >
                ✨
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)' }}>Orea AI 教练</div>
                <div style={{ fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  一句话记饮食、同步体重或定制 7 日计划
                </div>
              </div>
            </div>
            <span style={{ fontSize: 16, color: 'var(--primary)', fontWeight: 700, flexShrink: 0 }}>›</span>
          </button>

          {homeModules.workout ? (
            <>
              <SectionHead
                title={period === 'd' ? '今日训练' : period === 'w' ? '本周训练' : '本月训练'}
                href="/workout"
                more="查看计划"
              />
              <section className="card train">
            {period === 'd' ? (
              isTrainDay ? (
                <>
                  <div className="train-main">
                    <img
                      className="train-img"
                      src={planDay.exercises[0]?.img || '/assets/ex-barbell.png'}
                      alt={planDay.title}
                    />
                    <div className="train-body">
                      <h3>{planDay.title}</h3>
                      <span className="train-meta">
                        {planDay.exercises.length} 个动作 · {totalDaySets} 组 · 约 {planDay.estimatedMin} 分钟
                      </span>
                      <span className="train-next">{nextTrainInfo}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    onClick={() => {
                      void triggerHaptic('medium')
                      oreaActions.startSession({ dayIndex, date: activeDate })
                      navigate('/session')
                    }}
                  >
                    <svg width="17" height="17" aria-hidden="true">
                      <use href="/icons.svg#play"></use>
                    </svg>
                    开始训练
                  </button>
                </>
              ) : (
                <>
                  <div className="train-main">
                    <img className="train-img" src="/assets/ex-stretch.png" alt="肌肉恢复" />
                    <div className="train-body">
                      <h3>今日休息 · 肌肉恢复日</h3>
                      <span className="train-meta">主动恢复 · 轻度拉伸与泡沫轴放松</span>
                      <span className="train-next">{nextTrainInfo}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 'var(--s2)' }}>
                    <Link className="btn btn-soft" style={{ flex: 1 }} to="/plan-editor">
                      调整训练计划
                    </Link>
                    <Link className="btn btn-ghost" style={{ flex: 1 }} to="/library">
                      浏览动作库
                    </Link>
                  </div>
                </>
              )
            ) : (
              <>
                <div className="train-main">
                  <img className="train-img" src="/assets/ex-barbell.png" alt={plan.name} />
                  <div className="train-body">
                    <h3>{plan.name}</h3>
                    <span className="train-meta">
                      每周 {enabledTrainDaysCount} 个训练日 · 已完成 {plan.completedSessions}/{plan.totalSessions} 次课
                    </span>
                    <span className="train-next">{nextTrainInfo}</span>
                  </div>
                </div>
                <Link className="btn btn-primary btn-block" to="/workout">
                  查看完整训练课表
                </Link>
              </>
            )}
          </section>
            </>
          ) : null}

          <SectionHead
            title={period === 'd' ? '今日进度' : `${period === 'w' ? '本周' : '本月'}进度`}
            href="/insights"
            more="全部数据"
          />
          <section className="metrics">
            {period === 'd' ? (
              <>
                {homeModules.steps ? (
                <div
                  className="metric"
                  role="button"
                  tabIndex={0}
                  onClick={() => openMetricEditor('steps')}
                  onKeyDown={(e) => e.key === 'Enter' && openMetricEditor('steps')}
                  style={{ cursor: 'pointer' }}
                >
                  <div className="metric-head" style={{ justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s2)' }}>
                      <span className="metric-ic ic-run">
                        <svg aria-hidden="true">
                          <use href="/icons.svg#steps"></use>
                        </svg>
                      </span>
                      <span className="metric-name">步数</span>
                    </div>
                    <span style={{ fontSize: 'var(--fs-11)', color: 'var(--muted-2)' }}>24h ›</span>
                  </div>
                  <div className="metric-val">
                    <b>{rawMetric.steps.toLocaleString('en-US')}</b>
                    <span>/ {targets.stepsGoal.toLocaleString('en-US')} 步</span>
                  </div>
                  {/* 24h 分时微型柱状图 */}
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 22, marginTop: 2 }} aria-hidden="true">
                    {[18, 12, 34, 62, 48, 28, 76, 94, 52, 68, 42, 30].map((h, i) => (
                      <span
                        key={i}
                        style={{
                          flex: 1,
                          height: `${Math.max(18, Math.round((h * Math.min(100, pct(rawMetric.steps, targets.stepsGoal))) / 100))}%`,
                          borderRadius: 3,
                          background: i >= 6 && i <= 8 ? 'var(--c-run)' : 'rgba(52, 199, 123, 0.35)'
                        }}
                      />
                    ))}
                  </div>
                </div>
                ) : null}

                {homeModules.water ? (
                <div
                  className="metric"
                  role="button"
                  tabIndex={0}
                  onClick={() => openMetricEditor('water')}
                  onKeyDown={(e) => e.key === 'Enter' && openMetricEditor('water')}
                  style={{ cursor: 'pointer', position: 'relative', overflow: 'hidden' }}
                >
                  <div className="metric-head" style={{ justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s2)' }}>
                      <span className="metric-ic ic-water">
                        <svg aria-hidden="true">
                          <use href="/icons.svg#water"></use>
                        </svg>
                      </span>
                      <span className="metric-name">饮水</span>
                    </div>
                    <button
                      type="button"
                      className="num"
                      aria-label="快捷喝水 +250ml"
                      onClick={(e) => {
                        e.stopPropagation()
                        oreaActions.addWater(activeDate, 250)
                        void triggerHaptic('light')
                      }}
                      style={{
                        height: '24px',
                        padding: '0 8px',
                        borderRadius: 'var(--r-pill)',
                        background: 'var(--c-water-soft)',
                        color: '#2a87e0',
                        fontSize: 'var(--fs-11)',
                        fontWeight: 700
                      }}
                    >
                      +250ml
                    </button>
                  </div>
                  <div className="metric-val">
                    <b>{waterL}</b>
                    <span>/ {targets.waterGoalL.toFixed(1)} L</span>
                  </div>
                  {/* 饮水刻度液面微图 */}
                  <div
                    style={{
                      height: 22,
                      borderRadius: 8,
                      background: 'rgba(42, 135, 224, 0.08)',
                      position: 'relative',
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0 6px'
                    }}
                  >
                    <div
                      style={{
                        position: 'absolute',
                        left: 0,
                        top: 0,
                        bottom: 0,
                        width: `${pct(rawMetric.waterMl, targets.waterGoalL * 1000)}%`,
                        background: 'linear-gradient(90deg, rgba(56,189,248,0.45), rgba(42,135,224,0.72))',
                        borderRadius: 8,
                        transition: 'width .25s ease'
                      }}
                    />
                    <span style={{ position: 'relative', fontSize: 10, fontWeight: 700, color: '#0369a1' }}>
                      💧 {pct(rawMetric.waterMl, targets.waterGoalL * 1000)}%
                    </span>
                    <span style={{ position: 'relative', fontSize: 9, color: '#0284c7' }}>
                      {rawMetric.waterMl} ml
                    </span>
                  </div>
                </div>
                ) : null}

                <div
                  className="metric"
                  role="button"
                  tabIndex={0}
                  onClick={() => openMetricEditor('sleep')}
                  onKeyDown={(e) => e.key === 'Enter' && openMetricEditor('sleep')}
                  style={{ cursor: 'pointer' }}
                >
                  <div className="metric-head" style={{ justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s2)' }}>
                      <span className="metric-ic ic-sleep">
                        <svg aria-hidden="true">
                          <use href="/icons.svg#sleep"></use>
                        </svg>
                      </span>
                      <span className="metric-name">睡眠</span>
                    </div>
                    <span style={{ fontSize: 'var(--fs-11)', color: 'var(--muted-2)' }}>记录 ›</span>
                  </div>
                  <div className="metric-val">
                    <b>
                      {sleepH}
                      <small style={{ fontSize: 'var(--fs-12)' }}>h</small>
                      {sleepM}
                      <small style={{ fontSize: 'var(--fs-12)' }}>m</small>
                    </b>
                    <span>/ 8 小时</span>
                  </div>
                  <div className="bar">
                    <i className="sleep" style={{ width: `${pct(rawMetric.sleepMin, targets.sleepGoalMin)}%` }}></i>
                  </div>
                </div>

                {homeModules.weight ? (
                <div
                  className="metric"
                  role="button"
                  tabIndex={0}
                  onClick={() => openMetricEditor('weight')}
                  onKeyDown={(e) => e.key === 'Enter' && openMetricEditor('weight')}
                  style={{ cursor: 'pointer' }}
                >
                  <div className="metric-head" style={{ justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s2)' }}>
                      <span className="metric-ic ic-weight">
                        <svg aria-hidden="true">
                          <use href="/icons.svg#weight"></use>
                        </svg>
                      </span>
                      <span className="metric-name">体重</span>
                    </div>
                    <span style={{ fontSize: 'var(--fs-11)', color: 'var(--muted-2)' }}>标尺 ›</span>
                  </div>
                  <div className="metric-val">
                    <b>{curWeightFmt.value}</b>
                    <span>/ 目标 {goalWeightFmt.full}</span>
                  </div>
                  {/* 半圆弧体重仪表盘微图 */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <svg viewBox="0 0 80 42" style={{ width: 64, height: 24, overflow: 'visible' }} aria-hidden="true">
                      <path d="M 8 38 A 32 32 0 0 1 72 38" fill="none" stroke="rgba(11,26,51,0.1)" strokeWidth="7" strokeLinecap="round" />
                      <path
                        d="M 8 38 A 32 32 0 0 1 72 38"
                        fill="none"
                        stroke="#a855f7"
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray="100.5"
                        strokeDashoffset={100.5 * (1 - weightPct / 100)}
                      />
                    </svg>
                    <span style={{ fontSize: 10, fontWeight: 700, color: '#9333ea' }}>
                      BMI {targets.bmi} · {targets.bmiLabel}
                    </span>
                  </div>
                </div>
                ) : null}
              </>
            ) : (
              <>
                <Link className="metric" to="/insights">
                  <div className="metric-head">
                    <span className="metric-ic ic-run">
                      <svg aria-hidden="true">
                        <use href="/icons.svg#steps"></use>
                      </svg>
                    </span>
                    <span className="metric-name">日均步数</span>
                  </div>
                  <div className="metric-val">
                    <b>{avgSteps.toLocaleString('en-US')}</b>
                    <span>/ {targets.stepsGoal.toLocaleString('en-US')} 步</span>
                  </div>
                  <div className="bar">
                    <i className="run" style={{ width: `${pct(avgSteps, targets.stepsGoal)}%` }}></i>
                  </div>
                </Link>
                <Link className="metric" to="/insights">
                  <div className="metric-head">
                    <span className="metric-ic ic-water">
                      <svg aria-hidden="true">
                        <use href="/icons.svg#water"></use>
                      </svg>
                    </span>
                    <span className="metric-name">日均饮水</span>
                  </div>
                  <div className="metric-val">
                    <b>{avgWaterL}</b>
                    <span>/ {targets.waterGoalL.toFixed(1)} L</span>
                  </div>
                  <div className="bar">
                    <i
                      className="water"
                      style={{ width: `${pct(Number(avgWaterL) * 1000, targets.waterGoalL * 1000)}%` }}
                    ></i>
                  </div>
                </Link>
                <Link className="metric" to="/insights">
                  <div className="metric-head">
                    <span className="metric-ic ic-sleep">
                      <svg aria-hidden="true">
                        <use href="/icons.svg#sleep"></use>
                      </svg>
                    </span>
                    <span className="metric-name">日均睡眠</span>
                  </div>
                  <div className="metric-val">
                    <b>
                      {Math.floor(avgSleepMin / 60)}h{String(avgSleepMin % 60).padStart(2, '0')}m
                    </b>
                    <span>/ 8 小时</span>
                  </div>
                  <div className="bar">
                    <i className="sleep" style={{ width: `${pct(avgSleepMin, targets.sleepGoalMin)}%` }}></i>
                  </div>
                </Link>
                <Link className="metric" to="/insights">
                  <div className="metric-head">
                    <span className="metric-ic ic-weight">
                      <svg aria-hidden="true">
                        <use href="/icons.svg#weight"></use>
                      </svg>
                    </span>
                    <span className="metric-name">体重变化</span>
                  </div>
                  <div className="metric-val">
                    <b>{(profile.currentWeightKg - profile.initialWeightKg).toFixed(1)}</b>
                    <span>/ 累计 kg</span>
                  </div>
                  <div className="bar">
                    <i className="weight" style={{ width: `${weightPct}%` }}></i>
                  </div>
                </Link>
              </>
            )}
          </section>

          <SectionHead
            title={period === 'd' ? '运动记录' : period === 'w' ? '本周运动' : '本月运动'}
            href="/workout?tab=history"
            more="全部"
          />
          {periodLogs.length > 0 ? (
            <section className="card acts">
              {periodLogs.map((log) => (
                <div
                  className="act"
                  key={log.id}
                  role="button"
                  tabIndex={0}
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate('/workout?tab=history')}
                  onKeyDown={(e) => e.key === 'Enter' && navigate('/workout?tab=history')}
                >
                  <span className={`act-ic ${log.kind === 'strength' ? 'strength' : 'walk'}`}>
                    <svg aria-hidden="true">
                      <use href={`/icons.svg#${log.kind === 'strength' ? 'dumbbell' : 'steps'}`}></use>
                    </svg>
                  </span>
                  <div className="act-body">
                    <span className="act-name">{log.title}</span>
                    <span className="act-meta">
                      {log.weekdayLabel}
                      <i></i>
                      {log.durationMin} 分钟
                      <i></i>
                      {log.kind === 'strength'
                        ? `${log.totalVolumeKg.toLocaleString('en-US')} kg 总容量`
                        : `${log.distanceKm ?? 2.5} km`}
                    </span>
                  </div>
                  <div className="act-kcal">
                    {log.kcal}
                    <span>kcal</span>
                  </div>
                </div>
              ))}
            </section>
          ) : (
            <section className="card acts">
              <p className="acts-empty">
                这一天还没有运动记录。完成一次跟练或外出步行，消耗会自动同步到这里。
              </p>
            </section>
          )}
        </main>

        {editingMetric ? (
          <div
            className="lg-modal-overlay"
            role="dialog"
            aria-modal="true"
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 65,
              background: 'rgba(11, 26, 51, 0.34)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center'
            }}
            onClick={() => setEditingMetric(null)}
          >
            <section
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '390px',
                background: 'var(--surface)',
                borderRadius: '24px 24px 0 0',
                padding: '12px 20px 36px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
                boxShadow: 'var(--shadow-lg)'
              }}
            >
              <div
                style={{
                  width: '36px',
                  height: '4px',
                  borderRadius: '2px',
                  background: 'var(--line-strong)',
                  margin: '0 auto'
                }}
              />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <b style={{ fontSize: 'var(--fs-17)' }}>
                  {editingMetric === 'steps'
                    ? '记录今日步数'
                    : editingMetric === 'water'
                      ? '记录今日饮水'
                      : editingMetric === 'sleep'
                        ? '记录昨晚睡眠'
                        : '记录今日体重'}
                </b>
                <Link
                  to={editingMetric === 'weight' ? '/insights?quick=weight' : '/insights'}
                  style={{ fontSize: 'var(--fs-12)', color: 'var(--primary-deep)', fontWeight: 600 }}
                  onClick={() => setEditingMetric(null)}
                >
                  查看趋势 ›
                </Link>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '14px 16px',
                  borderRadius: 'var(--r-md)',
                  background: 'var(--surface-3)'
                }}
              >
                <button
                  type="button"
                  className="dot-btn"
                  aria-label="减少"
                  onClick={() => {
                    void triggerHaptic('tick')
                    if (editingMetric === 'steps') setDraftVal((v) => Math.max(0, v - 500))
                    else if (editingMetric === 'water') setDraftVal((v) => Math.max(0, v - 250))
                    else if (editingMetric === 'sleep') setDraftVal((v) => Math.max(0, v - 15))
                    else setDraftVal((v) => Math.max(30, Math.round((v - 0.1) * 10) / 10))
                  }}
                >
                  −
                </button>
                <div className="num" style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 'var(--fs-34)', fontWeight: 700, lineHeight: 1.1 }}>
                    {editingMetric === 'steps'
                      ? Math.round(draftVal).toLocaleString('en-US')
                      : editingMetric === 'water'
                        ? `${Math.round(draftVal)} ml`
                        : editingMetric === 'sleep'
                          ? `${Math.floor(draftVal / 60)}h ${String(Math.round(draftVal) % 60).padStart(2, '0')}m`
                          : `${draftVal.toFixed(1)} kg`}
                  </div>
                  <small style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                    {editingMetric === 'steps'
                      ? `目标 ${targets.stepsGoal.toLocaleString('en-US')} 步`
                      : editingMetric === 'water'
                        ? `合 ${(draftVal / 1000).toFixed(2)} L · 目标 ${targets.waterGoalL.toFixed(1)} L`
                        : editingMetric === 'sleep'
                          ? '目标 8h 00m'
                          : `目标 ${profile.goalWeightKg.toFixed(1)} kg · BMI ${targets.bmi}`}
                  </small>
                </div>
                <button
                  type="button"
                  className="dot-btn"
                  aria-label="增加"
                  onClick={() => {
                    void triggerHaptic('tick')
                    if (editingMetric === 'steps') setDraftVal((v) => v + 500)
                    else if (editingMetric === 'water') setDraftVal((v) => v + 250)
                    else if (editingMetric === 'sleep') setDraftVal((v) => Math.min(960, v + 15))
                    else setDraftVal((v) => Math.min(250, Math.round((v + 0.1) * 10) / 10))
                  }}
                >
                  ＋
                </button>
              </div>

              <input
                type="range"
                min={editingMetric === 'steps' ? 0 : editingMetric === 'water' ? 0 : editingMetric === 'sleep' ? 180 : 40}
                max={
                  editingMetric === 'steps'
                    ? 25000
                    : editingMetric === 'water'
                      ? 4000
                      : editingMetric === 'sleep'
                        ? 720
                        : 140
                }
                step={editingMetric === 'steps' ? 100 : editingMetric === 'water' ? 50 : editingMetric === 'sleep' ? 5 : 0.1}
                value={draftVal}
                onChange={(e) => setDraftVal(Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--primary)' }}
              />

              <div style={{ display: 'flex', gap: 'var(--s2)' }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ flex: 1 }}
                  onClick={() => setEditingMetric(null)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  onClick={saveMetricEditor}
                >
                  保存记录
                </button>
              </div>
            </section>
          </div>
        ) : null}

        <WeightRulerModal
          open={weightRulerOpen}
          onClose={() => setWeightRulerOpen(false)}
          initialKg={rawMetric.weightKg}
          dateLabel={activeDate === TODAY_DATE ? '今天' : activeDate.slice(5)}
          onSave={(kg) => {
            oreaActions.logWeight(activeDate, kg)
          }}
        />

        {moduleSheetOpen ? (
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setModuleSheetOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 88,
              background: 'rgba(11, 26, 51, 0.44)',
              backdropFilter: 'blur(10px)',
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
                maxWidth: 396,
                borderRadius: '26px 26px 0 0',
                padding: '18px 20px 28px',
                display: 'flex',
                flexDirection: 'column',
                gap: 12
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <b style={{ fontSize: 'var(--fs-17)' }}>自定义首页模块显隐</b>
                <button type="button" className="dot-btn" onClick={() => setModuleSheetOpen(false)} aria-label="关闭">
                  ✕
                </button>
              </div>
              {(
                [
                  ['deficit', '🔥 实时热量缺口看板'],
                  ['workout', '🏋️ 今日训练计划卡'],
                  ['steps', '👟 步数 24h 微型柱图'],
                  ['water', '💧 饮水液面水位卡'],
                  ['weight', '⚖️ 体重半圆仪表盘']
                ] as const
              ).map(([k, label]) => {
                const on = homeModules[k]
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      void triggerHaptic('tick')
                      oreaActions.updateProfile({
                        homeModules: { ...homeModules, [k]: !on }
                      })
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: 14,
                      border: '1px solid var(--line)',
                      background: on ? 'var(--surface)' : 'var(--surface-2)',
                      cursor: 'pointer'
                    }}
                  >
                    <span style={{ fontSize: 'var(--fs-14)', fontWeight: 600, color: 'var(--ink)' }}>{label}</span>
                    <span
                      style={{
                        padding: '3px 10px',
                        borderRadius: 999,
                        fontSize: 11,
                        fontWeight: 700,
                        background: on ? 'var(--ink)' : 'rgba(11,26,51,0.08)',
                        color: on ? '#fff' : 'var(--muted)'
                      }}
                    >
                      {on ? '显示中' : '已隐藏'}
                    </span>
                  </button>
                )
              })}
            </section>
          </div>
        ) : null}

        <Tabbar active="home" />
      </div>
    </>
  )
}
