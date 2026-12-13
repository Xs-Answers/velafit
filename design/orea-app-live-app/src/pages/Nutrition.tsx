import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Bookmark, Calendar, Camera, ChevronDown, PenLine, Plus, Sparkles } from 'lucide-react'
import { Statusbar, Tabbar } from '../components'
import { DailyPlogStudio } from '../components/DailyPlogStudio'
import { OREA_SPRING, SegmentedControl } from '../components/MotionUI'
import { resolveIllustratedFoodIcon } from '../lib/foodIcons'
import {
  AiCoachSheet,
  AmbientBackdrop,
  FoodStickerLightbox,
  SharePosterModal
} from '../components/LiquidVisuals'
import { compressImageFile, recognizeMealInput, searchFoods, type RecognizeApiResponse } from '../lib/api'
import { triggerHaptic } from '../lib/native'
import {
  BASE_WEEK_DATES,
  MEAL_TYPES,
  TODAY_DATE,
  computeTargets,
  oreaActions,
  recalcItemForGrams,
  summarizeDayMeals,
  summarizeMealItems,
  useOreaStore,
  type FoodNutrient,
  type MealGroup,
  type MealItem,
  type MealType
} from '../lib/store'
import { extractImagePalette } from '../lib/visual'
import './nutrition.css'

const COLORS = ['--c-meal', '--c-food', '--c-water', '--c-sleep']

function buildWeekForDate(dateStr: string): { date: string; d: string; w: string }[] {
  if (BASE_WEEK_DATES.some((x) => x.date === dateStr)) {
    return BASE_WEEK_DATES.map((x) => ({ date: x.date, d: x.d, w: x.w }))
  }
  const dt = new Date(`${dateStr}T12:00:00`)
  if (Number.isNaN(dt.getTime())) {
    return BASE_WEEK_DATES.map((x) => ({ date: x.date, d: x.d, w: x.w }))
  }
  const mondayOffset = (dt.getDay() + 6) % 7
  const monday = new Date(dt)
  monday.setDate(dt.getDate() - mondayOffset)
  const wNames = ['一', '二', '三', '四', '五', '六', '日']
  return wNames.map((w, i) => {
    const cur = new Date(monday)
    cur.setDate(monday.getDate() + i)
    const yyyy = cur.getFullYear()
    const mm = String(cur.getMonth() + 1).padStart(2, '0')
    const dd = String(cur.getDate()).padStart(2, '0')
    return { date: `${yyyy}-${mm}-${dd}`, d: String(cur.getDate()), w }
  })
}

function suggestNextMeal(groups: MealGroup[]): MealType {
  const existing = new Set(groups.map((g) => g.mealType))
  for (const m of MEAL_TYPES) {
    if (!existing.has(m)) return m
  }
  return '加餐'
}

