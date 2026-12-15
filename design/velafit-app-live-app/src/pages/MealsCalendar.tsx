import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Statusbar, SectionHead } from '../components'
import { SharePosterModal } from '../components/LiquidVisuals'
import { triggerHaptic } from '../lib/native'
import {
  MEAL_TYPES,
  TODAY_DATE,
  computeTargets,
  velafitActions,
  summarizeDayMeals,
  useVelaFitStore,
  type MealType
} from '../lib/store'
import './meals-calendar.css'

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const PLAN_WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const PLAN_HIGHLIGHT_COLORS = ['#ffe8a3', '#ffd6e0', '#c9f2e3', '#dbe7ff', '#eadcff', '#ffe0c2', '#d7f4cc']

const DEFAULT_FUTURE_PLAN: Record<string, { id: string; mealType: MealType; name: string; kcal: number }[]> = {
  周一: [
    { id: 'dp-1', mealType: '早餐', name: '全麦吐司 + 水煮蛋', kcal: 310 },
    { id: 'dp-2', mealType: '午餐', name: '香煎鸡胸肉沙拉碗', kcal: 460 }
  ],
  周二: [
    { id: 'dp-3', mealType: '早餐', name: '无糖拿铁 + 玉米', kcal: 240 },
    { id: 'dp-4', mealType: '午餐', name: '牛肉蔬菜杂粮饭', kcal: 540 }
  ],
  周三: [
    { id: 'dp-5', mealType: '午餐', name: '三文鱼牛油果波奇碗', kcal: 520 },
    { id: 'dp-6', mealType: '晚餐', name: '虾仁炒西兰花', kcal: 320 }
  ],
  周四: [
    { id: 'dp-7', mealType: '早餐', name: '燕麦酸奶莓果碗', kcal: 290 },
    { id: 'dp-8', mealType: '午餐', name: '清炖牛肉面（少油）', kcal: 510 }
  ],
  周五: [
    { id: 'dp-9', mealType: '午餐', name: '寿喜锅轻食套餐', kcal: 560 }
  ],
  周六: [
    { id: 'dp-10', mealType: '午餐', name: '周末放松 · 日式寿司拼盘', kcal: 620 }
  ],
  周日: [
    { id: 'dp-11', mealType: '晚餐', name: '番茄豆腐菌菇锅', kcal: 380 }
  ]
}

const MEAL_DOT_CLASS: Record<MealType, string> = {
  早餐: 'd1',
  午餐: 'd2',
  晚餐: 'd3',
  加餐: 'd4'
}

type CalCell = {
  dateKey: string
  year: number
  month: number
  day: number
  isOut: boolean
}

function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function buildMonthGrid(year: number, month: number): CalCell[] {
  const firstDow = (new Date(year, month - 1, 1).getDay() + 6) % 7 // Monday = 0
  const daysInMonth = new Date(year, month, 0).getDate()
  const prevYear = month === 1 ? year - 1 : year
  const prevMonth = month === 1 ? 12 : month - 1
  const daysInPrev = new Date(prevYear, prevMonth, 0).getDate()
  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1

  const cells: CalCell[] = []
  for (let i = firstDow - 1; i >= 0; i--) {
    const d = daysInPrev - i
    cells.push({ dateKey: formatDateKey(prevYear, prevMonth, d), year: prevYear, month: prevMonth, day: d, isOut: true })
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ dateKey: formatDateKey(year, month, d), year, month, day: d, isOut: false })
  }
  const trailing = (7 - (cells.length % 7)) % 7
  for (let d = 1; d <= trailing; d++) {
    cells.push({ dateKey: formatDateKey(nextYear, nextMonth, d), year: nextYear, month: nextMonth, day: d, isOut: true })
  }
  return cells
}

function parseDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const dt = new Date(y, (m || 1) - 1, d || 1)
  const w = WEEKDAY_NAMES[dt.getDay()] ?? ''
  return `${m} 月 ${d} 日 ${w}`
}

