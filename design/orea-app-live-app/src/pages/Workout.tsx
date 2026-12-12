import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { SectionHead, Statusbar, Tabbar } from '../components'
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

export default function Workout() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const store = useOreaStore()
  const { plan, workoutLogs, selectedDate, profile } = store

  const activeTab = params.get('tab') === 'history' ? 'history' : 'plan'
  const qDay = params.get('day')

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
  const [quickKind, setQuickKind] = useState<'cardio' | 'walk' | 'strength'>('cardio')
  const [quickTitle, setQuickTitle] = useState('燃脂有氧跑')
  const [quickMin, setQuickMin] = useState(30)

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

  const handleSaveQuickWorkout = () => {
    const kcalRate = quickKind === 'cardio' ? 8.5 : quickKind === 'strength' ? 7.2 : 5.2
    const kcal = Math.round(quickMin * kcalRate)
    const volume = quickKind === 'strength' ? quickMin * 55 : 0
    const sets = quickKind === 'strength' ? Math.max(4, Math.round(quickMin / 3.5)) : 1
    const newLog: WorkoutLog = {
      id: `wl-${Date.now()}`,
      date: activeDate,
      weekdayLabel: `周${weekMeta.w}`,
      title: quickTitle.trim() || (quickKind === 'cardio' ? '自由有氧训练' : quickKind === 'walk' ? '户外快走' : '自由力量训练'),
      kind: quickKind,
      durationMin: quickMin,
      completedSets: sets,
      totalVolumeKg: volume,
      distanceKm: quickKind === 'strength' ? undefined : Math.round(quickMin * (quickKind === 'walk' ? 0.09 : 0.16) * 10) / 10,
      kcal,
      intensity: 3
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
    showToast(`已记录「${newLog.title}」· 消耗 ${kcal} kcal`)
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
            <h1 className="page-title">运动</h1>
            <div className="top-actions">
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
        </div>

        {activeTab === 'history' ? (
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
                  style={{ cursor: log.exerciseIds?.length ? 'pointer' : 'default' }}
                  onClick={() => {
                    if (log.exerciseIds?.[0]) {
                      navigate(`/exercise?id=${log.exerciseIds[0]}`)
                    }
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
              <b style={{ fontSize: 'var(--fs-17)' }}>记录自由运动打卡</b>
              <button type="button" className="dot-btn" onClick={() => setQuickLogOpen(false)} aria-label="关闭">
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              {(
                [
                  ['cardio', '燃脂有氧', '燃脂有氧跑'],
                  ['walk', '户外步行', '室外快走'],
                  ['strength', '自由力量', '自由力量加练']
                ] as const
              ).map(([k, label, defTitle]) => (
                <button
                  key={k}
                  type="button"
                  className={quickKind === k ? 'btn btn-primary' : 'btn btn-ghost'}
                  style={{ flex: 1, height: 42, padding: 0, fontSize: 'var(--fs-13)' }}
                  onClick={() => {
                    setQuickKind(k)
                    setQuickTitle(defTitle)
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>项目名称</span>
              <input
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                style={{
                  height: 44,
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
              <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>训练时长（{quickMin} 分钟）</span>
              <div style={{ display: 'flex', gap: 8 }}>
                {[15, 30, 45, 60].map((m) => (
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
                    {m} min
                  </button>
                ))}
              </div>
            </div>

            <button type="button" className="btn btn-primary btn-block" onClick={handleSaveQuickWorkout}>
              保存运动记录
            </button>
          </section>
        </div>
      ) : null}
    </>
  )
}