export default function Nutrition() {
  const [params, setParams] = useSearchParams()
  const store = useOreaStore()
  const { profile, mealsByDate, mealTemplates, selectedDate } = store

  const qDate = params.get('date')
  const qDay = params.get('day')
  const qQuick = params.get('quick')

  const activeDate = selectedDate || TODAY_DATE
  const dayGroups = mealsByDate[activeDate] ?? []
  const targets = computeTargets(profile)
  const daySummary = summarizeDayMeals(dayGroups)
  const left = Math.max(0, targets.kcalLimit - daySummary.kcal)

  // Sheet state for adding meals
  const [sheet, setSheet] = useState<null | { mode: 'text' | 'photo' | 'done'; meal: MealType }>(null)
  const [draft, setDraft] = useState('红烧牛肉面一碗，加了一个卤蛋')
  const [photo, setPhoto] = useState<string | null>(null)
  const [photoBlob, setPhotoBlob] = useState<Blob | undefined>(undefined)
  const [photoTint, setPhotoTint] = useState<string | undefined>(undefined)
  const [resultMeta, setResultMeta] = useState<Omit<RecognizeApiResponse, 'items' | 'totals'> | null>(null)
  const [resultItems, setResultItems] = useState<MealItem[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showPortionSliders, setShowPortionSliders] = useState(false)
  const [replacingIdx, setReplacingIdx] = useState<number | null>(null)

  // Hidden file inputs for photo sheet ("相册里选" & "再拍一张")
  const albumInputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)

  // Food search state (shared by sheet replacement & recorded item editor)
  const [foodQuery, setFoodQuery] = useState('')
  const [foodHits, setFoodHits] = useState<FoodNutrient[]>([])

  // Modals: Poster, Plog Studio, Sticker Menu, Sticker Lightbox, Template Drawer, Recorded Food Editor, AI Coach
  const [posterOpen, setPosterOpen] = useState(false)
  const [plogStudioOpen, setPlogStudioOpen] = useState(false)
  const [stickerMenu, setStickerMenu] = useState<null | { mealType: MealType; item: MealItem }>(null)
  const [lightboxGroup, setLightboxGroup] = useState<MealGroup | null>(null)
  const [tplDrawerOpen, setTplDrawerOpen] = useState(false)
  const [newTplMeal, setNewTplMeal] = useState<MealType>('早餐')
  const [newTplName, setNewTplName] = useState('')
  const [coachOpen, setCoachOpen] = useState(false)
  const [editingRecorded, setEditingRecorded] = useState<null | {
    mealType: MealType
    time: string
    note?: string
    item: MealItem
    grams: number
    showReplace: boolean
  }>(null)
  const [quickToast, setQuickToast] = useState('')
  const [dietView, setDietView] = useState<'list' | 'nosh'>('list')
  const [expandedMeals, setExpandedMeals] = useState<Record<string, boolean>>({})
  const [showWeekStrip, setShowWeekStrip] = useState(false)
  const [hideKcalNosh, setHideKcalNosh] = useState(false)
  const longPressTimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (!quickToast) return
    const t = window.setTimeout(() => setQuickToast(''), 2000)
    return () => window.clearTimeout(t)
  }, [quickToast])

  useEffect(() => {
    if (qDate && /^\d{4}-\d{2}-\d{2}$/.test(qDate) && qDate !== selectedDate) {
      oreaActions.setSelectedDate(qDate)
    } else if (qDay) {
      const hit = BASE_WEEK_DATES.find((d) => d.d === qDay)
      if (hit && hit.date !== selectedDate) {
        oreaActions.setSelectedDate(hit.date)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qDate, qDay])

  useEffect(() => {
    if (params.get('plog') === '1') {
      setPlogStudioOpen(true)
    }
    if (params.get('sheet') === 'templates') {
      setTplDrawerOpen(true)
    }
  }, [params])

  const downloadItemSticker = async (item: MealItem) => {
    void triggerHaptic('success')
    try {
      const canvas = document.createElement('canvas')
      const S = 512
      canvas.width = S
      canvas.height = S
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const img = new Image()
      img.crossOrigin = 'anonymous'
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject(new Error('load'))
        img.src = item.img || '/assets/food-hero.png'
      })
      ctx.save()
      ctx.shadowColor = 'rgba(11, 26, 51, 0.22)'
      ctx.shadowBlur = 22
      ctx.shadowOffsetY = 8
      ctx.fillStyle = '#FFFFFF'
      ctx.beginPath()
      ctx.arc(S / 2, S / 2, 224, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      ctx.save()
      ctx.beginPath()
      ctx.arc(S / 2, S / 2, 204, 0, Math.PI * 2)
      ctx.clip()
      const sc = Math.max(408 / img.width, 408 / img.height)
      ctx.drawImage(img, S / 2 - (img.width * sc) / 2, S / 2 - (img.height * sc) / 2, img.width * sc, img.height * sc)
      ctx.restore()
      const a = document.createElement('a')
      a.href = canvas.toDataURL('image/png')
      a.download = `orea-sticker-${item.name}-${Date.now()}.png`
      a.click()
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (qQuick === 'text') {
      setSheet({ mode: 'text', meal: suggestNextMeal(mealsByDate[selectedDate] ?? []) })
      const next = new URLSearchParams(params)
      next.delete('quick')
      setParams(next, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qQuick])

  useEffect(() => {
    const activeSearch = replacingIdx !== null || Boolean(editingRecorded?.showReplace)
    if (!activeSearch) return
    let cancelled = false
    searchFoods(foodQuery, 16)
      .then((list) => {
        if (!cancelled) setFoodHits(list)
      })
      .catch(() => {
        if (!cancelled) setFoodHits([])
      })
    return () => {
      cancelled = true
    }
  }, [foodQuery, replacingIdx, editingRecorded?.showReplace])

  const weekDays = useMemo(() => buildWeekForDate(activeDate), [activeDate])
  const activeWeekIdx = weekDays.findIndex((d) => d.date === activeDate)
  const activeDayMeta = weekDays[activeWeekIdx]
  const activeDateLabel = (() => {
    const parts = activeDate.split('-')
    const mdStr = parts.length === 3 ? `${Number(parts[1])}月${Number(parts[2])}日` : activeDate
    if (activeDate === TODAY_DATE) return `今天，${mdStr}`
    return activeDayMeta ? `周${activeDayMeta.w}，${mdStr}` : mdStr
  })()

  const stepActiveDate = (delta: number) => {
    void triggerHaptic('tick')
    const curIdx = activeWeekIdx >= 0 ? activeWeekIdx : 4
    const nextIdx = Math.max(0, Math.min(weekDays.length - 1, curIdx + delta))
    if (weekDays[nextIdx]) {
      oreaActions.setSelectedDate(weekDays[nextIdx].date)
    }
  }

  const macroRingPct = useMemo(() => {
    const c = daySummary.carb * 4
    const f = daySummary.fat * 9
    const p = daySummary.protein * 4
    const sum = Math.max(1, c + f + p)
    const carbP = Math.round((c / sum) * 100)
    const fatP = Math.round((f / sum) * 100)
    return { carb: carbP, fat: fatP, protein: Math.max(0, 100 - carbP - fatP) }
  }, [daySummary])

  const openAddSheet = (mode: 'text' | 'photo', meal?: MealType) => {
    void triggerHaptic('light')
    setError('')
    setShowPortionSliders(false)
    setReplacingIdx(null)
    setSheet({ mode, meal: meal ?? suggestNextMeal(dayGroups) })
  }

  const closeSheet = () => {
    setSheet(null)
    setPhoto(null)
    setPhotoBlob(undefined)
    setPhotoTint(undefined)
    setResultMeta(null)
    setResultItems([])
    setShowPortionSliders(false)
    setReplacingIdx(null)
    setError('')
  }

  const runRecognize = async (imgDataUrl: string | null, blob?: Blob) => {
    if (!sheet) return
    setBusy(true)
    setError('')
    try {
      const res = await recognizeMealInput({
        blob,
        imageDataUrl: imgDataUrl,
        note: imgDataUrl ? '' : draft,
        meal: sheet.meal
      })
      setResultItems(res.items)
      setResultMeta({
        ok: res.ok,
        dish: res.dish,
        unmatched: res.unmatched,
        provider: res.provider,
        model: res.model,
        escalated: res.escalated,
        gcsUri: res.gcsUri,
        cost: res.cost,
        elapsedMs: res.elapsedMs
      })
      setShowPortionSliders(false)
      setReplacingIdx(null)
      setSheet((prev) => (prev ? { ...prev, mode: 'done' } : null))
    } catch (e) {
      setError((e as Error).message || '识别失败，请重试')
    } finally {
      setBusy(false)
    }
  }

  const pickPhoto = async (file: File) => {
    setBusy(true)
    setError('')
    try {
      const compressed = await compressImageFile(file, 1024, 0.82)
      setPhoto(compressed.dataUrl)
      setPhotoBlob(compressed.blob)
      const palette = await extractImagePalette(compressed.dataUrl)
      setPhotoTint(palette.glowRgba)
      await runRecognize(compressed.dataUrl, compressed.blob)
    } catch (e) {
      setBusy(false)
      setError((e as Error).message || '读取照片失败')
    }
  }

  const resultTotals = useMemo(() => summarizeMealItems(resultItems), [resultItems])

  const saveSheetResult = () => {
    if (!sheet || resultItems.length === 0) return
    oreaActions.addMealRecord({
      date: activeDate,
      mealType: sheet.meal,
      items: resultItems,
      photoUrl: photo ?? resultItems[0]?.img ?? '/assets/food-hero.png',
      gcsUri: resultMeta?.gcsUri,
      tintColor: photoTint,
      note: photo ? resultMeta?.dish : draft
    })
    void triggerHaptic('success')
    closeSheet()
  }

  const replaceSheetItemWithFood = (idx: number, food: FoodNutrient) => {
    setResultItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it
        const k = it.portion_g / 100
        return {
          ...it,
          foodId: food.id,
          name: food.name,
          matched: true,
          per100: { kcal: food.kcal, carb: food.carb, protein: food.protein, fat: food.fat },
          kcal: Math.round(food.kcal * k),
          carb: Math.round(food.carb * k * 10) / 10,
          protein: Math.round(food.protein * k * 10) / 10,
          fat: Math.round(food.fat * k * 10) / 10
        }
      })
    )
    void triggerHaptic('tick')
    setReplacingIdx(null)
    setFoodQuery('')
  }

  const parts = MEAL_TYPES.map((m, idx) => {
    const g = dayGroups.find((x) => x.mealType === m)
    const sum = g ? g.items.reduce((s, i) => s + i.kcal, 0) : 0
    return { name: m, sum, colorIdx: idx }
  }).filter((p) => p.sum > 0)

  // Dynamic AI diet insight text
  const aiInsightText = useMemo(() => {
    if (daySummary.kcal === 0) {
      return `今日热量预算 ${targets.kcalLimit} kcal（蛋白质目标 ${targets.proteinMax} g）。拍张早餐或写一句话开始记录，AI 会实时帮你规划三餐宏量配比。`
    }
    const proPct = Math.round((daySummary.protein / Math.max(1, targets.proteinMax)) * 100)
    const proGap = Math.max(0, Math.round(targets.proteinMax - daySummary.protein))
    const fatPct = Math.round((daySummary.fat / Math.max(1, targets.fatMax)) * 100)
    if (left === 0) {
      return `今天已摄入 ${daySummary.kcal} kcal（达到上限），蛋白质完成 ${proPct}%。建议晚间多喝温水并安排 20 分钟轻松散步帮助代谢。`
    }
    if (fatPct >= 85) {
      return `今天蛋白质已达成 ${proPct}%、脂肪已用 ${fatPct}% 接近上限。下一餐建议以清蒸鱼虾或去皮鸡胸 + 深色绿叶菜为主，还能留出 ${left} kcal 空间。`
    }
    return `目前已摄入 ${daySummary.kcal} kcal，还剩 ${left} kcal 预算；蛋白质完成 ${proPct}%（还差 ${proGap} g）。下一餐优先补充优质蛋白与复合碳水表现更佳。`
  }, [daySummary, targets, left])

  const posterArgs = useMemo(
    () => ({
      badge: `OREA · ${activeDate} 饮食打卡`,
      title: daySummary.kcal > 0 ? '今日干净饮食达成' : '开启今日饮食计划',
      subtitle: `已记录 ${dayGroups.length} 餐 · 预算上限 ${targets.kcalLimit} kcal`,
      primaryStat: daySummary.kcal.toLocaleString('en-US'),
      primaryUnit: `kcal 摄入（还剩 ${left} kcal）`,
      stats: [
        { label: '蛋白质', value: `${daySummary.protein} / ${targets.proteinMax} g` },
        { label: '碳水化合物', value: `${daySummary.carb} / ${targets.carbMax} g` },
        { label: '脂肪', value: `${daySummary.fat} / ${targets.fatMax} g` },
        { label: '记录餐次', value: `${dayGroups.length} 餐` }
      ],
      accent: '#14cfc4'
    }),
    [activeDate, daySummary, dayGroups.length, targets, left]
  )

  return (
    <>
      <div className="screen p-nutrition">
        <AmbientBackdrop mood="mint" />
        <Statusbar />

        <div className="topbar">
          <div className="topbar-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h1 className="page-title" style={{ margin: 0 }}>饮食</h1>
              <SegmentedControl
                ariaLabel="饮食视图切换"
                layoutId="nutrition-view-pill"
                value={dietView}
                options={[
                  { value: 'list', label: '清单' },
                  { value: 'nosh', label: '手帐' }
                ]}
                onChange={(v) => {
                  void triggerHaptic('tick')
                  setDietView(v)
                }}
              />
            </div>

            <div className="top-actions" style={{ gap: 6 }}>
              <button
                type="button"
                className="dot-btn"
                aria-label="一键生成饮食 Plog"
                title="生成饮食 Plog"
                onClick={() => {
                  void triggerHaptic('light')
                  setPlogStudioOpen(true)
                }}
                style={{ width: 'auto', padding: '0 11px', fontSize: '12px', fontWeight: 600, gap: '5px', display: 'inline-flex', alignItems: 'center' }}
              >
                <Sparkles size={14} strokeWidth={2.1} aria-hidden="true" />
                Plog
              </button>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  height: 36,
                  padding: '0 4px',
                  borderRadius: 999,
                  background: 'var(--surface-card)',
                  border: '1px solid var(--line)',
                  boxShadow: 'var(--shadow-sm)'
                }}
              >
                <Link
                  to="/meals-calendar"
                  aria-label="饮食日历"
                  style={{
                    width: 34,
                    height: 30,
                    display: 'grid',
                    placeItems: 'center',
                    color: 'var(--ink-soft)'
                  }}
                >
                  <Calendar size={16} strokeWidth={2} aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  aria-label="饮食模板"
                  onClick={() => {
                    void triggerHaptic('light')
                    if (dayGroups.length > 0) {
                      setNewTplMeal(dayGroups[0].mealType)
                      setNewTplName(`${dayGroups[0].mealType}常用搭配`)
                    }
                    setTplDrawerOpen(true)
                  }}
                  style={{
                    width: 34,
                    height: 30,
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--ink-soft)',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer'
                  }}
                >
                  <Bookmark size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {/* 极简日期翻页栏（对标笔记 07 02.png & 笔记 13 04.png：< 今天，9月18日 >） */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 18,
              padding: '6px 0 4px'
            }}
          >
            <button
              type="button"
              aria-label="前一天"
              onClick={() => stepActiveDate(-1)}
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(11,26,51,0.05)',
                color: 'var(--ink-soft)',
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => {
                void triggerHaptic('tick')
                setShowWeekStrip((v) => !v)
              }}
              style={{
                border: 'none',
                background: 'transparent',
                fontSize: 14,
                fontWeight: 700,
                color: 'var(--ink)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4
              }}
            >
              <span>{activeDateLabel}</span>
              <span style={{ fontSize: 10, color: 'var(--muted)' }}>{showWeekStrip ? '▲' : '▼'}</span>
            </button>
            <button
              type="button"
              aria-label="后一天"
              onClick={() => stepActiveDate(1)}
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(11,26,51,0.05)',
                color: 'var(--ink-soft)',
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              ›
            </button>
          </div>

          {showWeekStrip ? (
            <div className="week" aria-label="本周">
              {weekDays.map((d) => {
                const hasMeals = (mealsByDate[d.date]?.length ?? 0) > 0
                const isOn = d.date === activeDate
                return (
                  <a
                    key={d.date}
                    className={`${hasMeals ? 'day has' : 'day'}${isOn ? ' on' : ''}`}
                    data-day={d.d}
                    href="#"
                    aria-current={isOn ? 'date' : undefined}
                    onClick={(e) => {
                      e.preventDefault()
                      void triggerHaptic('tick')
                      oreaActions.setSelectedDate(d.date)
                    }}
                  >
                    <span className="day-w">{d.w}</span>
                    <span className="day-n">{d.d}</span>
                    <i className="day-d"></i>
                  </a>
                )
              })}
            </div>
          ) : null}
        </div>

        <main className="content">
          {dietView === 'nosh' ? (
            /* 📓 Nosh 笔记 02 同款：不焦虑横线活页手帐贴纸墙 */
            <section
              style={{
                background: '#fcf9f4',
                color: '#4b392b',
                borderRadius: 24,
                padding: '18px 16px 22px 36px',
                position: 'relative',
                boxShadow: '0 14px 32px rgba(75, 57, 43, 0.12)',
                border: '1px solid rgba(181, 165, 148, 0.25)',
                backgroundImage:
                  'repeating-linear-gradient(to bottom, transparent 0px, transparent 31px, rgba(181,165,148,0.2) 31px, rgba(181,165,148,0.2) 32px)'
              }}
            >
              {/* 左侧打孔活页圆孔 */}
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: 12,
                  top: 66,
                  bottom: 22,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  pointerEvents: 'none'
                }}
              >
                {Array.from({ length: 8 }).map((_, i) => (
                  <span
                    key={i}
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      background: '#ede4d8',
                      boxShadow: 'inset 0 1px 2px rgba(107,81,56,0.25)'
                    }}
                  />
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span style={{ fontSize: 12, color: '#8f7a68', fontWeight: 600 }}>
                    {hideKcalNosh ? '今日幸福美食手帐' : '总摄入 (kcal) ›'}
                  </span>
                  <div className="num" style={{ marginTop: 2 }}>
                    {hideKcalNosh ? (
                      <b style={{ fontSize: 24, color: '#4b392b' }}>已贴 {dayGroups.reduce((s, g) => s + g.items.length, 0)} 枚贴纸 ✨</b>
                    ) : (
                      <>
                        <b style={{ fontSize: 32, color: '#4b392b', fontWeight: 800 }}>{daySummary.kcal}</b>
                        <span style={{ fontSize: 20, color: '#b8a89a', fontWeight: 600 }}> / {targets.kcalLimit}</span>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void triggerHaptic('tick')
                    setHideKcalNosh((v) => !v)
                  }}
                  style={{
                    height: 28,
                    padding: '0 10px',
                    borderRadius: 999,
                    border: 'none',
                    background: hideKcalNosh ? '#fef3c7' : '#efe4d6',
                    color: hideKcalNosh ? '#92400e' : '#6b5442',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {hideKcalNosh ? '😌 不焦虑中' : '隐藏热量'}
                </button>
              </div>

              {/* 2 列错落实体剪纸贴纸墙 */}
              {dayGroups.length > 0 ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '18px 12px', marginTop: 18 }}>
                  {dayGroups.flatMap((g) =>
                    g.items.map((item) => ({ group: g, item }))
                  ).map(({ group, item }, idx) => {
                    const ang = [-3.2, 2.5, -2.1, 3.0, -1.8, 2.2][idx % 6]
                    const src =
                      !item.img || item.img === '/assets/food-hero.png'
                        ? resolveIllustratedFoodIcon(item.name)
                        : item.img
                    return (
                      <button
                        key={`${group.mealType}-${item.id}`}
                        type="button"
                        onClick={() => {
                          void triggerHaptic('light')
                          setFoodQuery('')
                          setEditingRecorded({
                            mealType: group.mealType,
                            time: group.time,
                            note: group.note,
                            item,
                            grams: item.portion_g,
                            showReplace: false
                          })
                        }}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          padding: 0,
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 8,
                          marginTop: idx % 2 === 1 ? 14 : 0
                        }}
                      >
                        <div
                          style={{
                            padding: 5,
                            borderRadius: '50%',
                            background: '#ffffff',
                            border: '1.5px dashed rgba(138,118,98,0.42)',
                            boxShadow: '0 8px 18px rgba(56,40,26,0.16)',
                            transform: `rotate(${ang}deg)`
                          }}
                        >
                          <img
                            src={src}
                            alt={item.name}
                            style={{ width: 96, height: 96, borderRadius: '50%', objectFit: 'cover', display: 'block' }}
                          />
                        </div>
                        <div style={{ textAlign: 'center' }}>
                          <b style={{ fontSize: 13, color: '#4b392b', display: 'block' }}>{item.name}</b>
                          <span className="num" style={{ fontSize: 11, color: '#9a8573' }}>
                            {hideKcalNosh ? `${group.mealType} · ${group.time}` : `${item.kcal} kcal · ${group.time}`}
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div style={{ padding: '36px 12px', textAlign: 'center', color: '#8f7a68', fontSize: 13 }}>
                  今天的手帐纸还空着呢，拍一张美食照片变成你的第一枚小贴纸吧 ✨
                </div>
              )}
            </section>
          ) : (
            <>
              {/* 📋 清单视图（1:1 对标笔记 07 02.png & 笔记 13 04.png）：一体化主卡（热量+三色环+剩余三微环+内嵌 AI 建议） */}
              <section className="card budget" style={{ gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <div>
                    <div className="num" style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}>
                      <b style={{ fontSize: 30, fontWeight: 800, color: 'var(--ink)', letterSpacing: '-0.02em' }}>
                        {daySummary.kcal.toLocaleString('en-US')}
                      </b>
                      <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink)' }}>kcal</span>
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                      热量摄入（上限 {targets.kcalLimit.toLocaleString('en-US')} kcal · 还剩 {left} kcal）
                    </span>
                  </div>
                  {/* 三色甜甜圈环 */}
                  <svg width="52" height="52" viewBox="0 0 56 56" style={{ transform: 'rotate(-90deg)', flex: '0 0 52px' }} aria-hidden="true">
                    <circle cx="28" cy="28" r="20" fill="none" stroke="rgba(11,26,51,0.08)" strokeWidth="9" />
                    <circle cx="28" cy="28" r="20" fill="none" stroke="#34c77b" strokeWidth="9" strokeDasharray={`${macroRingPct.carb * 1.2} 126`} strokeLinecap="round" />
                    <circle cx="28" cy="28" r="20" fill="none" stroke="#4a7cff" strokeWidth="9" strokeDasharray={`${macroRingPct.fat * 1.2} 126`} strokeDashoffset={-macroRingPct.carb * 1.25} strokeLinecap="round" />
                    <circle cx="28" cy="28" r="20" fill="none" stroke="#f59b23" strokeWidth="9" strokeDasharray={`${macroRingPct.protein * 1.2} 126`} strokeDashoffset={-(macroRingPct.carb + macroRingPct.fat) * 1.25} strokeLinecap="round" />
                  </svg>
                </div>

                {/* 剩余碳水 / 剩余脂肪 / 剩余蛋白质 三枚进度微环 */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: '8px',
                    paddingTop: '10px',
                    borderTop: '1px dashed var(--line-strong)'
                  }}
                >
                  {[
                    {
                      label: '剩余碳水',
                      rem: Math.max(0, Math.round((targets.carbMax - daySummary.carb) * 10) / 10),
                      pct: Math.min(100, Math.round((daySummary.carb / Math.max(1, targets.carbMax)) * 100)),
                      color: '#24a865'
                    },
                    {
                      label: '剩余脂肪',
                      rem: Math.max(0, Math.round((targets.fatMax - daySummary.fat) * 10) / 10),
                      pct: Math.min(100, Math.round((daySummary.fat / Math.max(1, targets.fatMax)) * 100)),
                      color: '#3b6ef5'
                    },
                    {
                      label: '剩余蛋白质',
                      rem: Math.max(0, Math.round((targets.proteinMax - daySummary.protein) * 10) / 10),
                      pct: Math.min(100, Math.round((daySummary.protein / Math.max(1, targets.proteinMax)) * 100)),
                      color: '#e28616'
                    }
                  ].map((m) => {
                    const r = 10
                    const c = 2 * Math.PI * r
                    return (
                      <div key={m.label} style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                        <svg width="26" height="26" viewBox="0 0 26 26" style={{ transform: 'rotate(-90deg)', flex: '0 0 26px' }} aria-hidden="true">
                          <circle cx="13" cy="13" r={r} fill="none" stroke="rgba(11,26,51,0.08)" strokeWidth="3.2" />
                          <circle
                            cx="13"
                            cy="13"
                            r={r}
                            fill="none"
                            stroke={m.color}
                            strokeWidth="3.2"
                            strokeDasharray={`${(m.pct / 100) * c} ${c}`}
                            strokeLinecap="round"
                          />
                        </svg>
                        <div style={{ minWidth: 0 }}>
                          <div className="num" style={{ fontSize: '13px', fontWeight: 700, color: 'var(--ink)', lineHeight: 1.15 }}>
                            {m.rem} g
                          </div>
                          <div style={{ fontSize: '10px', color: 'var(--muted)' }}>{m.label}</div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>

              {dayGroups.length ? (
                dayGroups.map((group) => {
                  const mealKcal = group.items.reduce((s, i) => s + i.kcal, 0)
                  const isOpen = Boolean(expandedMeals[group.mealType])
                  const thumbSrc =
                    group.photoUrl ||
                    (group.items[0]?.img && group.items[0].img !== '/assets/food-hero.png'
                      ? group.items[0].img
                      : group.items[0]
                        ? resolveIllustratedFoodIcon(group.items[0].name)
                        : null)
                  return (
                    <section className="card meal" key={group.mealType} style={{ padding: isOpen ? 'var(--s4)' : '12px var(--s4)' }}>
                      <button
                        type="button"
                        className="meal-head"
                        aria-expanded={isOpen}
                        onClick={() => {
                          void triggerHaptic('tick')
                          setExpandedMeals((prev) => ({ ...prev, [group.mealType]: !prev[group.mealType] }))
                        }}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: 0,
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                          textAlign: 'left'
                        }}
                      >
                        <span
                          className="meal-name"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            minWidth: 0
                          }}
                        >
                          <span>{group.mealType}</span>
                          {thumbSrc ? (
                            <img
                              src={thumbSrc}
                              alt={group.mealType}
                              style={{
                                width: 26,
                                height: 26,
                                borderRadius: 8,
                                objectFit: 'cover',
                                flexShrink: 0,
                                border: '1px solid var(--line)',
                                background: 'var(--surface-2)'
                              }}
                            />
                          ) : null}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                          <span className="meal-kcal num" style={{ fontWeight: 700, color: 'var(--ink)' }}>
                            {mealKcal} kcal
                          </span>
                          <motion.span
                            animate={{ rotate: isOpen ? 180 : 0 }}
                            transition={OREA_SPRING.snappy}
                            style={{ display: 'grid', placeItems: 'center', color: 'var(--muted)' }}
                          >
                            <ChevronDown size={16} strokeWidth={2.2} aria-hidden="true" />
                          </motion.span>
                        </span>
                      </button>

                      <AnimatePresence initial={false}>
                        {isOpen ? (
                          <motion.div
                            key="meal-body"
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                            style={{ overflow: 'hidden', marginTop: 10 }}
                          >
                  {group.roast ? (
                    <div
                      style={{
                        margin: '4px 0 8px',
                        padding: '9px 11px',
                        borderRadius: '13px',
                        background: 'rgba(107, 133, 248, 0.08)',
                        border: '1px dashed rgba(107, 133, 248, 0.28)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--primary-deep)' }}>
                          {group.roast.persona === 'spicy' ? '🔥 毒舌锐评' : group.roast.persona === 'coach' ? '🏋️ 教练点评' : '🫧 温柔夸夸'} · {group.roast.badge}
                        </span>
                        <span className="num" style={{ fontSize: '11px', fontWeight: 700, color: '#d94e28' }}>
                          {group.roast.score}/10
                        </span>
                      </div>
                      <p style={{ margin: 0, fontSize: 'var(--fs-12)', lineHeight: 1.55, color: 'var(--ink)' }}>
                        “{group.roast.text}”
                      </p>
                      {group.roast.aiCounter ? (
                        <p style={{ margin: 0, fontSize: '11px', lineHeight: 1.5, color: 'var(--muted)' }}>
                          💬 {group.roast.aiCounter}
                        </p>
                      ) : null}
                      {group.plogTags && group.plogTags.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '2px' }}>
                          {group.plogTags.map((t) => (
                            <span
                              key={t}
                              style={{
                                fontSize: '10px',
                                fontWeight: 600,
                                padding: '2px 7px',
                                borderRadius: '999px',
                                background: 'rgba(107, 133, 248, 0.12)',
                                color: 'var(--primary-deep)'
                              }}
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {group.items.map((item) => (
                    <div
                      className="food"
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      style={{ cursor: 'pointer' }}
                      onTouchStart={() => {
                        if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current)
                        longPressTimerRef.current = window.setTimeout(() => {
                          longPressTimerRef.current = null
                          void triggerHaptic('medium')
                          setStickerMenu({ mealType: group.mealType, item })
                        }, 460)
                      }}
                      onTouchEnd={() => {
                        if (longPressTimerRef.current) {
                          window.clearTimeout(longPressTimerRef.current)
                          longPressTimerRef.current = null
                        }
                      }}
                      onTouchMove={() => {
                        if (longPressTimerRef.current) {
                          window.clearTimeout(longPressTimerRef.current)
                          longPressTimerRef.current = null
                        }
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        void triggerHaptic('medium')
                        setStickerMenu({ mealType: group.mealType, item })
                      }}
                      onClick={() => {
                        void triggerHaptic('light')
                        setFoodQuery('')
                        setEditingRecorded({
                          mealType: group.mealType,
                          time: group.time,
                          note: group.note,
                          item,
                          grams: item.portion_g,
                          showReplace: false
                        })
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          setFoodQuery('')
                          setEditingRecorded({
                            mealType: group.mealType,
                            time: group.time,
                            note: group.note,
                            item,
                            grams: item.portion_g,
                            showReplace: false
                          })
                        }
                      }}
                    >
                      <img
                        className="food-img"
                        src={
                          !item.img || item.img === '/assets/food-hero.png'
                            ? resolveIllustratedFoodIcon(item.name)
                            : item.img
                        }
                        alt={item.name}
                        style={{
                          borderRadius: '50%',
                          border: '3px solid #ffffff',
                          boxShadow: '0 4px 12px rgba(11, 26, 51, 0.14)'
                        }}
                      />
                      <div className="food-body">
                        <span className="food-name">{item.name}</span>
                        <span className="food-meta">
                          {item.portion_g} g · 碳水 {item.carb}g 蛋白 {item.protein}g 脂肪 {item.fat}g
                        </span>
                      </div>
                      <span className="food-kcal num">
                        {item.kcal}
                        <span> kcal</span>
                      </span>
                      <button
                        type="button"
                        aria-label={`${item.name} 贴纸菜单`}
                        onClick={(e) => {
                          e.stopPropagation()
                          void triggerHaptic('tick')
                          setStickerMenu({ mealType: group.mealType, item })
                        }}
                        style={{
                          width: '28px',
                          height: '28px',
                          flex: '0 0 28px',
                          borderRadius: '50%',
                          background: 'var(--surface-2)',
                          color: 'var(--muted)',
                          fontSize: '14px',
                          fontWeight: 700,
                          display: 'grid',
                          placeItems: 'center'
                        }}
                      >
                        ⋯
                      </button>
                    </div>
                  ))}
                  <a
                    className="add-line"
                    href="#"
                    onClick={(e) => {
                      e.preventDefault()
                      openAddSheet('text', group.mealType)
                    }}
                  >
                    <Plus size={15} strokeWidth={2.2} aria-hidden="true" />
                    添加{group.mealType}
                  </a>
                          </motion.div>
                        ) : null}
                      </AnimatePresence>
                </section>
              )
            })
          ) : (
            <section className="card meal">
              <div className="meal-head">
                <span className="meal-name">这一天还没有记录</span>
                <span className="meal-kcal">0 kcal</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 10,
                  padding: '14px 8px 6px',
                  textAlign: 'center'
                }}
              >
                <img
                  src="/assets/studio-nutrition.jpg"
                  alt="记录饮食"
                  style={{
                    width: 88,
                    height: 88,
                    borderRadius: 20,
                    objectFit: 'cover',
                    boxShadow: 'var(--fresnel-pill), var(--shadow-sm)'
                  }}
                />
                <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                  拍照或一句话描述，AI 自动估算热量与三大营养素
                </span>
              </div>
              <a
                className="add-line"
                href="#"
                onClick={(e) => {
                  e.preventDefault()
                  openAddSheet('text', '早餐')
                }}
              >
                <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
                记录这一天的第一餐
              </a>
            </section>
          )}
            </>
          )}

          <div className="actions">
            <Link className="btn btn-primary" to="/scan?source=camera">
              <Camera size={17} strokeWidth={2.1} aria-hidden="true" />
              拍照识别
            </Link>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => openAddSheet('text', suggestNextMeal(dayGroups))}
            >
              <PenLine size={17} strokeWidth={2.1} aria-hidden="true" />
              文字识别
            </button>
          </div>
        </main>

        {/* 添加饮食 Sheet */}
        {sheet ? (
          <div className="sheet-wrap">
            <div className="sheet-dim" aria-hidden="true" onClick={closeSheet}></div>
            <section className="sheet" role="dialog" aria-label="添加饮食">
              <div className="sheet-grip" aria-hidden="true"></div>
              <div className="sheet-head">
                <a
                  className="sheet-cancel"
                  href="#"
                  onClick={(e) => {
                    e.preventDefault()
                    closeSheet()
                  }}
                >
                  取消
                </a>
                <b>添加{sheet.meal}</b>
                {sheet.mode === 'done' && resultItems.length > 0 ? (
                  <a
                    className="sheet-save"
                    href="#"
                    onClick={(e) => {
                      e.preventDefault()
                      saveSheetResult()
                    }}
                  >
                    保存
                  </a>
                ) : (
                  <span className="sheet-save" style={{ opacity: 0 }}>
                    保存
                  </span>
                )}
              </div>

              {/* 餐别快捷切换 */}
              <div className="chips" aria-label="选择餐别">
                {MEAL_TYPES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="chip"
                    onClick={() => setSheet({ ...sheet, meal: m })}
                    style={
                      sheet.meal === m
                        ? { background: 'var(--ink)', color: 'var(--surface)', fontWeight: 600 }
                        : undefined
                    }
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="segmented sheet-tabs" role="tablist" aria-label="记录方式">
                <a
                  href="#"
                  aria-current={sheet.mode !== 'photo' ? 'true' : undefined}
                  onClick={(e) => {
                    e.preventDefault()
                    setSheet({ ...sheet, mode: 'text' })
                  }}
                >
                  文字记一餐
                </a>
                <a
                  href="#"
                  aria-current={sheet.mode === 'photo' ? 'true' : undefined}
                  onClick={(e) => {
                    e.preventDefault()
                    setSheet({ ...sheet, mode: 'photo' })
                  }}
                >
                  拍照识别
                </a>
              </div>

              {sheet.mode === 'text' ? (
                <div className="pane">
                  <p className="pane-hint">
                    写一句就行，模型会识别食物并估算份量，热量按 1,780 条食物库精确计算。例如「一碗牛肉面 + 一杯美式」。
                  </p>
                  <textarea
                    className="textarea-input"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    aria-label="食物描述"
                  ></textarea>
                  <div className="chips">
                    {['一碗牛肉面', '一杯拿铁 + 全麦吐司', '鸡胸肉 180g + 西兰花', '三文鱼沙拉'].map((c) => (
                      <span className="chip" key={c} onClick={() => setDraft(c)}>
                        {c}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-soft btn-block"
                    disabled={busy || !draft.trim()}
                    onClick={() => void runRecognize(null)}
                  >
                    {busy ? '识别并匹配营养库中…' : '识别这段文字'}
                  </button>
                </div>
              ) : null}

              {sheet.mode === 'photo' ? (
                <div className="pane">
                  {/* 隐藏的两个真实 file input：相册（无 capture）与 相机（capture=environment） */}
                  <input
                    ref={albumInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void pickPhoto(f)
                      e.target.value = ''
                    }}
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void pickPhoto(f)
                      e.target.value = ''
                    }}
                  />

                  <div
                    className="shot-box"
                    role="button"
                    tabIndex={0}
                    style={{ cursor: 'pointer' }}
                    onClick={() => cameraInputRef.current?.click()}
                    onKeyDown={(e) => e.key === 'Enter' && cameraInputRef.current?.click()}
                  >
                    {photo ? (
                      <img className="shot-preview" src={photo} alt="刚拍的食物" />
                    ) : (
                      <>
                        <svg aria-hidden="true">
                          <use href="/icons.svg#camera"></use>
                        </svg>
                        <b>{busy ? 'AI 正在识别食材…' : '拍一张'}</b>
                        <span>俯拍 45°，把整盘食物放进画面</span>
                      </>
                    )}
                  </div>
                  <p className="pane-hint">
                    放个参照物（手掌、硬币、筷子）估份量更准；识别完可随时滑杆改克数或从食物库换食材。
                  </p>
                  <div className="chips">
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        void triggerHaptic('light')
                        albumInputRef.current?.click()
                      }}
                    >
                      相册里选
                    </button>
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        void triggerHaptic('light')
                        cameraInputRef.current?.click()
                      }}
                    >
                      再拍一张
                    </button>
                  </div>
                </div>
              ) : null}

              {sheet.mode === 'done' && resultItems.length > 0 ? (
                <div className="pane">
                  {resultItems.map((it, i) => (
                    <div
                      key={it.id}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                        padding: '12px',
                        borderRadius: 'var(--r-md)',
                        background: 'var(--surface-3)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <span className="result-img">
                          <img src={photo ?? it.img ?? '/assets/food-hero.png'} alt={it.name} />
                        </span>
                        <div className="result-body">
                          <b>{it.name}</b>
                          <span>
                            {it.portion_g} g
                            {it.matched ? '' : ' · 未命中库，点下方换食材精准匹配'}
                          </span>
                          <span className="result-macros">
                            碳水 {it.carb} g · 蛋白质 {it.protein} g · 脂肪 {it.fat} g
                          </span>
                        </div>
                        <span className="result-kcal num">
                          {it.kcal}
                          <span> kcal</span>
                        </span>
                      </div>

                      {showPortionSliders ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', paddingTop: '4px' }}>
                          <span className="num" style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)', width: '48px' }}>
                            {it.portion_g}g
                          </span>
                          <input
                            type="range"
                            min={10}
                            max={800}
                            step={5}
                            value={it.portion_g}
                            onChange={(e) => {
                              const g = Number(e.target.value)
                              setResultItems((prev) =>
                                prev.map((item, idx) => (idx === i ? recalcItemForGrams(item, g) : item))
                              )
                            }}
                            style={{ flex: 1, accentColor: 'var(--primary)' }}
                          />
                          <button
                            type="button"
                            className="chip"
                            onClick={() => {
                              setFoodQuery(it.name)
                              setReplacingIdx(i)
                            }}
                            style={{ height: '26px', fontSize: 'var(--fs-11)', background: 'var(--surface)' }}
                          >
                            换此项
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))}

                  {replacingIdx !== null ? (
                    <div
                      style={{
                        padding: '12px',
                        borderRadius: 'var(--r-md)',
                        background: 'var(--surface-2)',
                        boxShadow: 'inset 0 0 0 1px var(--line-strong)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <b style={{ fontSize: 'var(--fs-13)' }}>
                          替换「{resultItems[replacingIdx]?.name}」（1,780 条食物库）
                        </b>
                        <button
                          type="button"
                          style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}
                          onClick={() => setReplacingIdx(null)}
                        >
                          收起
                        </button>
                      </div>
                      <input
                        type="search"
                        value={foodQuery}
                        onChange={(e) => setFoodQuery(e.target.value)}
                        placeholder="搜索食材名（如 鸡胸肉、米饭、拿铁）…"
                        style={{
                          height: '38px',
                          padding: '0 12px',
                          borderRadius: 'var(--r-sm)',
                          border: '1px solid var(--line-strong)',
                          background: 'var(--surface)',
                          color: 'var(--ink)',
                          fontSize: 'var(--fs-13)'
                        }}
                      />
                      <div style={{ maxHeight: '164px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {resultItems.length > 1 ? (
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', paddingBottom: '4px' }}>
                            {resultItems.map((ri, rIdx) => (
                              <button
                                key={ri.id}
                                type="button"
                                className="chip"
                                onClick={() => setReplacingIdx(rIdx)}
                                style={
                                  replacingIdx === rIdx
                                    ? { height: '24px', fontSize: 'var(--fs-11)', background: 'var(--primary-soft)', color: 'var(--primary-deep)' }
                                    : { height: '24px', fontSize: 'var(--fs-11)' }
                                }
                              >
                                目标：{ri.name}
                              </button>
                            ))}
                          </div>
                        ) : null}
                        {foodHits.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => replaceSheetItemWithFood(replacingIdx, f)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '8px 10px',
                              borderRadius: 'var(--r-xs)',
                              background: 'var(--surface)',
                              textAlign: 'left',
                              fontSize: 'var(--fs-13)'
                            }}
                          >
                            <span>
                              <b>{f.name}</b>
                              <small style={{ color: 'var(--muted)', marginLeft: '6px' }}>
                                蛋白 {f.protein}g/100g
                              </small>
                            </span>
                            <span className="num" style={{ fontSize: 'var(--fs-12)', fontWeight: 600 }}>
                              {f.kcal} kcal/100g
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="totals-row">
                    <span>合计 {resultTotals.kcal} kcal</span>
                    <span>
                      碳水 {resultTotals.carb} · 蛋白 {resultTotals.protein} · 脂肪 {resultTotals.fat} g
                    </span>
                  </div>
                  <div className="sticker-preview">
                    <span className="sticker-img">
                      <img src={photo ?? resultItems[0]?.img ?? '/assets/food-hero.png'} alt="" />
                    </span>
                    <div>
                      <b>保存后同步生成今日食物贴纸</b>
                      <span>同时写入{sheet.meal}明细与顶部热量预算条</span>
                    </div>
                  </div>
                  <div className="chips">
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        void triggerHaptic('light')
                        setShowPortionSliders((v) => !v)
                      }}
                      style={
                        showPortionSliders
                          ? { background: 'var(--primary-soft)', color: 'var(--primary-deep)', fontWeight: 600 }
                          : undefined
                      }
                    >
                      {showPortionSliders ? '收起克数滑杆' : '改份量'}
                    </button>
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        void triggerHaptic('light')
                        if (replacingIdx !== null) {
                          setReplacingIdx(null)
                        } else {
                          const unmatchedIdx = resultItems.findIndex((x) => !x.matched)
                          const targetIdx = unmatchedIdx >= 0 ? unmatchedIdx : 0
                          setFoodQuery('')
                          setReplacingIdx(targetIdx)
                        }
                      }}
                      style={
                        replacingIdx !== null
                          ? { background: 'var(--primary-soft)', color: 'var(--primary-deep)', fontWeight: 600 }
                          : undefined
                      }
                    >
                      换食材
                    </button>
                    <button
                      type="button"
                      className="chip"
                      onClick={() => void runRecognize(photo, photoBlob)}
                    >
                      重新识别
                    </button>
                  </div>
                  {resultMeta ? (
                    <p className="pane-hint">
                      {resultMeta.provider} · {resultMeta.model} · {resultMeta.elapsedMs} ms · $
                      {resultMeta.cost.usd.toFixed(6)}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    onClick={saveSheetResult}
                  >
                    保存到{sheet.meal}（{resultTotals.kcal} kcal）
                  </button>
                </div>
              ) : null}

              {error ? <p className="pane-error">{error}</p> : null}
            </section>
          </div>
        ) : null}

        {/* 已记录单品编辑面板（滑杆改克数 / 换食材 / 删除） */}
        {editingRecorded ? (
          <div className="sheet-wrap">
            <div
              className="sheet-dim"
              aria-hidden="true"
              onClick={() => setEditingRecorded(null)}
            ></div>
            <section className="sheet" role="dialog" aria-label="编辑食物份量">
              <div className="sheet-grip" aria-hidden="true"></div>
              <div className="sheet-head">
                <a
                  className="sheet-cancel"
                  href="#"
                  onClick={(e) => {
                    e.preventDefault()
                    setEditingRecorded(null)
                  }}
                >
                  关闭
                </a>
                <b>食物贴纸详情</b>
                <a
                  className="sheet-save"
                  href="#"
                  onClick={(e) => {
                    e.preventDefault()
                    oreaActions.updateMealItemPortion(
                      activeDate,
                      editingRecorded.mealType,
                      editingRecorded.item.id,
                      editingRecorded.grams
                    )
                    oreaActions.updateMealGroupTime(
                      activeDate,
                      editingRecorded.mealType,
                      editingRecorded.time
                    )
                    void triggerHaptic('success')
                    setEditingRecorded(null)
                    setQuickToast('已更新食物记录')
                  }}
                >
                  保存
                </a>
              </div>

              {(() => {
                const preview = recalcItemForGrams(editingRecorded.item, editingRecorded.grams)
                const cCal = preview.carb * 4
                const fCal = preview.fat * 9
                const pCal = preview.protein * 4
                const mSum = Math.max(1, cCal + fCal + pCal)
                const cPct = Math.round((cCal / mSum) * 100)
                const fPct = Math.round((fCal / mSum) * 100)
                const pPct = Math.max(0, 100 - cPct - fPct)
                return (
                  <div className="pane" style={{ gap: '12px' }}>
                    {/* 居中白边食物贴纸 + 快捷操作 */}
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                      <img
                        src={preview.img || '/assets/food-hero.png'}
                        alt={preview.name}
                        style={{
                          width: '108px',
                          height: '108px',
                          borderRadius: '50%',
                          objectFit: 'cover',
                          border: '5px solid #ffffff',
                          boxShadow: '0 12px 26px rgba(11, 26, 51, 0.18)'
                        }}
                      />
                      <b style={{ fontSize: '19px', color: 'var(--ink)' }}>{preview.name}</b>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="chip"
                          style={{ height: '28px', fontSize: '12px' }}
                          onClick={() => {
                            void downloadItemSticker(preview)
                            setQuickToast('🏷️ 已下载白边食物贴纸')
                          }}
                        >
                          📥 贴纸
                        </button>
                        <button
                          type="button"
                          className="chip"
                          style={{ height: '28px', fontSize: '12px' }}
                          onClick={() => {
                            oreaActions.saveMealTemplate(preview.name, editingRecorded.mealType, [preview])
                            void triggerHaptic('success')
                            setQuickToast(`📌 已将「${preview.name}」存为饮食模板`)
                          }}
                        >
                          📌 存模板
                        </button>
                        <button
                          type="button"
                          className="chip"
                          style={{ height: '28px', fontSize: '12px' }}
                          onClick={() => {
                            oreaActions.addMealRecord({
                              date: activeDate,
                              mealType: editingRecorded.mealType,
                              photoUrl: preview.img,
                              items: [{ ...preview, id: `copy-${Date.now()}` }]
                            })
                            void triggerHaptic('success')
                            setQuickToast('📋 已复制一份到本餐')
                          }}
                        >
                          📋 复制
                        </button>
                      </div>
                    </div>

                    {/* 膳食结构三色环摘要 */}
                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: '16px',
                        background: 'var(--surface-2)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div className="num" style={{ fontSize: '24px', fontWeight: 800 }}>
                            {preview.kcal} <small style={{ fontSize: '13px' }}>kcal</small>
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--muted)' }}>
                            膳食结构 · 食用份量 {preview.portion_g} g
                          </div>
                        </div>
                        <svg width="46" height="46" viewBox="0 0 56 56" style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
                          <circle cx="28" cy="28" r="20" fill="none" stroke="rgba(11,26,51,0.08)" strokeWidth="9" />
                          <circle cx="28" cy="28" r="20" fill="none" stroke="#34c77b" strokeWidth="9" strokeDasharray={`${cPct * 1.22} 126`} />
                          <circle cx="28" cy="28" r="20" fill="none" stroke="#4a7cff" strokeWidth="9" strokeDasharray={`${fPct * 1.22} 126`} strokeDashoffset={-cPct * 1.25} />
                          <circle cx="28" cy="28" r="20" fill="none" stroke="#f59b23" strokeWidth="9" strokeDasharray={`${pPct * 1.22} 126`} strokeDashoffset={-(cPct + fPct) * 1.25} />
                        </svg>
                      </div>
                      <div className="num" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', fontSize: '12px', borderTop: '1px solid var(--line)', paddingTop: '8px' }}>
                        <div><span style={{ color: '#24a865', display: 'block' }}>碳水 {cPct}%</span><b>{preview.carb} g</b></div>
                        <div><span style={{ color: '#3b6ef5', display: 'block' }}>脂肪 {fPct}%</span><b>{preview.fat} g</b></div>
                        <div><span style={{ color: '#e28616', display: 'block' }}>蛋白 {pPct}%</span><b>{preview.protein} g</b></div>
                      </div>
                    </div>

                    {/* 记录时间 + 餐别 + AI 分析日志 */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '8px'
                      }}
                    >
                      <div style={{ padding: '10px 12px', borderRadius: '14px', background: 'var(--surface-2)' }}>
                        <span style={{ fontSize: '11px', color: 'var(--muted)', display: 'block', marginBottom: '4px' }}>记录时间</span>
                        <input
                          type="time"
                          value={editingRecorded.time}
                          onChange={(e) => setEditingRecorded({ ...editingRecorded, time: e.target.value })}
                          style={{ border: 0, background: 'transparent', color: 'var(--ink)', fontWeight: 700, fontSize: '14px', fontFamily: 'var(--font-num)' }}
                        />
                      </div>
                      <div style={{ padding: '10px 12px', borderRadius: '14px', background: 'var(--surface-2)' }}>
                        <span style={{ fontSize: '11px', color: 'var(--muted)', display: 'block', marginBottom: '4px' }}>所属餐别</span>
                        <b style={{ fontSize: '14px' }}>{editingRecorded.mealType}</b>
                      </div>
                    </div>

                    {editingRecorded.note ? (
                      <div style={{ padding: '10px 12px', borderRadius: '14px', background: 'var(--surface-2)', fontSize: '12px', color: 'var(--muted)', lineHeight: 1.55 }}>
                        <b style={{ color: 'var(--ink)', display: 'block', marginBottom: '2px' }}>AI 分析日志 / 备注</b>
                        {editingRecorded.note}
                      </div>
                    ) : null}

                    <div className="result" style={{ display: 'none' }}>
                      <span className="result-img">
                        <img src={preview.img || '/assets/food-hero.png'} alt={preview.name} />
                      </span>
                      <div className="result-body">
                        <b>
                          {editingRecorded.mealType} · {preview.name}
                        </b>
                        <span className="result-macros">
                          碳水 {preview.carb} g · 蛋白 {preview.protein} g · 脂肪 {preview.fat} g
                        </span>
                      </div>
                      <span className="result-kcal num">
                        {preview.kcal}
                        <span> kcal</span>
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-13)' }}>
                        <span>食用份量</span>
                        <b className="num">{editingRecorded.grams} g</b>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={800}
                        step={5}
                        value={editingRecorded.grams}
                        onChange={(e) =>
                          setEditingRecorded({ ...editingRecorded, grams: Number(e.target.value) })
                        }
                        style={{ width: '100%', accentColor: 'var(--primary)' }}
                      />
                      <div className="chips">
                        {[50, 100, 150, 200, 300, 450].map((g) => (
                          <button
                            key={g}
                            type="button"
                            className="chip"
                            onClick={() => {
                              void triggerHaptic('tick')
                              setEditingRecorded({ ...editingRecorded, grams: g })
                            }}
                          >
                            {g}g
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="chips">
                      <button
                        type="button"
                        className="chip"
                        onClick={() =>
                          setEditingRecorded({
                            ...editingRecorded,
                            showReplace: !editingRecorded.showReplace
                          })
                        }
                      >
                        {editingRecorded.showReplace ? '收起食物库搜索' : '更换食材'}
                      </button>
                      <button
                        type="button"
                        className="chip"
                        style={{ color: 'var(--c-alert-deep)', background: 'var(--c-burn-soft)' }}
                        onClick={() => {
                          oreaActions.removeMealItem(
                            activeDate,
                            editingRecorded.mealType,
                            editingRecorded.item.id
                          )
                          void triggerHaptic('medium')
                          setEditingRecorded(null)
                        }}
                      >
                        删除该项
                      </button>
                    </div>

                    {editingRecorded.showReplace ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <input
                          type="search"
                          value={foodQuery}
                          onChange={(e) => setFoodQuery(e.target.value)}
                          placeholder="从 1,780 条营养库搜索替换食材…"
                          style={{
                            height: '38px',
                            padding: '0 12px',
                            borderRadius: 'var(--r-sm)',
                            border: '1px solid var(--line-strong)',
                            background: 'var(--surface-2)',
                            color: 'var(--ink)',
                            fontSize: 'var(--fs-13)'
                          }}
                        />
                        <div style={{ maxHeight: '170px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          {foodHits.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => {
                                oreaActions.replaceMealItemFood(
                                  activeDate,
                                  editingRecorded.mealType,
                                  editingRecorded.item.id,
                                  f,
                                  editingRecorded.grams
                                )
                                void triggerHaptic('success')
                                setEditingRecorded(null)
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '8px 10px',
                                borderRadius: 'var(--r-xs)',
                                background: 'var(--surface-3)',
                                textAlign: 'left',
                                fontSize: 'var(--fs-13)'
                              }}
                            >
                              <b>{f.name}</b>
                              <span className="num" style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                                {f.kcal} kcal / 100g
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                )
              })()}
            </section>
          </div>
        ) : null}

        {/* 饮食模板抽屉 */}
        {tplDrawerOpen ? (
          <div className="sheet-wrap">
            <div className="sheet-dim" aria-hidden="true" onClick={() => setTplDrawerOpen(false)}></div>
            <section className="sheet" role="dialog" aria-label="常用饮食模板">
              <div className="sheet-grip" aria-hidden="true"></div>
              <div className="sheet-head">
                <span style={{ width: '44px' }} />
                <b>常用饮食模板（{mealTemplates.length}）</b>
                <a
                  className="sheet-cancel"
                  href="#"
                  onClick={(e) => {
                    e.preventDefault()
                    setTplDrawerOpen(false)
                  }}
                >
                  关闭
                </a>
              </div>
              <div className="pane">
                {mealTemplates.map((tpl) => (
                  <div className="result" key={tpl.id}>
                    <span className="result-img">
                      <img src={tpl.img} alt={tpl.name} />
                    </span>
                    <div className="result-body">
                      <b>{tpl.name}</b>
                      <span>
                        {tpl.mealType} · {tpl.items.map((i) => i.name).join(' + ')}
                      </span>
                      <span className="result-macros">{tpl.kcal} kcal</span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-soft"
                      style={{ height: '36px', padding: '0 14px', fontSize: 'var(--fs-12)' }}
                      onClick={() => {
                        oreaActions.applyMealTemplate(activeDate, tpl.id)
                        void triggerHaptic('success')
                        setTplDrawerOpen(false)
                      }}
                    >
                      套用
                    </button>
                  </div>
                ))}

                {dayGroups.length > 0 ? (
                  <div
                    style={{
                      marginTop: '6px',
                      paddingTop: '12px',
                      borderTop: '1px solid var(--line)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px'
                    }}
                  >
                    <b style={{ fontSize: 'var(--fs-13)' }}>把今日已记餐食存为新模板</b>
                    <div className="chips">
                      {dayGroups.map((g) => (
                        <button
                          key={g.mealType}
                          type="button"
                          className="chip"
                          onClick={() => {
                            setNewTplMeal(g.mealType)
                            setNewTplName(`${g.mealType} · ${g.items[0]?.name ?? '组合'}`)
                          }}
                          style={
                            newTplMeal === g.mealType
                              ? { background: 'var(--ink)', color: 'var(--surface)' }
                              : undefined
                          }
                        >
                          {g.mealType}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        value={newTplName}
                        onChange={(e) => setNewTplName(e.target.value)}
                        placeholder="输入模板名称…"
                        style={{
                          flex: 1,
                          height: '40px',
                          padding: '0 12px',
                          borderRadius: 'var(--r-sm)',
                          border: '1px solid var(--line-strong)',
                          background: 'var(--surface-2)',
                          color: 'var(--ink)',
                          fontSize: 'var(--fs-13)'
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ height: '40px', padding: '0 16px', fontSize: 'var(--fs-13)' }}
                        onClick={() => {
                          const targetGroup = dayGroups.find((g) => g.mealType === newTplMeal) ?? dayGroups[0]
                          if (!targetGroup) return
                          oreaActions.saveMealTemplate(
                            newTplName.trim() || `${targetGroup.mealType}常用餐`,
                            targetGroup.mealType,
                            targetGroup.items
                          )
                          void triggerHaptic('success')
                          setNewTplName('')
                        }}
                      >
                        存为模板
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </section>
          </div>
        ) : null}

        {/* 食物贴纸拍立得大图卡片 */}
        {lightboxGroup ? (
          <FoodStickerLightbox
            photoUrl={lightboxGroup.photoUrl || lightboxGroup.items[0]?.img || '/assets/food-hero.png'}
            title={`${lightboxGroup.mealType} · ${lightboxGroup.items.map((i) => i.name).join(' + ')}`}
            meta={`${lightboxGroup.time} 记录${lightboxGroup.note ? ` · ${lightboxGroup.note}` : ''} · 共 ${lightboxGroup.items.length} 项食材`}
            kcal={lightboxGroup.items.reduce((s, i) => s + i.kcal, 0)}
            tintColor={lightboxGroup.tintColor}
            onClose={() => setLightboxGroup(null)}
            onEdit={() => {
              const first = lightboxGroup.items[0]
              const mt = lightboxGroup.mealType
              const tm = lightboxGroup.time
              const nt = lightboxGroup.note
              setLightboxGroup(null)
              if (first) {
                setFoodQuery('')
                setEditingRecorded({
                  mealType: mt,
                  time: tm,
                  note: nt,
                  item: first,
                  grams: first.portion_g,
                  showReplace: false
                })
              }
            }}
          />
        ) : null}

        {stickerMenu ? (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 82,
              background: 'rgba(11, 26, 51, 0.22)',
              backdropFilter: 'blur(6px)',
              display: 'grid',
              placeItems: 'center',
              padding: '20px'
            }}
            onClick={() => setStickerMenu(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: '300px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}
            >
              <div
                style={{
                  background: '#ffffff',
                  color: '#0b1a33',
                  borderRadius: '20px',
                  padding: '12px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  boxShadow: '0 16px 36px rgba(11, 26, 51, 0.22)'
                }}
              >
                <img
                  src={stickerMenu.item.img || '/assets/food-hero.png'}
                  alt={stickerMenu.item.name}
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '50%',
                    objectFit: 'cover',
                    border: '3px solid #fff',
                    boxShadow: '0 4px 12px rgba(11,26,51,0.16)'
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ display: 'block', fontSize: '15px' }}>{stickerMenu.item.name}</b>
                  <span style={{ fontSize: '12px', color: '#687384' }}>{stickerMenu.mealType} · {stickerMenu.item.portion_g}g</span>
                </div>
                <b className="num" style={{ fontSize: '14px' }}>{stickerMenu.item.kcal} kcal</b>
              </div>

              <div
                style={{
                  background: 'rgba(255,255,255,0.96)',
                  borderRadius: '20px',
                  padding: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                  boxShadow: '0 18px 42px rgba(11, 26, 51, 0.22)'
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    const target = stickerMenu
                    const grp = dayGroups.find((g) => g.mealType === target.mealType)
                    setStickerMenu(null)
                    setFoodQuery('')
                    setEditingRecorded({
                      mealType: target.mealType,
                      time: grp?.time || '12:00',
                      note: grp?.note,
                      item: target.item,
                      grams: target.item.portion_g,
                      showReplace: false
                    })
                  }}
                  style={{
                    padding: '11px 14px',
                    borderRadius: '13px',
                    textAlign: 'left',
                    fontSize: '15px',
                    fontWeight: 600,
                    color: '#0b1a33'
                  }}
                >
                  ✏️ 编辑与查看详情
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const item = stickerMenu.item
                    setStickerMenu(null)
                    void downloadItemSticker(item)
                    setQuickToast('🏷️ 已下载白边食物贴纸')
                  }}
                  style={{
                    padding: '11px 14px',
                    borderRadius: '13px',
                    textAlign: 'left',
                    fontSize: '15px',
                    fontWeight: 600,
                    color: '#0b1a33',
                    background: 'rgba(52, 199, 123, 0.12)'
                  }}
                >
                  📥 下载白边食物贴纸
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = stickerMenu
                    setStickerMenu(null)
                    oreaActions.saveMealTemplate(target.item.name, target.mealType, [target.item])
                    void triggerHaptic('success')
                    setQuickToast(`📌 已将「${target.item.name}」存为饮食模板`)
                  }}
                  style={{
                    padding: '11px 14px',
                    borderRadius: '13px',
                    textAlign: 'left',
                    fontSize: '15px',
                    fontWeight: 600,
                    color: '#0b1a33'
                  }}
                >
                  📌 保存为饮食模板
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = stickerMenu
                    setStickerMenu(null)
                    oreaActions.addMealRecord({
                      date: selectedDate,
                      mealType: target.mealType,
                      photoUrl: target.item.img,
                      items: [{ ...target.item, id: `copy-${Date.now()}` }]
                    })
                    void triggerHaptic('success')
                    setQuickToast('📋 已复制该饮食记录')
                  }}
                  style={{
                    padding: '11px 14px',
                    borderRadius: '13px',
                    textAlign: 'left',
                    fontSize: '15px',
                    fontWeight: 600,
                    color: '#0b1a33'
                  }}
                >
                  📋 复制一份到{stickerMenu.mealType}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = stickerMenu
                    setStickerMenu(null)
                    oreaActions.removeMealItem(activeDate, target.mealType, target.item.id)
                    void triggerHaptic('warning')
                    setQuickToast(`🗑️ 已删除「${target.item.name}」`)
                  }}
                  style={{
                    padding: '11px 14px',
                    borderRadius: '13px',
                    textAlign: 'left',
                    fontSize: '15px',
                    fontWeight: 600,
                    color: '#d64545',
                    background: 'rgba(214, 69, 69, 0.08)'
                  }}
                >
                  🗑️ 删除这条记录
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <DailyPlogStudio
          open={plogStudioOpen}
          onClose={() => setPlogStudioOpen(false)}
          date={selectedDate}
          groups={dayGroups}
        />

        <SharePosterModal
          open={posterOpen}
          onClose={() => setPosterOpen(false)}
          posterArgs={posterArgs}
        />

        <AiCoachSheet
          open={coachOpen}
          onClose={() => setCoachOpen(false)}
          mode="diet_insight"
          initialPrompt="请结合我今天的饮食记录评估营养缺口，并推荐下一餐吃什么"
        />

        {quickToast ? (
          <div
            role="status"
            style={{
              position: 'fixed',
              left: '50%',
              bottom: '132px',
              transform: 'translateX(-50%)',
              zIndex: 88,
              padding: '8px 15px',
              borderRadius: '999px',
              background: '#16181d',
              color: '#ffffff',
              fontSize: '12px',
              fontWeight: 700,
              boxShadow: '0 10px 24px rgba(0,0,0,0.25)',
              whiteSpace: 'nowrap',
              pointerEvents: 'none'
            }}
          >
            {quickToast}
          </div>
        ) : null}

        {/* 切换至历史日期时底部悬浮「返回至今天」胶囊按钮（对标笔记 20 & 27） */}
        {activeDate !== TODAY_DATE ? (
          <button
            type="button"
            onClick={() => {
              void triggerHaptic('light')
              oreaActions.setSelectedDate(TODAY_DATE)
            }}
            style={{
              position: 'fixed',
              left: '50%',
              bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))',
              transform: 'translateX(-50%)',
              zIndex: 42,
              height: '36px',
              padding: '0 16px',
              borderRadius: '999px',
              background: '#16181d',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 700,
              boxShadow: '0 10px 26px rgba(11, 26, 51, 0.28)'
            }}
          >
            ↩ 返回至今天
          </button>
        ) : null}

        <Tabbar active="nutrition" />
      </div>
    </>
  )
}