export default function MealsCalendar() {
  const store = useVelaFitStore()
  const initialDate = store.selectedDate || TODAY_DATE
  const [initY, initM] = initialDate.split('-').map(Number)

  const [viewYear, setViewYear] = useState(initY || 2026)
  const [viewMonth, setViewMonth] = useState(initM || 9)
  const [selectedDate, setSelectedDate] = useState(initialDate)
  const [calTab, setCalTab] = useState<'month' | 'week' | 'plan'>('month')
  const [templateSheetOpen, setTemplateSheetOpen] = useState(false)
  const [posterOpen, setPosterOpen] = useState(false)
  const [monthShareOpen, setMonthShareOpen] = useState(false)
  const [monthSummaryNote, setMonthSummaryNote] = useState('这个月好好吃饭，保持轻松又规律的饮食节奏 ✨')
  const [planAddOpen, setPlanAddOpen] = useState(false)
  const [planDay, setPlanDay] = useState('周一')
  const [planMealType, setPlanMealType] = useState<MealType>('午餐')
  const [planDishName, setPlanDishName] = useState('')
  const [planDishKcal, setPlanDishKcal] = useState('420')
  const [toast, setToast] = useState('')

  const targets = useMemo(() => computeTargets(store.profile), [store.profile])
  const grid = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth])
  const coverMap = store.calendarCoverByDate ?? {}
  const futurePlan = useMemo(() => {
    const userPlan = store.futureMealPlan
    if (userPlan && Object.keys(userPlan).length > 0) return userPlan
    return DEFAULT_FUTURE_PLAN
  }, [store.futureMealPlan])

  const getCoverForDate = (dateKey: string): string | null => {
    if (coverMap[dateKey]) return coverMap[dateKey]
    const groups = store.mealsByDate[dateKey] ?? []
    for (const g of groups) {
      if (g.photoUrl) return g.photoUrl
      if (g.items[0]?.img) return g.items[0].img
    }
    return null
  }

  const weekDates = useMemo(() => {
    const dt = new Date(`${selectedDate}T12:00:00`)
    const base = Number.isNaN(dt.getTime()) ? new Date(`${TODAY_DATE}T12:00:00`) : dt
    const mondayOffset = (base.getDay() + 6) % 7
    const monday = new Date(base)
    monday.setDate(base.getDate() - mondayOffset)
    return PLAN_WEEKDAYS.map((label, idx) => {
      const cur = new Date(monday)
      cur.setDate(monday.getDate() + idx)
      const dateKey = formatDateKey(cur.getFullYear(), cur.getMonth() + 1, cur.getDate())
      return { label, dayNum: cur.getDate(), monthNum: cur.getMonth() + 1, dateKey }
    })
  }, [selectedDate])

  const exportMonthCalendarCard = async () => {
    void triggerHaptic('success')
    try {
      const canvas = document.createElement('canvas')
      const W = 720
      const H = 980
      canvas.width = W
      canvas.height = H
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      const grad = ctx.createLinearGradient(0, 0, 0, H)
      grad.addColorStop(0, '#FFF5F7')
      grad.addColorStop(0.4, '#FFFFFF')
      grad.addColorStop(1, '#F5F7FC')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, W, H)

      ctx.fillStyle = '#0B1A33'
      ctx.font = '800 32px system-ui, sans-serif'
      ctx.fillText(`${store.profile.name}'s Meal`, 44, 82)
      ctx.fillStyle = '#687384'
      ctx.font = '600 22px system-ui, sans-serif'
      ctx.fillText(`${viewYear}年${viewMonth}月 · 已记录 ${monthStats.loggedDays} 天 · 日均 ${monthStats.avgKcal} kcal`, 44, 120)

      ctx.fillStyle = '#0B1A33'
      ctx.beginPath()
      ctx.arc(W - 76, 86, 32, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#FFFFFF'
      ctx.font = '800 24px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(store.profile.avatarText.slice(0, 2), W - 76, 95)
      ctx.textAlign = 'left'

      const cols = ['一', '二', '三', '四', '五', '六', '日']
      const cellW = (W - 88) / 7
      ctx.fillStyle = '#687384'
      ctx.font = '700 18px system-ui, sans-serif'
      cols.forEach((c, i) => {
        ctx.textAlign = 'center'
        ctx.fillText(c, 44 + cellW * i + cellW / 2, 174)
      })
      ctx.textAlign = 'left'

      const startY = 196
      const rowH = 96
      for (let idx = 0; idx < grid.length; idx++) {
        const cell = grid[idx]
        const col = idx % 7
        const row = Math.floor(idx / 7)
        const cx = 44 + col * cellW + cellW / 2
        const cy = startY + row * rowH + 42
        const cover = cell.isOut ? null : getCoverForDate(cell.dateKey)

        if (cover) {
          try {
            const img = new Image()
            img.crossOrigin = 'anonymous'
            await new Promise<void>((res, rej) => {
              img.onload = () => res()
              img.onerror = () => rej(new Error('img'))
              img.src = cover
            })
            ctx.fillStyle = '#FFFFFF'
            ctx.beginPath()
            ctx.arc(cx, cy, 34, 0, Math.PI * 2)
            ctx.fill()
            ctx.save()
            ctx.beginPath()
            ctx.arc(cx, cy, 30, 0, Math.PI * 2)
            ctx.clip()
            const sc = Math.max(60 / img.width, 60 / img.height)
            ctx.drawImage(img, cx - (img.width * sc) / 2, cy - (img.height * sc) / 2, img.width * sc, img.height * sc)
            ctx.restore()
          } catch {
            // fallback
          }
        } else {
          ctx.fillStyle = cell.isOut ? 'rgba(11,26,51,0.03)' : 'rgba(11,26,51,0.06)'
          ctx.beginPath()
          ctx.arc(cx, cy, 24, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = cell.isOut ? '#B4BCC8' : '#5B6577'
          ctx.font = '600 18px system-ui, sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText(String(cell.day), cx, cy + 6)
          ctx.textAlign = 'left'
        }
      }

      const noteY = 788
      ctx.fillStyle = '#FFFFFF'
      ctx.beginPath()
      ctx.roundRect(44, noteY, W - 88, 108, 20)
      ctx.fill()
      ctx.strokeStyle = 'rgba(11,26,51,0.08)'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.fillStyle = '#0B1A33'
      ctx.font = '600 22px system-ui, sans-serif'
      ctx.fillText(monthSummaryNote.slice(0, 26), 68, noteY + 48)
      if (monthSummaryNote.length > 26) {
        ctx.fillText(monthSummaryNote.slice(26, 52), 68, noteY + 82)
      }

      ctx.fillStyle = '#687384'
      ctx.font = '600 18px system-ui, sans-serif'
      ctx.fillText('From VelaFit App · Eating well, staying balanced.', 44, H - 36)

      const a = document.createElement('a')
      a.href = canvas.toDataURL('image/png')
      a.download = `velafit-month-meal-${viewYear}-${viewMonth}.png`
      a.click()
      showToast('🗓️ 月度饮食贴纸日历卡已保存！')
    } catch {
      showToast('导出失败，请重试')
    }
  }

  const dayGroups = store.mealsByDate[selectedDate] ?? []
  const daySummary = useMemo(() => summarizeDayMeals(dayGroups), [dayGroups])
  const progressPct = Math.min(100, Math.round((daySummary.kcal / Math.max(1, targets.kcalLimit)) * 100))

  const monthPrefix = `${viewYear}-${String(viewMonth).padStart(2, '0')}-`
  const monthStats = useMemo(() => {
    let loggedDays = 0
    let totalKcal = 0
    let maxKcal = 0
    Object.entries(store.mealsByDate).forEach(([key, groups]) => {
      if (!key.startsWith(monthPrefix)) return
      const s = summarizeDayMeals(groups)
      if (s.kcal > 0) {
        loggedDays += 1
        totalKcal += s.kcal
        if (s.kcal > maxKcal) maxKcal = s.kcal
      }
    })
    return {
      loggedDays,
      avgKcal: loggedDays > 0 ? Math.round(totalKcal / loggedDays) : 0,
      maxKcal
    }
  }, [store.mealsByDate, monthPrefix])

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(''), 2200)
  }

  const handleShiftMonth = (delta: number) => {
    void triggerHaptic('tick')
    let nextMonth = viewMonth + delta
    let nextYear = viewYear
    if (nextMonth < 1) {
      nextMonth = 12
      nextYear -= 1
    } else if (nextMonth > 12) {
      nextMonth = 1
      nextYear += 1
    }
    setViewYear(nextYear)
    setViewMonth(nextMonth)
  }

  const handleSelectCell = (cell: CalCell) => {
    void triggerHaptic('tick')
    setSelectedDate(cell.dateKey)
    velafitActions.setSelectedDate(cell.dateKey)
    if (cell.isOut) {
      setViewYear(cell.year)
      setViewMonth(cell.month)
    }
  }

  const handleApplyTemplate = (templateId: string, name: string) => {
    velafitActions.applyMealTemplate(selectedDate, templateId)
    void triggerHaptic('success')
    setTemplateSheetOpen(false)
    showToast(`已将「${name}」应用到 ${parseDateLabel(selectedDate)}`)
  }

  const handleApplyAllTemplates = () => {
    store.mealTemplates.forEach((tpl) => {
      velafitActions.applyMealTemplate(selectedDate, tpl.id)
    })
    void triggerHaptic('success')
    setTemplateSheetOpen(false)
    showToast(`已一键套用 ${store.mealTemplates.length} 个饮食模板`)
  }

  const posterArgs = useMemo(
    () => ({
      badge: 'VelaFit · 饮食日历月报',
      title: `${viewYear} 年 ${viewMonth} 月饮食概览`,
      subtitle: `${store.profile.name} · 每日上限 ${targets.kcalLimit.toLocaleString()} kcal`,
      primaryStat: `${monthStats.avgKcal.toLocaleString()}`,
      primaryUnit: 'kcal · 本月日均摄入',
      stats: [
        { label: '已记录天数', value: `${monthStats.loggedDays} 天` },
        { label: '最高单日摄入', value: `${monthStats.maxKcal.toLocaleString()} kcal` },
        { label: '选中日摄入', value: `${daySummary.kcal.toLocaleString()} kcal` },
        { label: '目标体重', value: `${store.profile.goalWeightKg.toFixed(1)} kg` }
      ],
      accent: '#14b8a6'
    }),
    [viewYear, viewMonth, store.profile.name, store.profile.goalWeightKg, targets.kcalLimit, monthStats, daySummary.kcal]
  )

  return (
    <>
      <div className="screen p-meals-calendar">
        <Statusbar />

        <div className="topbar">
          <div className="nav">
            <Link to="/nutrition" className="dot-btn" aria-label="返回" data-back="">
              <svg width="19" height="19" aria-hidden="true">
                <use href="/icons.svg#back"></use>
              </svg>
            </Link>
            <span className="nav-title">
              {calTab === 'plan' ? '饮食计划' : '饮食日历'}
            </span>
            <button
              type="button"
              className="dot-btn"
              aria-label={calTab === 'plan' ? '添加计划食谱' : '分享月度贴纸日历'}
              onClick={() => {
                void triggerHaptic('light')
                if (calTab === 'plan') {
                  setPlanAddOpen(true)
                } else {
                  setMonthShareOpen(true)
                }
              }}
              style={{ width: 'auto', padding: '0 11px', fontSize: '12px', fontWeight: 700 }}
            >
              {calTab === 'plan' ? '＋ 添加' : '分享月历'}
            </button>
          </div>
        </div>

        <main className="content has-footer">
          <div className="segmented" role="tablist" aria-label="日历与计划视图">
            {(
              [
                { id: 'month', label: '按月照片墙' },
                { id: 'week', label: '按周照片墙' },
                { id: 'plan', label: '饮食计划' }
              ] as const
            ).map((t) => (
              <a
                key={t.id}
                href="#"
                aria-current={calTab === t.id ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  void triggerHaptic('tick')
                  setCalTab(t.id)
                }}
              >
                {t.label}
              </a>
            ))}
          </div>

          {calTab === 'plan' ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', alignItems: 'start' }}>
              {PLAN_WEEKDAYS.map((wd, idx) => {
                const list = futurePlan[wd] ?? []
                const dayKcal = list.reduce((s, d) => s + d.kcal, 0)
                return (
                  <section
                    key={wd}
                    className="card"
                    style={{
                      padding: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span
                        style={{
                          padding: '2px 9px',
                          borderRadius: '8px',
                          background: PLAN_HIGHLIGHT_COLORS[idx % PLAN_HIGHLIGHT_COLORS.length],
                          color: '#1b2130',
                          fontSize: '13px',
                          fontWeight: 800
                        }}
                      >
                        {wd}
                      </span>
                      <span className="num" style={{ fontSize: '11px', color: 'var(--muted)', fontWeight: 600 }}>
                        {dayKcal} kcal
                      </span>
                    </div>
                    {list.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {list.map((dish) => (
                          <div
                            key={dish.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '6px',
                              padding: '6px 8px',
                              borderRadius: '10px',
                              background: 'var(--surface-2)',
                              fontSize: '12px'
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <b style={{ display: 'block', color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {dish.name}
                              </b>
                              <small style={{ color: 'var(--muted)', fontSize: '10px' }}>
                                {dish.mealType} · {dish.kcal} kcal
                              </small>
                            </div>
                            <button
                              type="button"
                              aria-label="删除计划菜品"
                              onClick={() => {
                                void triggerHaptic('light')
                                velafitActions.removeFuturePlanDish(wd, dish.id)
                              }}
                              style={{ color: 'var(--muted)', fontSize: '11px', padding: '2px' }}
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span style={{ fontSize: '11px', color: 'var(--muted-2)' }}>暂未安排食谱</span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        void triggerHaptic('tick')
                        setPlanDay(wd)
                        setPlanAddOpen(true)
                      }}
                      style={{
                        height: '28px',
                        borderRadius: '9px',
                        background: 'var(--primary-soft)',
                        color: 'var(--primary-deep)',
                        fontSize: '11px',
                        fontWeight: 700
                      }}
                    >
                      ＋ 安排一餐
                    </button>
                  </section>
                )
              })}
            </div>
          ) : calTab === 'week' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {weekDates.map((wd) => {
                const groups = store.mealsByDate[wd.dateKey] ?? []
                const sum = summarizeDayMeals(groups)
                const photos = groups.flatMap((g) =>
                  g.items.map((it) => ({
                    id: it.id,
                    name: it.name,
                    img: it.img || g.photoUrl || '/assets/food-hero.png',
                    kcal: it.kcal
                  }))
                )
                return (
                  <section
                    key={wd.dateKey}
                    className="card"
                    style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '9px', cursor: 'pointer' }}
                    onClick={() => {
                      void triggerHaptic('tick')
                      setSelectedDate(wd.dateKey)
                      velafitActions.setSelectedDate(wd.dateKey)
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <b style={{ fontSize: '14px' }}>
                        {wd.label} · {wd.monthNum}月{wd.dayNum}日
                        {wd.dateKey === TODAY_DATE ? '（今天）' : ''}
                      </b>
                      <span className="num" style={{ fontSize: '13px', fontWeight: 700, color: sum.kcal > 0 ? 'var(--ink)' : 'var(--muted)' }}>
                        {sum.kcal} kcal
                      </span>
                    </div>
                    {photos.length > 0 ? (
                      <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '2px' }}>
                        {photos.slice(0, 6).map((p) => (
                          <div key={p.id} style={{ flex: '0 0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', width: '64px' }}>
                            <img
                              src={p.img}
                              alt={p.name}
                              style={{
                                width: '58px',
                                height: '58px',
                                borderRadius: '50%',
                                objectFit: 'cover',
                                border: '3px solid #ffffff',
                                boxShadow: '0 5px 12px rgba(11,26,51,0.14)'
                              }}
                            />
                            <span style={{ fontSize: '10px', color: 'var(--muted)', maxWidth: '62px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {p.name}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span style={{ fontSize: '12px', color: 'var(--muted-2)' }}>这一天还没有食物照片</span>
                    )}
                  </section>
                )
              })}
            </div>
          ) : (
            <>
              <div className="month">
                <b>
                  {viewYear} 年 {viewMonth} 月
                </b>
                <div className="month-nav">
                  <button type="button" className="dot-btn" aria-label="上个月" onClick={() => handleShiftMonth(-1)}>
                    <svg width="18" height="18" aria-hidden="true">
                      <use href="/icons.svg#back"></use>
                    </svg>
                  </button>
                  <button type="button" className="dot-btn" aria-label="下个月" onClick={() => handleShiftMonth(1)}>
                    <svg width="18" height="18" aria-hidden="true">
                      <use href="/icons.svg#chev"></use>
                    </svg>
                  </button>
                </div>
              </div>

              <section className="card" style={{ padding: 'var(--s3) var(--s2) var(--s4)' }}>
                <div className="wday" aria-hidden="true">
                  <span>一</span>
                  <span>二</span>
                  <span>三</span>
                  <span>四</span>
                  <span>五</span>
                  <span>六</span>
                  <span>日</span>
                </div>
                <div className="cal">
                  {grid.map((cell) => {
                    const groups = store.mealsByDate[cell.dateKey] ?? []
                    const presentMeals = MEAL_TYPES.filter((m) =>
                      groups.some((g) => g.mealType === m && g.items.length > 0)
                    )
                    const coverImg = cell.isOut ? null : getCoverForDate(cell.dateKey)
                    const isToday = cell.dateKey === TODAY_DATE
                    const isSel = cell.dateKey === selectedDate
                    const cls = ['day', cell.isOut ? 'out' : '', isToday ? 'today' : '', isSel ? 'sel' : '']
                      .filter(Boolean)
                      .join(' ')
                    return (
                      <button
                        key={cell.dateKey}
                        type="button"
                        className={cls}
                        aria-current={isSel ? 'date' : undefined}
                        onClick={() => handleSelectCell(cell)}
                        style={{
                          border: 'none',
                          background: isToday ? undefined : 'transparent',
                          cursor: 'pointer',
                          font: 'inherit',
                          position: 'relative',
                          minHeight: '54px'
                        }}
                      >
                        {coverImg ? (
                          <div style={{ position: 'relative', width: '38px', height: '38px', display: 'grid', placeItems: 'center' }}>
                            <img
                              src={coverImg}
                              alt={`${cell.day}日饮食封面`}
                              style={{
                                width: '36px',
                                height: '36px',
                                borderRadius: '50%',
                                objectFit: 'cover',
                                border: isSel ? '2.5px solid var(--primary)' : '2px solid #ffffff',
                                boxShadow: '0 4px 10px rgba(11, 26, 51, 0.16)'
                              }}
                            />
                            <span
                              className="num"
                              style={{
                                position: 'absolute',
                                right: '-3px',
                                bottom: '-2px',
                                minWidth: '16px',
                                height: '16px',
                                padding: '0 3px',
                                borderRadius: '999px',
                                background: isSel ? 'var(--primary)' : 'rgba(11,26,51,0.78)',
                                color: '#fff',
                                fontSize: '9px',
                                fontWeight: 700,
                                display: 'grid',
                                placeItems: 'center'
                              }}
                            >
                              {cell.day}
                            </span>
                          </div>
                        ) : (
                          <>
                            <b>{cell.day}</b>
                            <span className="dots">
                              {presentMeals.map((m) => (
                                <i key={m} className={MEAL_DOT_CLASS[m]}></i>
                              ))}
                            </span>
                          </>
                        )}
                      </button>
                    )
                  })}
                </div>
                <div className="legend">
                  <span>
                    <em style={{ background: 'var(--c-meal)' }}></em>早餐
                  </span>
                  <span>
                    <em style={{ background: 'var(--c-food)' }}></em>午餐
                  </span>
                  <span>
                    <em style={{ background: 'var(--c-water)' }}></em>晚餐
                  </span>
                  <span>
                    <em style={{ background: 'var(--c-sleep)' }}></em>加餐
                  </span>
                </div>
              </section>

              <section className="card sum">
                <div className="sum-top">
                  <div className="sum-day">
                    <b>{parseDateLabel(selectedDate)}</b>
                    <span>
                      {selectedDate === TODAY_DATE ? '今天 · ' : ''}
                      {dayGroups.length > 0 ? `已记录 ${dayGroups.length} 餐` : '暂无饮食记录'}
                    </span>
                  </div>
                  <div className="sum-kcal">
                    <b>{daySummary.kcal.toLocaleString()}</b>
                    <span>上限 {targets.kcalLimit.toLocaleString()} kcal</span>
                  </div>
                </div>
                <div className="bar">
                  <i style={{ width: `${progressPct}%` }}></i>
                </div>

                {dayGroups.length > 0 ? (
                  dayGroups.map((group) => {
                    const groupKcal = Math.round(group.items.reduce((acc, it) => acc + it.kcal, 0))
                    const thumb = group.photoUrl || group.items[0]?.img || '/assets/food-hero.png'
                    const dishTitle = group.items.map((it) => it.name).join('、')
                    const isCover = getCoverForDate(selectedDate) === thumb
                    return (
                      <div key={`${selectedDate}-${group.mealType}`} className="mrow" style={{ alignItems: 'center' }}>
                        <Link
                          to={`/nutrition?date=${selectedDate}`}
                          onClick={() => velafitActions.setSelectedDate(selectedDate)}
                          style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0, color: 'inherit', textDecoration: 'none' }}
                        >
                          <img
                            src={thumb}
                            alt={dishTitle}
                            style={{ borderRadius: '50%', border: '2.5px solid #fff', boxShadow: '0 3px 8px rgba(11,26,51,0.14)' }}
                          />
                          <div className="mrow-body">
                            <b>{dishTitle}</b>
                            <span>
                              {group.mealType} · {group.time} · {group.items.length} 项
                            </span>
                          </div>
                        </Link>
                        <button
                          type="button"
                          title="设为当日月历封面"
                          onClick={() => {
                            void triggerHaptic('success')
                            velafitActions.setCalendarCover(selectedDate, thumb)
                            showToast(`★ 已将「${group.mealType}」设为当日月历封面`)
                          }}
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '50%',
                            background: isCover ? 'rgba(139, 92, 246, 0.16)' : 'var(--surface-2)',
                            color: isCover ? '#7c3aed' : 'var(--muted-2)',
                            fontSize: '14px',
                            display: 'grid',
                            placeItems: 'center',
                            flexShrink: 0
                          }}
                        >
                          ★
                        </button>
                        <span className="mrow-k num">{groupKcal}</span>
                      </div>
                    )
                  })
                ) : (
                  <div
                    style={{
                      padding: '14px 4px 4px',
                      borderTop: '1px solid var(--line)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      fontSize: 'var(--fs-12)',
                      color: 'var(--muted)'
                    }}
                  >
                    <span>这一天还没有饮食记录，可一键套用模板或去记录。</span>
                    <button
                      type="button"
                      className="chip"
                      onClick={() => setTemplateSheetOpen(true)}
                      style={{ flexShrink: 0 }}
                    >
                      套用模板
                    </button>
                  </div>
                )}
              </section>
            </>
          )}

          <SectionHead title="本月概览" href="/insights" more="趋势" />
          <section className="card stats">
            <div className="stat">
              <b>
                {monthStats.loggedDays}
                <span style={{ fontSize: 'var(--fs-12)' }}> 天</span>
              </b>
              <span>已记录</span>
            </div>
            <div className="stat">
              <b>{monthStats.avgKcal.toLocaleString()}</b>
              <span>日均摄入</span>
            </div>
            <div className="stat">
              <b>{monthStats.maxKcal.toLocaleString()}</b>
              <span>最高一天</span>
            </div>
          </section>

          {toast ? (
            <div
              role="status"
              style={{
                padding: '10px 14px',
                borderRadius: 'var(--r-md)',
                background: 'var(--ink)',
                color: '#fff',
                fontSize: 'var(--fs-12)',
                textAlign: 'center'
              }}
            >
              {toast}
            </div>
          ) : null}

          <p className="ob-note">
            <svg aria-hidden="true">
              <use href="/icons.svg#info"></use>
            </svg>
            以日历形式回顾自己的历史饮食，支持一键套用饮食模板，合理规划体重控制期的饮食安排。
          </p>
        </main>

        <div className="screen-footer">
          <Link
            to={`/nutrition?date=${selectedDate}`}
            className="btn btn-ghost"
            onClick={() => velafitActions.setSelectedDate(selectedDate)}
          >
            去记录
          </Link>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              void triggerHaptic('light')
              setTemplateSheetOpen(true)
            }}
          >
            应用饮食模板
          </button>
        </div>
      </div>

      {templateSheetOpen ? (
        <div
          className="lg-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="应用饮食模板"
          onClick={() => setTemplateSheetOpen(false)}
        >
          <section className="lg-coach-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grip" aria-hidden="true" />
            <div className="lg-modal-head">
              <b>套用饮食模板 · {parseDateLabel(selectedDate)}</b>
              <button
                type="button"
                className="dot-btn"
                onClick={() => setTemplateSheetOpen(false)}
                aria-label="关闭"
              >
                ✕
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '320px', overflowY: 'auto' }}>
              {store.mealTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '10px 12px',
                    borderRadius: 'var(--r-md)',
                    background: 'var(--surface-2)'
                  }}
                >
                  <img
                    src={tpl.img}
                    alt={tpl.name}
                    style={{ width: 42, height: 42, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                  />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <b style={{ fontSize: 'var(--fs-14)' }}>{tpl.name}</b>
                    <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                      {tpl.mealType} · {tpl.kcal} kcal · {tpl.items.length} 项
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-soft"
                    style={{ height: 34, padding: '0 12px', fontSize: 'var(--fs-12)' }}
                    onClick={() => handleApplyTemplate(tpl.id, tpl.name)}
                  >
                    套用
                  </button>
                </div>
              ))}
            </div>
            <div className="lg-modal-foot">
              <button type="button" className="btn btn-ghost" onClick={() => setTemplateSheetOpen(false)}>
                取消
              </button>
              <button type="button" className="btn btn-primary" onClick={handleApplyAllTemplates}>
                一键套用全部模板
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {monthShareOpen ? (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 82,
            background: 'rgba(11, 26, 51, 0.45)',
            backdropFilter: 'blur(10px)',
            display: 'grid',
            placeItems: 'center',
            padding: '18px'
          }}
          onClick={() => setMonthShareOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '372px',
              maxHeight: '86dvh',
              overflowY: 'auto',
              borderRadius: '26px',
              background: 'linear-gradient(180deg, #fff5f8 0%, #ffffff 42%, #f6f8fd 100%)',
              color: '#0b1a33',
              padding: '18px 16px',
              boxShadow: '0 22px 48px rgba(11, 26, 51, 0.28)',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <b style={{ fontSize: '18px', display: 'block' }}>{store.profile.name}&apos;s Meal</b>
                <span style={{ fontSize: '12px', color: '#687384' }}>
                  {viewYear}年{viewMonth}月 · 已记录 {monthStats.loggedDays} 天 · 日均 {monthStats.avgKcal} kcal
                </span>
              </div>
              <span style={{ width: '38px', height: '38px', borderRadius: '50%', background: '#16181d', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: '14px' }}>
                {store.profile.avatarText}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px', textAlign: 'center' }}>
              {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
                <span key={w} style={{ fontSize: '10px', fontWeight: 700, color: '#8a94a6' }}>{w}</span>
              ))}
              {grid.map((cell) => {
                const cover = cell.isOut ? null : getCoverForDate(cell.dateKey)
                return (
                  <div key={cell.dateKey} style={{ display: 'grid', placeItems: 'center', height: '38px' }}>
                    {cover ? (
                      <img
                        src={cover}
                        alt=""
                        style={{
                          width: '34px',
                          height: '34px',
                          borderRadius: '50%',
                          objectFit: 'cover',
                          border: '2px solid #fff',
                          boxShadow: '0 3px 8px rgba(11,26,51,0.16)'
                        }}
                      />
                    ) : (
                      <span className="num" style={{ fontSize: '11px', color: cell.isOut ? '#cfd5e0' : '#7b8597' }}>
                        {cell.day}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>

            <textarea
              value={monthSummaryNote}
              onChange={(e) => setMonthSummaryNote(e.target.value)}
              rows={2}
              placeholder="✎ 总结一下这个月的饮食表现吧…"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '14px',
                border: '1px solid rgba(11,26,51,0.08)',
                background: '#ffffff',
                color: '#0b1a33',
                fontSize: '13px',
                fontFamily: 'inherit',
                resize: 'none'
              }}
            />

            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setMonthShareOpen(false)}>
                关闭
              </button>
              <button type="button" className="btn btn-primary" style={{ flex: 1.4 }} onClick={() => void exportMonthCalendarCard()}>
                📥 保存月历卡片
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {planAddOpen ? (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 82,
            background: 'rgba(11, 26, 51, 0.36)',
            backdropFilter: 'blur(8px)',
            display: 'grid',
            placeItems: 'center',
            padding: '20px'
          }}
          onClick={() => setPlanAddOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '340px',
              borderRadius: '22px',
              background: 'var(--surface)',
              padding: '16px',
              boxShadow: 'var(--shadow-lg)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}
          >
            <b style={{ fontSize: '16px' }}>添加未来饮食计划</b>
            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
              {PLAN_WEEKDAYS.map((wd) => (
                <button
                  key={wd}
                  type="button"
                  className="chip"
                  onClick={() => setPlanDay(wd)}
                  style={planDay === wd ? { background: 'var(--ink)', color: 'var(--surface)', height: '28px', fontSize: '12px' } : { height: '28px', fontSize: '12px' }}
                >
                  {wd}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              {MEAL_TYPES.map((m) => (
                <button
                  key={m}
                  type="button"
                  className="chip"
                  onClick={() => setPlanMealType(m)}
                  style={planMealType === m ? { flex: 1, justifyContent: 'center', background: 'var(--primary-soft)', color: 'var(--primary-deep)', height: '28px', fontSize: '12px' } : { flex: 1, justifyContent: 'center', height: '28px', fontSize: '12px' }}
                >
                  {m}
                </button>
              ))}
            </div>
            <input
              value={planDishName}
              onChange={(e) => setPlanDishName(e.target.value)}
              placeholder="输入计划菜名，如 三文鱼波奇碗"
              style={{ height: '40px', padding: '0 12px', borderRadius: '12px', border: '1px solid var(--line-strong)', background: 'var(--surface-2)', color: 'var(--ink)' }}
            />
            <input
              type="number"
              value={planDishKcal}
              onChange={(e) => setPlanDishKcal(e.target.value)}
              placeholder="预估热量 (kcal)"
              style={{ height: '40px', padding: '0 12px', borderRadius: '12px', border: '1px solid var(--line-strong)', background: 'var(--surface-2)', color: 'var(--ink)' }}
            />
            <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
              <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => setPlanAddOpen(false)}>取消</button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => {
                  if (!planDishName.trim()) return
                  velafitActions.addFuturePlanDish(planDay, {
                    mealType: planMealType,
                    name: planDishName.trim(),
                    kcal: Math.max(20, Math.round(Number(planDishKcal) || 350))
                  })
                  void triggerHaptic('success')
                  setPlanDishName('')
                  setPlanAddOpen(false)
                  showToast(`已添加到${planDay}饮食计划`)
                }}
              >
                保存计划
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <SharePosterModal open={posterOpen} onClose={() => setPosterOpen(false)} posterArgs={posterArgs} />
    </>
  )
}
