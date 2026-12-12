import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Statusbar, SectionHead } from '../components'
import { SharePosterModal } from '../components/LiquidVisuals'
import { triggerHaptic } from '../lib/native'
import {
  MEAL_TYPES,
  TODAY_DATE,
  computeTargets,
  oreaActions,
  summarizeDayMeals,
  useOreaStore,
  type MealType
} from '../lib/store'
import './meals-calendar.css'

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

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
  const store = useOreaStore()
  const initialDate = store.selectedDate || TODAY_DATE
  const [initY, initM] = initialDate.split('-').map(Number)

  const [viewYear, setViewYear] = useState(initY || 2026)
  const [viewMonth, setViewMonth] = useState(initM || 9)
  const [selectedDate, setSelectedDate] = useState(initialDate)
  const [templateSheetOpen, setTemplateSheetOpen] = useState(false)
  const [posterOpen, setPosterOpen] = useState(false)
  const [toast, setToast] = useState('')

  const targets = useMemo(() => computeTargets(store.profile), [store.profile])
  const grid = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth])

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
    oreaActions.setSelectedDate(cell.dateKey)
    if (cell.isOut) {
      setViewYear(cell.year)
      setViewMonth(cell.month)
    }
  }

  const handleApplyTemplate = (templateId: string, name: string) => {
    oreaActions.applyMealTemplate(selectedDate, templateId)
    void triggerHaptic('success')
    setTemplateSheetOpen(false)
    showToast(`已将「${name}」应用到 ${parseDateLabel(selectedDate)}`)
  }

  const handleApplyAllTemplates = () => {
    store.mealTemplates.forEach((tpl) => {
      oreaActions.applyMealTemplate(selectedDate, tpl.id)
    })
    void triggerHaptic('success')
    setTemplateSheetOpen(false)
    showToast(`已一键套用 ${store.mealTemplates.length} 个饮食模板`)
  }

  const posterArgs = useMemo(
    () => ({
      badge: 'OREA · 饮食日历月报',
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
            <span className="nav-title">饮食日历</span>
            <button
              type="button"
              className="dot-btn"
              aria-label="分享本月饮食概览"
              onClick={() => {
                void triggerHaptic('light')
                setPosterOpen(true)
              }}
            >
              <svg width="19" height="19" aria-hidden="true">
                <use href="/icons.svg#more"></use>
              </svg>
            </button>
          </div>
        </div>

        <main className="content has-footer">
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
                      font: 'inherit'
                    }}
                  >
                    <b>{cell.day}</b>
                    <span className="dots">
                      {presentMeals.map((m) => (
                        <i key={m} className={MEAL_DOT_CLASS[m]}></i>
                      ))}
                    </span>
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
                return (
                  <Link
                    key={`${selectedDate}-${group.mealType}`}
                    to={`/nutrition?date=${selectedDate}`}
                    className="mrow"
                    onClick={() => oreaActions.setSelectedDate(selectedDate)}
                  >
                    <img src={thumb} alt={dishTitle} />
                    <div className="mrow-body">
                      <b>{dishTitle}</b>
                      <span>
                        {group.mealType} · {group.time} · {group.items.length} 项
                      </span>
                    </div>
                    <span className="mrow-k num">{groupKcal}</span>
                  </Link>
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
            onClick={() => oreaActions.setSelectedDate(selectedDate)}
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

      <SharePosterModal open={posterOpen} onClose={() => setPosterOpen(false)} posterArgs={posterArgs} />
    </>
  )
}
