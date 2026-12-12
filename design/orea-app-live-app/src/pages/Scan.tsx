import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Statusbar } from '../components'
import {
  AmbientBackdrop,
  PhotoIngredientAnchors
} from '../components/LiquidVisuals'
import { compressImageFile, recognizeMealInput, searchFoods } from '../lib/api'
import { estimateDietaryFiber } from '../lib/foodIcons'
import { triggerHaptic } from '../lib/native'
import {
  NOSH_STICKERS,
  PLOG_MOOD_TAGS,
  PLOG_STYLES,
  QUICK_REBUTTALS,
  ROAST_PERSONAS,
  generateFoodRoast,
  generateRoastCounterAsync
} from '../lib/plogRoast'
import {
  MEAL_TYPES,
  TODAY_DATE,
  computeTargets,
  makeMealItem,
  oreaActions,
  recalcItemForGrams,
  summarizeDayMeals,
  summarizeMealItems,
  useOreaStore,
  type FoodNutrient,
  type MealItem,
  type MealRoast,
  type MealType,
  type PlogStyle,
  type RoastPersona
} from '../lib/store'
import { extractImagePalette } from '../lib/visual'
import './scan.css'

function buildDefaultSampleItems(): MealItem[] {
  return [
    makeMealItem('鸡胸肉', '/assets/food-hero.png', 160, 264, 0, 49.6, 5.8, {
      id: 'sample-chicken',
      anchor: [45, 42]
    }),
    makeMealItem('西兰花', '/assets/food-hero.png', 90, 31, 5.9, 2.5, 0.4, {
      id: 'sample-broccoli',
      anchor: [68, 34]
    }),
    makeMealItem('番茄', '/assets/food-hero.png', 70, 13, 2.7, 0.6, 0.1, {
      id: 'sample-tomato',
      anchor: [27, 64]
    })
  ]
}

const ANCHOR_SLOTS: [number, number][] = [
  [45, 42],
  [68, 34],
  [27, 64],
  [62, 68],
  [32, 32]
]

function formatPlogDateStamp(dateStr: string): string {
  const parts = dateStr.split('-')
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
  const mIdx = Math.max(0, Math.min(11, Number(parts[1] || 1) - 1))
  const day = parts[2] || '01'
  return `${months[mIdx]} ${day}`
}

function NoshDoodleCornerMarks() {
  return (
    <div className="nosh-corner-marks" aria-hidden="true">
      <svg className="ncm tl" width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path d="M5 14C5.2 9.5 5.4 6.5 6 5.8C8.5 5.3 11.8 5.2 15 5.5" stroke="#2B2320" strokeWidth="4.2" strokeLinecap="round" />
      </svg>
      <svg className="ncm tr" width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path d="M9 5.5C12.2 5.2 15.5 5.3 18 5.8C18.6 6.5 18.8 9.5 19 14" stroke="#2B2320" strokeWidth="4.2" strokeLinecap="round" />
      </svg>
      <svg className="ncm bl" width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path d="M5 10C5.2 14.5 5.4 17.5 6 18.2C8.5 18.7 11.8 18.8 15 18.5" stroke="#2B2320" strokeWidth="4.2" strokeLinecap="round" />
      </svg>
      <svg className="ncm br" width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path d="M9 18.5C12.2 18.8 15.5 18.7 18 18.2C18.6 17.5 18.8 14.5 19 10" stroke="#2B2320" strokeWidth="4.2" strokeLinecap="round" />
      </svg>
      <svg className="ncm star" width="20" height="20" viewBox="0 0 24 24" fill="none">
        <path d="M12 5.4C11.9 9.8 12 14.4 11.8 18.5M6.2 8.8C9.9 11.1 14.2 13.7 17.7 15.4M17.6 8.6C14 10.9 10.1 13.4 6.4 15.6" stroke="#FF7849" strokeWidth="4.4" strokeLinecap="round" />
      </svg>
      <svg className="ncm arc" width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path d="M7 10.8C9.4 6.9 14 4.8 17.9 6.6M9.1 15.2C11.9 14.2 15.1 15.1 17.2 17.8" stroke="#5A78F0" strokeWidth="4.2" strokeLinecap="round" />
      </svg>
    </div>
  )
}

function NoshMascotFace({ score }: { score: number }) {
  const happy = score >= 8.2
  const playful = score < 7.0
  return (
    <svg className="nosh-mascot" width="32" height="32" viewBox="0 0 36 36" aria-hidden="true">
      <circle
        cx="18"
        cy="18"
        r="15"
        fill={happy ? '#FFE066' : playful ? '#FFB38A' : '#B8F2C6'}
        stroke="#2B2320"
        strokeWidth="2.4"
      />
      <circle cx="12.5" cy="15.5" r="2.1" fill="#2B2320" />
      <circle cx="23.5" cy="15.5" r="2.1" fill="#2B2320" />
      <circle cx="9.5" cy="19.5" r="2.2" fill="#FF8FA3" opacity="0.7" />
      <circle cx="26.5" cy="19.5" r="2.2" fill="#FF8FA3" opacity="0.7" />
      {happy ? (
        <path d="M12.5 21.5 Q18 27 23.5 21.5" fill="none" stroke="#2B2320" strokeWidth="2.3" strokeLinecap="round" />
      ) : playful ? (
        <path d="M13 23 Q15.5 20.5 18 23 Q20.5 25.5 23 23" fill="none" stroke="#2B2320" strokeWidth="2.2" strokeLinecap="round" />
      ) : (
        <path d="M13.5 22 Q18 25 22.5 22" fill="none" stroke="#2B2320" strokeWidth="2.2" strokeLinecap="round" />
      )}
    </svg>
  )
}

function MacroTriRing({ carbPct, fatPct, proteinPct }: { carbPct: number; fatPct: number; proteinPct: number }) {
  const r = 20
  const circ = 2 * Math.PI * r
  const cLen = (carbPct / 100) * circ
  const fLen = (fatPct / 100) * circ
  const pLen = (proteinPct / 100) * circ
  return (
    <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" style={{ transform: 'rotate(-90deg)' }}>
      <circle cx="28" cy="28" r={r} fill="none" stroke="rgba(11,26,51,0.08)" strokeWidth="9" />
      <circle
        cx="28"
        cy="28"
        r={r}
        fill="none"
        stroke="#34c77b"
        strokeWidth="9"
        strokeDasharray={`${Math.max(0, cLen - 2)} ${circ}`}
        strokeDashoffset={0}
        strokeLinecap="round"
      />
      <circle
        cx="28"
        cy="28"
        r={r}
        fill="none"
        stroke="#4a7cff"
        strokeWidth="9"
        strokeDasharray={`${Math.max(0, fLen - 2)} ${circ}`}
        strokeDashoffset={-cLen}
        strokeLinecap="round"
      />
      <circle
        cx="28"
        cy="28"
        r={r}
        fill="none"
        stroke="#f59b23"
        strokeWidth="9"
        strokeDasharray={`${Math.max(0, pLen - 2)} ${circ}`}
        strokeDashoffset={-(cLen + fLen)}
        strokeLinecap="round"
      />
    </svg>
  )
}

export default function Scan() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const selectedDate = useOreaStore((s) => s.selectedDate)
  const pendingScan = useOreaStore((s) => s.pendingScan)
  const profile = useOreaStore((s) => s.profile)
  const mealsByDate = useOreaStore((s) => s.mealsByDate)

  const initialItems = useMemo(
    () => (pendingScan && pendingScan.items.length > 0 ? pendingScan.items : buildDefaultSampleItems()),
    [pendingScan]
  )

  const [targetDate] = useState<string>(pendingScan?.date || selectedDate || TODAY_DATE)
  const [photoUrl, setPhotoUrl] = useState<string>(pendingScan?.photoDataUrl || '/assets/food-hero.png')
  const [gcsUri, setGcsUri] = useState<string | undefined>(pendingScan?.gcsUri)
  const [tintColor, setTintColor] = useState<string | undefined>(pendingScan?.tintColor)
  const [dishName, setDishName] = useState<string>(pendingScan?.dish || '香煎鸡胸肉时蔬沙拉')
  const [items, setItems] = useState<MealItem[]>(initialItems)
  const [history, setHistory] = useState<MealItem[][]>([])
  const [activeId, setActiveId] = useState<string>(initialItems[0]?.id ?? '')
  const [mealType, setMealType] = useState<MealType>(pendingScan?.mealType || '午餐')
  const [recordTime, setRecordTime] = useState<string>(() => {
    const d = new Date()
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  })
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const [aiLogOpen, setAiLogOpen] = useState(false)
  const [note, setNote] = useState<string>(pendingScan?.note || '')
  const [aiMeta, setAiMeta] = useState<string>(
    pendingScan?.model ? `${pendingScan.provider ?? 'cloud'} · ${pendingScan.model}` : 'AI 识别就绪'
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [offlineFallback, setOfflineFallback] = useState(false)

  // View mode: 'sticker' (参考图白边抠图贴纸详情) | 'plog' (Nosh 卡通 Plog 画框)
  const [heroMode, setHeroMode] = useState<'sticker' | 'plog'>('plog')
  const [awaitingCapture, setAwaitingCapture] = useState<boolean>(
    () => searchParams.get('source') === 'camera' && !pendingScan?.photoDataUrl
  )
  const [foodDesc, setFoodDesc] = useState<string>('')
  const [editingDesc, setEditingDesc] = useState(false)
  const [recalcBusy, setRecalcBusy] = useState(false)

  // Plog visual state (defaults to Nosh cartoon sticker style)
  const [plogStyle, setPlogStyle] = useState<PlogStyle>('nosh')
  const [cartoonFilter, setCartoonFilter] = useState(true)
  const [stickers, setStickers] = useState<string[]>(['✨', '🥑'])
  const [plogTags, setPlogTags] = useState<string[]>(['#干净饮食'])
  const [showAnchors, setShowAnchors] = useState(true)

  // Roast interactive state
  const [persona, setPersona] = useState<RoastPersona>('spicy')
  const [roastVariant, setRoastVariant] = useState(0)
  const [roast, setRoast] = useState<MealRoast | null>(null)
  const [roastBusy, setRoastBusy] = useState(false)
  const [roastStale, setRoastStale] = useState(false)
  const [rebuttalOpen, setRebuttalOpen] = useState(false)
  const [rebuttalDraft, setRebuttalDraft] = useState('')

  // Edit interactive panels
  const [editingDish, setEditingDish] = useState(false)
  const [customEditOpen, setCustomEditOpen] = useState(false)
  const [customName, setCustomName] = useState('')
  const [customKcal, setCustomKcal] = useState('')
  const [customCarb, setCustomCarb] = useState('')
  const [customProtein, setCustomProtein] = useState('')
  const [customFat, setCustomFat] = useState('')
  const [expandMealPicker, setExpandMealPicker] = useState(false)
  const [searchMode, setSearchMode] = useState<null | 'add' | 'replace'>(null)
  const [foodQuery, setFoodQuery] = useState('')
  const [foodHits, setFoodHits] = useState<FoodNutrient[]>([])
  const [toast, setToast] = useState('')

  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const albumInputRef = useRef<HTMLInputElement | null>(null)
  const editDockRef = useRef<HTMLDivElement | null>(null)

  const activeItem = items.find((i) => i.id === activeId) ?? items[0]
  const totals = useMemo(() => summarizeMealItems(items), [items])
  const totalGrams = useMemo(() => items.reduce((s, i) => s + i.portion_g, 0), [items])
  const totalFiberG = useMemo(
    () =>
      Math.round(
        items.reduce((s, i) => s + (i.fiber ?? estimateDietaryFiber(i.name, i.carb)), 0) * 10
      ) / 10,
    [items]
  )

  const budgetInsight = useMemo(() => {
    const targets = computeTargets(profile)
    const existing = summarizeDayMeals(mealsByDate[targetDate] ?? []).kcal
    const pct = Math.max(1, Math.round((totals.kcal / Math.max(1, targets.kcalLimit)) * 100))
    const afterTotal = existing + totals.kcal
    const remain = targets.kcalLimit - afterTotal
    return { limit: targets.kcalLimit, existing, pct, remain }
  }, [profile, mealsByDate, targetDate, totals.kcal])

  const autoDescription = useMemo(() => {
    const parts = items.map((i) => `一份${i.name}`).join('、')
    return `${parts || dishName}，预估份量为 ${totalGrams} g`
  }, [items, dishName, totalGrams])

  useEffect(() => {
    if (!editingDesc) {
      setFoodDesc(autoDescription)
    }
  }, [autoDescription, editingDesc])

  useEffect(() => {
    const src = searchParams.get('source')
    if (src === 'shared') {
      const dataUrl = sessionStorage.getItem('orea:shared-image')
      if (dataUrl) {
        sessionStorage.removeItem('orea:shared-image')
        fetch(dataUrl)
          .then((r) => r.blob())
          .then((blob) => {
            const file = new File([blob], `shared-${Date.now()}.jpg`, { type: 'image/jpeg' })
            void handleFileSelected(file)
          })
          .catch(() => {})
      }
      return
    }
    if (src === 'camera') {
      const t = window.setTimeout(() => cameraInputRef.current?.click(), 160)
      return () => window.clearTimeout(t)
    }
    if (src === 'album') {
      const t = window.setTimeout(() => albumInputRef.current?.click(), 160)
      return () => window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const macroPercents = useMemo(() => {
    const cCal = totals.carb * 4
    const pCal = totals.protein * 4
    const fCal = totals.fat * 9
    const sum = Math.max(1, cCal + pCal + fCal)
    return {
      carb: Math.round((cCal / sum) * 100),
      protein: Math.round((pCal / sum) * 100),
      fat: Math.max(0, 100 - Math.round((cCal / sum) * 100) - Math.round((pCal / sum) * 100))
    }
  }, [totals])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(''), 2000)
    return () => window.clearTimeout(t)
  }, [toast])

  useEffect(() => {
    let cancelled = false
    extractImagePalette(photoUrl).then((pal) => {
      if (!cancelled) setTintColor(pal.glowRgba)
    })
    return () => {
      cancelled = true
    }
  }, [photoUrl])

  useEffect(() => {
    if (!searchMode) return
    let cancelled = false
    searchFoods(foodQuery, 16)
      .then((res) => {
        if (!cancelled) setFoodHits(res)
      })
      .catch(() => {
        if (!cancelled) setFoodHits([])
      })
    return () => {
      cancelled = true
    }
  }, [searchMode, foodQuery])

  const runRoast = async (opts?: {
    nextPersona?: RoastPersona
    nextVariant?: number
    nextItems?: MealItem[]
    nextDish?: string
    nextMealType?: MealType
  }) => {
    const targetItems = opts?.nextItems ?? items
    const targetDish = opts?.nextDish ?? dishName
    const targetMeal = opts?.nextMealType ?? mealType
    const targetPersona = opts?.nextPersona ?? persona
    const targetVariant = opts?.nextVariant ?? roastVariant
    const targetTotals = summarizeMealItems(targetItems)

    setRoastBusy(true)
    try {
      const res = await generateFoodRoast({
        dish: targetDish,
        mealType: targetMeal,
        items: targetItems,
        totals: targetTotals,
        persona: targetPersona,
        variant: targetVariant
      })
      setRoast((prev) => ({
        ...res,
        pinned: prev ? prev.pinned : true
      }))
      setRoastStale(false)
    } finally {
      setRoastBusy(false)
    }
  }

  // Generate initial roast on mount
  useEffect(() => {
    void runRoast({ nextPersona: persona, nextVariant: 0 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sync custom editor inputs when opening or switching active item
  useEffect(() => {
    if (!customEditOpen || !activeItem) return
    setCustomName(activeItem.name)
    setCustomKcal(String(activeItem.kcal))
    setCustomCarb(String(activeItem.carb))
    setCustomProtein(String(activeItem.protein))
    setCustomFat(String(activeItem.fat))
  }, [customEditOpen, activeItem])

  const pushHistoryAndSetItems = (updater: (prev: MealItem[]) => MealItem[], markStale = true) => {
    setItems((prev) => {
      setHistory((h) => [...h.slice(-11), prev])
      return updater(prev)
    })
    if (markStale) setRoastStale(true)
  }

  const handleUndo = () => {
    if (history.length === 0) return
    void triggerHaptic('light')
    const prev = history[history.length - 1]
    setHistory((h) => h.slice(0, -1))
    setItems(prev)
    if (prev.length > 0 && !prev.some((i) => i.id === activeId)) {
      setActiveId(prev[0].id)
    }
    setRoastStale(true)
    setToast('已撤销上一步修改')
  }

  const handleFileSelected = async (file: File) => {
    setAwaitingCapture(false)
    setBusy(true)
    setError('')
    try {
      const compressed = await compressImageFile(file, 1024, 0.82)
      setPhotoUrl(compressed.dataUrl)
      const pal = await extractImagePalette(compressed.dataUrl)
      setTintColor(pal.glowRgba)

      const res = await recognizeMealInput({
        blob: compressed.blob,
        imageDataUrl: compressed.dataUrl,
        note,
        meal: mealType
      })
      setHistory([])
      setItems(res.items)
      if (res.items[0]) setActiveId(res.items[0].id)
      const nextDish = res.dish || res.items.map((x) => x.name).join(' + ')
      setDishName(nextDish)
      setGcsUri(res.gcsUri)
      setOfflineFallback(res.provider === 'local-db')
      setAiMeta(
        res.provider === 'local-db'
          ? '离线兜底（未连接到 GCloud 云端 AI）'
          : `✅ 云端识别 · ${res.provider} · ${res.model} · ${res.elapsedMs}ms`
      )
      setRebuttalOpen(false)
      void triggerHaptic('success')
      void runRoast({
        nextItems: res.items,
        nextDish,
        nextPersona: persona,
        nextVariant: 0
      })
    } catch (e) {
      setError((e as Error).message || '图片识别失败，请重试')
    } finally {
      setBusy(false)
    }
  }

  const updateActiveGrams = (grams: number, recordHistory = true) => {
    if (!activeItem) return
    const clamped = Math.max(5, Math.min(1200, Math.round(grams)))
    const apply = (prev: MealItem[]) =>
      prev.map((it) => (it.id === activeItem.id ? recalcItemForGrams(it, clamped) : it))
    if (recordHistory) {
      pushHistoryAndSetItems(apply)
    } else {
      setItems(apply)
      setRoastStale(true)
    }
  }

  const scaleAllPortions = (factor: number, label: string) => {
    void triggerHaptic('light')
    pushHistoryAndSetItems((prev) =>
      prev.map((it) => recalcItemForGrams(it, Math.max(10, Math.round(it.portion_g * factor))))
    )
    setToast(`已调整为 ${label}`)
  }

  const removeIngredient = (id: string) => {
    if (items.length <= 1) {
      setToast('至少保留 1 种食材哦')
      return
    }
    void triggerHaptic('light')
    const next = items.filter((i) => i.id !== id)
    pushHistoryAndSetItems(() => next)
    if (activeId === id && next[0]) {
      setActiveId(next[0].id)
    }
    setToast('已移除食材，可随时撤销')
  }

  const applyFoodFromDb = (food: FoodNutrient) => {
    if (searchMode === 'replace' && activeItem) {
      const k = activeItem.portion_g / 100
      pushHistoryAndSetItems((prev) =>
        prev.map((it) =>
          it.id !== activeItem.id
            ? it
            : {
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
        )
      )
      setToast(`已替换为「${food.name}」`)
    } else {
      const grams = 120
      const k = grams / 100
      const newItem = makeMealItem(
        food.name,
        photoUrl,
        grams,
        food.kcal * k,
        food.carb * k,
        food.protein * k,
        food.fat * k,
        {
          foodId: food.id,
          per100: { kcal: food.kcal, carb: food.carb, protein: food.protein, fat: food.fat },
          matched: true,
          anchor: ANCHOR_SLOTS[items.length % ANCHOR_SLOTS.length]
        }
      )
      pushHistoryAndSetItems((prev) => [...prev, newItem])
      setActiveId(newItem.id)
      setToast(`已添加「${food.name}」`)
    }
    void triggerHaptic('success')
    setSearchMode(null)
    setFoodQuery('')
  }

  const applyCustomMacroEdit = () => {
    if (!activeItem) return
    const nextName = customName.trim() || activeItem.name
    const nextKcal = Math.max(0, Math.round(Number(customKcal) || 0))
    const nextCarb = Math.max(0, Math.round((Number(customCarb) || 0) * 10) / 10)
    const nextProtein = Math.max(0, Math.round((Number(customProtein) || 0) * 10) / 10)
    const nextFat = Math.max(0, Math.round((Number(customFat) || 0) * 10) / 10)
    const factor = 100 / Math.max(1, activeItem.portion_g)

    pushHistoryAndSetItems((prev) =>
      prev.map((it) =>
        it.id !== activeItem.id
          ? it
          : {
              ...it,
              name: nextName,
              kcal: nextKcal,
              carb: nextCarb,
              protein: nextProtein,
              fat: nextFat,
              per100: {
                kcal: Math.round(nextKcal * factor),
                carb: Math.round(nextCarb * factor * 10) / 10,
                protein: Math.round(nextProtein * factor * 10) / 10,
                fat: Math.round(nextFat * factor * 10) / 10
              }
            }
      )
    )
    void triggerHaptic('success')
    setCustomEditOpen(false)
    setToast(`已更新「${nextName}」营养数值`)
  }

  const handleReEstimateFromDesc = async () => {
    const clean = foodDesc.trim()
    if (!clean) return
    setRecalcBusy(true)
    setError('')
    try {
      const res = await recognizeMealInput({
        imageDataUrl: photoUrl,
        note: clean,
        meal: mealType
      })
      if (res.items.length > 0) {
        pushHistoryAndSetItems(() => res.items)
        setActiveId(res.items[0].id)
        const nextDish = res.dish || res.items.map((x) => x.name).join(' & ')
        setDishName(nextDish)
        setAiMeta(`${res.provider} · ${res.model} · ${res.elapsedMs}ms`)
        void runRoast({ nextItems: res.items, nextDish, nextPersona: persona, nextVariant: roastVariant + 1 })
        setToast('✨ 已按新描述重新估算营养')
      }
      setEditingDesc(false)
      void triggerHaptic('success')
    } catch {
      setError('重新估算失败，请稍后重试')
    } finally {
      setRecalcBusy(false)
    }
  }

  const downloadFoodSticker = async () => {
    void triggerHaptic('light')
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
        img.onerror = () => reject(new Error('load failed'))
        img.src = photoUrl
      })
      // Outer white sticker die-cut ring with drop shadow
      ctx.save()
      ctx.shadowColor = 'rgba(11, 26, 51, 0.22)'
      ctx.shadowBlur = 24
      ctx.shadowOffsetY = 10
      ctx.fillStyle = '#FFFFFF'
      ctx.beginPath()
      ctx.arc(S / 2, S / 2, 224, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()

      // Clipped circular food image
      ctx.save()
      ctx.beginPath()
      ctx.arc(S / 2, S / 2, 204, 0, Math.PI * 2)
      ctx.clip()
      const scale = Math.max(408 / img.width, 408 / img.height)
      const dw = img.width * scale
      const dh = img.height * scale
      ctx.drawImage(img, S / 2 - dw / 2, S / 2 - dh / 2, dw, dh)
      ctx.restore()

      const a = document.createElement('a')
      a.href = canvas.toDataURL('image/png')
      a.download = `orea-sticker-${Date.now()}.png`
      a.click()
      setToast('🏷️ 食物贴纸 PNG 已下载')
    } catch {
      setToast('贴纸导出失败，请重试')
    }
  }

  const toggleMoodTag = (tag: string) => {
    void triggerHaptic('tick')
    setPlogTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev.slice(-2), tag]))
  }

  const toggleSticker = (st: string) => {
    void triggerHaptic('tick')
    setStickers((prev) => (prev.includes(st) ? prev.filter((s) => s !== st) : [...prev.slice(-2), st]))
  }

  const exportPlogImage = async () => {
    void triggerHaptic('light')
    try {
      const canvas = document.createElement('canvas')
      const W = 720
      const H = 960
      canvas.width = W
      canvas.height = H
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      // Background matching Nosh / card theme
      ctx.fillStyle = plogStyle === 'film' ? '#1c1816' : plogStyle === 'nosh' ? '#FFF8EB' : '#FFFFFF'
      ctx.fillRect(0, 0, W, H)

      // Outer cartoon border for Nosh
      if (plogStyle === 'nosh') {
        ctx.strokeStyle = '#2B2320'
        ctx.lineWidth = 10
        ctx.strokeRect(20, 20, W - 40, H - 40)
      }

      // Draw photo
      const img = new Image()
      img.crossOrigin = 'anonymous'
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject(new Error('图片加载失败'))
        img.src = photoUrl
      })

      const px = 48
      const py = 104
      const pw = W - 96
      const ph = 460
      ctx.save()
      ctx.beginPath()
      ctx.roundRect(px, py, pw, ph, 28)
      ctx.clip()
      if (cartoonFilter && plogStyle === 'nosh') {
        ctx.filter = 'contrast(1.16) saturate(1.32) brightness(1.04)'
      }
      const scale = Math.max(pw / img.width, ph / img.height)
      const dw = img.width * scale
      const dh = img.height * scale
      ctx.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh)
      ctx.restore()

      if (plogStyle === 'nosh') {
        ctx.strokeStyle = '#2B2320'
        ctx.lineWidth = 6
        ctx.beginPath()
        ctx.roundRect(px, py, pw, ph, 28)
        ctx.stroke()
      }

      // Header stamp
      ctx.fillStyle = plogStyle === 'film' ? '#F6EFE6' : '#2B2320'
      ctx.font = '700 24px system-ui, sans-serif'
      ctx.fillText(`${formatPlogDateStamp(targetDate)} · ${mealType} PLOG`, 48, 72)
      ctx.textAlign = 'right'
      ctx.fillText(`${totals.kcal} kcal`, W - 48, 72)
      ctx.textAlign = 'left'

      // Stickers on photo corners
      ctx.font = '56px system-ui, sans-serif'
      const pos: [number, number][] = [
        [W - 118, py + 76],
        [px + 22, py + ph - 26],
        [W - 118, py + ph - 26]
      ]
      stickers.forEach((st, idx) => {
        const [sx, sy] = pos[idx % pos.length]
        ctx.fillText(st, sx, sy)
      })

      // Title & macros
      ctx.fillStyle = plogStyle === 'film' ? '#F6EFE6' : '#2B2320'
      ctx.font = '800 34px system-ui, sans-serif'
      ctx.fillText(dishName.slice(0, 18), 48, 622)
      ctx.font = '600 22px system-ui, sans-serif'
      ctx.fillStyle = plogStyle === 'film' ? '#C7BFB5' : '#645A54'
      ctx.fillText(
        `碳水 ${totals.carb}g · 蛋白 ${totals.protein}g · 脂肪 ${totals.fat}g`,
        48,
        664
      )

      // Roast bubble
      if (roast?.text) {
        ctx.fillStyle = plogStyle === 'nosh' ? '#FFF1C9' : 'rgba(107,133,248,0.12)'
        ctx.beginPath()
        ctx.roundRect(48, 696, W - 96, 178, 24)
        ctx.fill()
        if (plogStyle === 'nosh') {
          ctx.strokeStyle = '#2B2320'
          ctx.lineWidth = 4
          ctx.stroke()
        }
        ctx.fillStyle = '#D94E28'
        ctx.font = '800 22px system-ui, sans-serif'
        ctx.fillText(`AI 锐评 · ${roast.score}分 ${roast.badge}`, 74, 738)
        ctx.fillStyle = '#2B2320'
        ctx.font = '600 23px system-ui, sans-serif'
        const chars = roast.text.split('')
        let line = ''
        let y = 780
        for (const ch of chars) {
          if (ctx.measureText(line + ch).width > W - 148) {
            ctx.fillText(line, 74, y)
            line = ch
            y += 34
            if (y > 856) break
          } else {
            line += ch
          }
        }
        if (line && y <= 856) ctx.fillText(line, 74, y)
      }

      // Tags footer
      ctx.fillStyle = '#5A78F0'
      ctx.font = '700 21px system-ui, sans-serif'
      ctx.fillText(plogTags.join('  '), 48, 912)

      const url = canvas.toDataURL('image/png')
      const a = document.createElement('a')
      a.href = url
      a.download = `orea-plog-${targetDate}-${Date.now()}.png`
      a.click()
      setToast('🎨 Plog 贴纸图已导出！')
    } catch {
      setToast('导出失败，请重试')
    }
  }

  const handlePersonaChange = (nextPersona: RoastPersona) => {
    void triggerHaptic('tick')
    setPersona(nextPersona)
    setRoastVariant(0)
    setRebuttalOpen(false)
    void runRoast({ nextPersona, nextVariant: 0 })
  }

  const handleNextRoast = () => {
    void triggerHaptic('light')
    const nextV = roastVariant + 1
    setRoastVariant(nextV)
    void runRoast({ nextPersona: persona, nextVariant: nextV })
  }

  const handleSubmitRebuttal = async (replyText: string) => {
    const clean = replyText.trim()
    if (!clean || !roast) return
    void triggerHaptic('success')
    setRoast((prev) => (prev ? { ...prev, userReply: clean, aiCounter: '正在组织回怼中…' } : prev))
    setRebuttalDraft('')
    setRebuttalOpen(false)
    const counter = await generateRoastCounterAsync({
      dish: dishName,
      mealType,
      items,
      userReply: clean,
      persona: roast.persona,
      totals
    })
    setRoast((prev) => (prev ? { ...prev, userReply: clean, aiCounter: counter } : prev))
  }

  const handleSave = () => {
    if (items.length === 0) return
    oreaActions.addMealRecord({
      date: targetDate,
      mealType,
      time: recordTime,
      dish: dishName.trim() || items.map((i) => i.name).join(' + '),
      items,
      photoUrl,
      gcsUri,
      tintColor,
      plogStyle,
      plogTags,
      roast: roast ?? undefined,
      note: note.trim() || dishName
    })
    void triggerHaptic('success')
    navigate(`/nutrition?date=${targetDate}`)
  }

  const handleSaveAsTemplate = () => {
    if (items.length === 0) return
    oreaActions.saveMealTemplate(dishName.trim() || items[0].name, mealType, items)
    void triggerHaptic('success')
    setMoreMenuOpen(false)
    setToast(`📌 已将「${dishName.trim() || items[0].name}」存为饮食模板`)
  }

  return (
    <>
      <div className="screen p-scan">
        <AmbientBackdrop mood="coral" customTint={tintColor} />
        <Statusbar />

        {toast ? (
          <div className="scan-toast" role="status">
            {toast}
          </div>
        ) : null}

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void handleFileSelected(f)
            e.target.value = ''
          }}
        />
        <input
          ref={albumInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void handleFileSelected(f)
            e.target.value = ''
          }}
        />

        <div className="topbar">
          <div className="nav">
            <Link className="icon-btn" to="/nutrition" aria-label="返回">
              <svg width="20" height="20" aria-hidden="true">
                <use href="/icons.svg#back"></use>
              </svg>
            </Link>
            <span className="nav-title">食物 Plog · 识图锐评</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {history.length > 0 ? (
                <button
                  type="button"
                  className="undo-pill"
                  onClick={handleUndo}
                  aria-label="撤销上一步修改"
                >
                  ↶ 撤销
                </button>
              ) : null}
              <button
                type="button"
                className="icon-btn"
                aria-label="更多操作"
                onClick={() => {
                  void triggerHaptic('tick')
                  setMoreMenuOpen((v) => !v)
                }}
              >
                ⋯
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="拍照识别"
                onClick={() => {
                  void triggerHaptic('light')
                  cameraInputRef.current?.click()
                }}
              >
                <svg width="18" height="18" aria-hidden="true">
                  <use href="/icons.svg#camera"></use>
                </svg>
              </button>
            </div>
          </div>
          {moreMenuOpen ? (
            <div
              style={{
                position: 'absolute',
                right: '16px',
                top: '54px',
                zIndex: 60,
                width: '188px',
                padding: '6px',
                borderRadius: '18px',
                background: 'var(--surface-glass-strong, #fff)',
                backdropFilter: 'blur(22px)',
                boxShadow: 'var(--fresnel-edge), var(--shadow-lg)',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px'
              }}
            >
              <button
                type="button"
                onClick={handleSaveAsTemplate}
                style={{ padding: '10px 12px', borderRadius: '12px', textAlign: 'left', fontSize: '13px', fontWeight: 600, color: 'var(--ink)' }}
              >
                📌 保存为饮食模板
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false)
                  void downloadFoodSticker()
                }}
                style={{ padding: '10px 12px', borderRadius: '12px', textAlign: 'left', fontSize: '13px', fontWeight: 600, color: 'var(--ink)' }}
              >
                📥 下载白边食物贴纸
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false)
                  void exportPlogImage()
                }}
                style={{ padding: '10px 12px', borderRadius: '12px', textAlign: 'left', fontSize: '13px', fontWeight: 600, color: 'var(--ink)' }}
              >
                🎨 导出 Plog 分享图
              </button>
            </div>
          ) : null}
        </div>

        <main className="content has-footer">
          {/* 点击「拍照识别」进入时的即时 Qwen-VL 拍照启动台 */}
          {awaitingCapture ? (
            <section className="card camera-launch-card" aria-label="Qwen AI 拍照识图">
              <div className="camera-launch-ic">📷</div>
              <b>Qwen AI 拍照识图算热量</b>
              <p>拍摄餐盘或从相册选择照片，通义千问 Qwen-VL 自动拆解食材、克数与热量，并生成 Nosh 手绘 Plog 与 AI 锐评。</p>
              <div className="camera-launch-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    void triggerHaptic('light')
                    cameraInputRef.current?.click()
                  }}
                >
                  📷 立刻拍照识别
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    void triggerHaptic('light')
                    albumInputRef.current?.click()
                  }}
                >
                  🖼️ 相册选图
                </button>
              </div>
              <button
                type="button"
                className="camera-skip-btn"
                onClick={() => setAwaitingCapture(false)}
              >
                先看示例 Plog ›
              </button>
            </section>
          ) : null}

          {/* 视图切换：贴纸详情（参考图默认） vs Nosh Plog 卡片 */}
          <div className="scan-mode-bar">
            <div className="segmented scan-mode-seg" role="tablist" aria-label="视图模式">
              <a
                href="#"
                aria-current={heroMode === 'sticker' ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  void triggerHaptic('tick')
                  setHeroMode('sticker')
                }}
              >
                🏷️ 贴纸详情
              </a>
              <a
                href="#"
                aria-current={heroMode === 'plog' ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  void triggerHaptic('tick')
                  setHeroMode('plog')
                }}
              >
                🎨 Nosh Plog
              </a>
            </div>
            <button
              type="button"
              className="scan-dl-btn"
              onClick={() => void (heroMode === 'sticker' ? downloadFoodSticker() : exportPlogImage())}
            >
              {heroMode === 'sticker' ? '下载贴纸' : '导出 Plog'}
            </button>
          </div>

          {heroMode === 'sticker' ? (
            /* 1A. 参考图同款：居中白边食物抠图贴纸 + 粗体菜品标题 */
            <section className="sticker-hero" aria-label="食物贴纸预览">
              <div className="sticker-cutout-wrap">
                <div className="sticker-cutout">
                  <img src={photoUrl} alt={dishName} />
                </div>
                <button
                  type="button"
                  className="sticker-swap-btn"
                  onClick={() => {
                    void triggerHaptic('light')
                    albumInputRef.current?.click()
                  }}
                >
                  换图
                </button>
              </div>
              <div className="sticker-title-row">
                <h2 className="sticker-dish-title">{dishName}</h2>
                <button
                  type="button"
                  className="sticker-edit-ic"
                  aria-label="编辑菜品名称"
                  onClick={() => {
                    void triggerHaptic('tick')
                    setEditingDish((v) => !v)
                  }}
                >
                  ✎
                </button>
              </div>
              {editingDish ? (
                <input
                  className="plog-title-input"
                  style={{ width: '100%' }}
                  value={dishName}
                  onChange={(e) => setDishName(e.target.value)}
                  onBlur={() => setEditingDish(false)}
                  placeholder="输入食物名称…"
                  autoFocus
                />
              ) : null}
            </section>
          ) : (
            /* 1B. 食物 Plog 卡通/杂志画框卡片 */
            <>
              <section className={`plog-card is-${plogStyle}`} aria-label="食物 Plog 预览">
                {plogStyle === 'nosh' ? <span className="nosh-tape" aria-hidden="true" /> : null}
                <div className="plog-head">
                  <span className="plog-stamp num">
                    {formatPlogDateStamp(targetDate)} · {mealType} PLOG
                  </span>
                  <div className="plog-head-actions">
                    {plogStyle === 'nosh' ? (
                      <button
                        type="button"
                        className={`plog-mini-btn${cartoonFilter ? ' is-on' : ''}`}
                        onClick={() => {
                          void triggerHaptic('tick')
                          setCartoonFilter((v) => !v)
                        }}
                      >
                        {cartoonFilter ? '🎨 卡通滤镜' : '原图质感'}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={`plog-mini-btn${showAnchors ? ' is-on' : ''}`}
                      onClick={() => {
                        void triggerHaptic('tick')
                        setShowAnchors((v) => !v)
                      }}
                    >
                      {showAnchors ? '隐藏锚点' : '锚点'}
                    </button>
                    <span className="plog-kcal-pill num">{totals.kcal} kcal</span>
                  </div>
                </div>

                <div className={`shot${plogStyle === 'nosh' && cartoonFilter ? ' is-cartoon' : ''}`}>
                  <img src={photoUrl} alt={dishName} />
                  {plogStyle === 'nosh' ? <NoshDoodleCornerMarks /> : null}
                  {busy ? (
                    <div className="qwen-scan-overlay" role="status">
                      <span className="qwen-scan-line" />
                      <b>✨ Qwen-VL 正在识别食材与热量…</b>
                    </div>
                  ) : null}
                  {plogStyle === 'nosh' && stickers.length > 0 ? (
                    <div className="nosh-stickers-layer" aria-hidden="true">
                      {stickers.map((st, idx) => (
                        <span key={`${st}-${idx}`} className={`nosh-sticker-item pos-${idx % 3}`}>
                          {st}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {showAnchors ? (
                    <PhotoIngredientAnchors
                      items={items}
                      activeId={activeItem?.id}
                      onSelect={(id) => {
                        void triggerHaptic('tick')
                        setActiveId(id)
                        editDockRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
                      }}
                    />
                  ) : null}
                  <span className="shot-badge">
                    <svg aria-hidden="true">
                      <use href="/icons.svg#spark"></use>
                    </svg>
                    {busy ? 'AI 正在识别食材…' : `AI 识图 · ${items.length} 种食材`}
                  </span>
                  <button
                    type="button"
                    className="shot-tag"
                    onClick={() => {
                      void triggerHaptic('light')
                      albumInputRef.current?.click()
                    }}
                  >
                    相册换图
                  </button>
                </div>

                <div className="plog-body">
                  <div className="plog-title-row">
                    <button
                      type="button"
                      className="plog-title-btn"
                      onClick={() => {
                        void triggerHaptic('tick')
                        setEditingDish((v) => !v)
                      }}
                    >
                      <span>{dishName}</span>
                      <small>✎</small>
                    </button>
                    {roast ? (
                      <span className="plog-score-tag num">
                        {roast.score}分 · {roast.badge}
                      </span>
                    ) : null}
                  </div>

                  {editingDish ? (
                    <input
                      className="plog-title-input"
                      value={dishName}
                      onChange={(e) => setDishName(e.target.value)}
                      onBlur={() => setEditingDish(false)}
                      placeholder="给这张食物 Plog 起个标题…"
                      autoFocus
                    />
                  ) : null}

                  <div className="plog-macro-bar" aria-label="碳蛋脂比例">
                    <i className="is-carb" style={{ width: `${macroPercents.carb}%` }} />
                    <i className="is-pro" style={{ width: `${macroPercents.protein}%` }} />
                    <i className="is-fat" style={{ width: `${macroPercents.fat}%` }} />
                  </div>
                  <div className="plog-macro-legend num">
                    <span>碳水 {totals.carb}g ({macroPercents.carb}%)</span>
                    <span>蛋白 {totals.protein}g ({macroPercents.protein}%)</span>
                    <span>脂肪 {totals.fat}g ({macroPercents.fat}%)</span>
                  </div>

                  {roast && roast.pinned ? (
                    <div className="plog-roast-stamp">
                      <div className="plog-roast-stamp-row">
                        {plogStyle === 'nosh' ? <NoshMascotFace score={roast.score} /> : null}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <span className="plog-roast-mark">
                            {ROAST_PERSONAS.find((p) => p.id === roast.persona)?.emoji} AI 锐评
                          </span>
                          <p>“{roast.text}”</p>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {plogTags.length > 0 ? (
                    <div className="plog-tags-row">
                      {plogTags.map((tag) => (
                        <span key={tag} className="plog-tag-chip">
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </section>

              <div className="plog-toolbar">
                <div className="plog-style-pills" role="tablist" aria-label="Plog 画风">
                  {PLOG_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      role="tab"
                      aria-selected={plogStyle === st.id}
                      className={`plog-style-pill${plogStyle === st.id ? ' is-active' : ''}`}
                      onClick={() => {
                        void triggerHaptic('tick')
                        setPlogStyle(st.id)
                      }}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
                {plogStyle === 'nosh' ? (
                  <div className="plog-mood-scroll" aria-label="选择 Nosh 卡通贴纸">
                    <span className="nosh-bar-label">贴纸</span>
                    {NOSH_STICKERS.map((st) => {
                      const active = stickers.includes(st)
                      return (
                        <button
                          key={st}
                          type="button"
                          className={`plog-sticker-pill${active ? ' is-active' : ''}`}
                          onClick={() => toggleSticker(st)}
                        >
                          {st}
                        </button>
                      )
                    })}
                  </div>
                ) : null}
                <div className="plog-mood-scroll" aria-label="添加 Plog 标签">
                  {PLOG_MOOD_TAGS.map((tag) => {
                    const active = plogTags.includes(tag)
                    return (
                      <button
                        key={tag}
                        type="button"
                        className={`plog-mood-pill${active ? ' is-active' : ''}`}
                        onClick={() => toggleMoodTag(tag)}
                      >
                        {tag}
                      </button>
                    )
                  })}
                </div>
              </div>
            </>
          )}

          {/* 2. 膳食结构卡片（严格对标实机图：左大 kcal + 右三色环 + 下三列碳/脂/蛋） */}
          <section className="card macro-struct-card" aria-label="膳食结构">
            <div className="macro-struct-head">
              <span>膳食结构</span>
              <button
                type="button"
                className="macro-meal-pill"
                onClick={() => {
                  void triggerHaptic('tick')
                  setExpandMealPicker((v) => !v)
                }}
              >
                {mealType} ›
              </button>
            </div>
            <div className="macro-struct-main">
              <div>
                <div className="macro-big-kcal num">
                  <strong>{totals.kcal}</strong>
                  <span>kcal</span>
                </div>
                <div className="macro-sub-label">食物热量 · 合计 {totalGrams} g</div>
              </div>
              <MacroTriRing
                carbPct={macroPercents.carb}
                fatPct={macroPercents.fat}
                proteinPct={macroPercents.protein}
              />
            </div>
            <div className="macro-struct-cols num">
              <div>
                <span className="m-k is-carb">碳水 {macroPercents.carb}%</span>
                <b className="m-v">{totals.carb} g</b>
              </div>
              <div>
                <span className="m-k is-fat">脂肪 {macroPercents.fat}%</span>
                <b className="m-v">{totals.fat} g</b>
              </div>
              <div>
                <span className="m-k is-pro">蛋白质 {macroPercents.protein}%</span>
                <b className="m-v">{totals.protein} g</b>
              </div>
            </div>
            {/* 今日预算即时决策提醒（对标笔记 01/13/19/24） */}
            <div
              style={{
                padding: '9px 12px',
                borderRadius: '12px',
                background:
                  budgetInsight.remain < 0
                    ? 'rgba(244, 83, 62, 0.10)'
                    : 'rgba(52, 199, 123, 0.11)',
                color: budgetInsight.remain < 0 ? 'var(--c-alert-deep)' : 'var(--c-ok-deep)',
                fontSize: '12px',
                fontWeight: 600,
                lineHeight: 1.5
              }}
            >
              {budgetInsight.remain >= 0
                ? `今日已摄入 ${budgetInsight.existing} kcal，这顿约占今日预算 ${budgetInsight.pct}%（膳食纤维约 ${totalFiberG}g），吃完还剩 ${budgetInsight.remain} kcal，在计划内 😊`
                : `今日已摄入 ${budgetInsight.existing} kcal，这顿占预算 ${budgetInsight.pct}%（膳食纤维约 ${totalFiberG}g），记录后将超出今日上限 ${Math.abs(budgetInsight.remain)} kcal，可适当调小份量或下一餐清淡平衡`}
            </div>
          </section>

          {/* 3. 食物描述（柔光高光卡片：点击修改一句话，一键重新估算） */}
          <section className={`card desc-glow-card${editingDesc ? ' is-editing' : ''}`} aria-label="食物描述">
            <div
              className="desc-glow-head"
              role="button"
              tabIndex={0}
              onClick={() => {
                void triggerHaptic('tick')
                setEditingDesc((v) => !v)
              }}
              onKeyDown={(e) => e.key === 'Enter' && setEditingDesc((v) => !v)}
            >
              <span>食物描述</span>
              <span className="desc-glow-hint">{editingDesc ? '收起' : '点此微调重算 ›'}</span>
            </div>
            {editingDesc ? (
              <div className="desc-edit-body">
                <textarea
                  value={foodDesc}
                  onChange={(e) => setFoodDesc(e.target.value)}
                  placeholder="例如：一碗紫菜蛋花汤、一份炒豆角和一份卤味凤爪，预估份量为 350 g"
                  rows={3}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ height: '38px', fontSize: 'var(--fs-13)' }}
                  disabled={recalcBusy}
                  onClick={() => void handleReEstimateFromDesc()}
                >
                  {recalcBusy ? '正在重新估算…' : '✨ 按新描述重新估算热量'}
                </button>
              </div>
            ) : (
              <p
                className="desc-glow-text"
                onClick={() => {
                  void triggerHaptic('tick')
                  setEditingDesc(true)
                }}
              >
                {foodDesc}
              </p>
            )}
          </section>

          {offlineFallback ? (
            <Link
              to="/me"
              className="card"
              style={{
                padding: '11px 14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                background: 'rgba(248, 168, 72, 0.14)',
                border: '1px solid rgba(248, 168, 72, 0.35)',
                color: 'var(--ink)',
                fontSize: 'var(--fs-12)',
                fontWeight: 600,
                textDecoration: 'none'
              }}
            >
              <span>⚠️ 未连上 GCloud 云端 AI 服务器，当前为离线兜底结果。点此配置云端地址</span>
              <span style={{ color: 'var(--primary-deep)', flex: '0 0 auto' }}>去配置 ›</span>
            </Link>
          ) : null}

          {error ? (
            <p style={{ margin: 0, fontSize: 'var(--fs-12)', color: 'var(--c-alert-deep)' }}>{error}</p>
          ) : null}

          {/* 2. AI 锐评互动模块 */}
          <section className="card roast-card" aria-label="AI 食物锐评">
            <div className="roast-head">
              <div className="roast-title-wrap">
                <span className="roast-dot" aria-hidden="true" />
                <b>AI 食物锐评</b>
                {roast ? (
                  <span className="roast-badge">{roast.badge} · {roast.score}/10</span>
                ) : null}
              </div>
              <button
                type="button"
                className="roast-refresh"
                disabled={roastBusy}
                onClick={handleNextRoast}
              >
                {roastBusy ? '生成中…' : '↻ 换一条'}
              </button>
            </div>

            <div className="roast-personas" role="tablist" aria-label="锐评风格">
              {ROAST_PERSONAS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={persona === p.id}
                  className={`roast-persona${persona === p.id ? ' is-active' : ''}`}
                  onClick={() => handlePersonaChange(p.id)}
                >
                  <span>{p.emoji} {p.label}</span>
                  <small>{p.sub}</small>
                </button>
              ))}
            </div>

            {roastStale ? (
              <button
                type="button"
                className="roast-stale-banner"
                onClick={() => {
                  void triggerHaptic('light')
                  void runRoast({ nextPersona: persona, nextVariant: roastVariant + 1 })
                }}
              >
                <span>✨ 你刚修改了食材/份量，点击让 AI 按新热量重新锐评</span>
                <b>重新锐评 ›</b>
              </button>
            ) : null}

            <div className="roast-bubble">
              <p className="roast-text">
                {roastBusy ? '正在盯着你的餐盘组织措辞…' : roast?.text}
              </p>
              {roast?.tip ? <p className="roast-tip">💡 {roast.tip}</p> : null}
            </div>

            {/* 用户回怼 + AI 二次反击气泡 */}
            {roast?.userReply ? (
              <div className="roast-dialog">
                <div className="roast-user-msg">
                  <span>我辩解：</span>
                  {roast.userReply}
                </div>
                {roast.aiCounter ? (
                  <div className="roast-ai-counter">
                    <b>AI 回怼：</b>
                    {roast.aiCounter}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="roast-actions">
              <button
                type="button"
                className={`roast-act-btn${roast?.reaction === 'like' ? ' is-active' : ''}`}
                onClick={() => {
                  void triggerHaptic('tick')
                  setRoast((prev) =>
                    prev ? { ...prev, reaction: prev.reaction === 'like' ? undefined : 'like' } : prev
                  )
                }}
              >
                👍 戳心了
              </button>
              <button
                type="button"
                className={`roast-act-btn${rebuttalOpen ? ' is-active' : ''}`}
                onClick={() => {
                  void triggerHaptic('light')
                  setRebuttalOpen((v) => !v)
                }}
              >
                💬 回怼一下
              </button>
              <button
                type="button"
                className={`roast-act-btn${roast?.pinned ? ' is-active' : ''}`}
                onClick={() => {
                  void triggerHaptic('tick')
                  setRoast((prev) => (prev ? { ...prev, pinned: !prev.pinned } : prev))
                }}
              >
                📌 {roast?.pinned ? '已印在 Plog' : '印到 Plog'}
              </button>
            </div>

            {rebuttalOpen ? (
              <div className="roast-rebuttal-box">
                <div className="roast-quick-chips">
                  {QUICK_REBUTTALS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="chip"
                      onClick={() => handleSubmitRebuttal(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
                <div className="roast-rebuttal-input-row">
                  <input
                    value={rebuttalDraft}
                    onChange={(e) => setRebuttalDraft(e.target.value)}
                    placeholder="或者自己辩解一句，比如：酱我都刮掉了…"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSubmitRebuttal(rebuttalDraft)
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!rebuttalDraft.trim()}
                    onClick={() => handleSubmitRebuttal(rebuttalDraft)}
                  >
                    发送
                  </button>
                </div>
              </div>
            ) : null}
          </section>

          {/* 3. 识别结果修改台（点选胶囊 + 步进/滑块 + 整餐倍率 + 换食材 + 手动改数值） */}
          <section ref={editDockRef} className="card edit-dock" aria-label="修改识别结果">
            <div className="edit-dock-head">
              <div>
                <b>食材识别与纠错</b>
                <small className="num">共 {items.length} 项 · {totalGrams} g</small>
              </div>
              <div className="scale-pills" aria-label="整餐份量缩放">
                <button type="button" onClick={() => scaleAllPortions(0.5, '0.5x 半份')}>
                  0.5x 半份
                </button>
                <button type="button" onClick={() => scaleAllPortions(1.5, '1.5x 加量')}>
                  1.5x 加量
                </button>
              </div>
            </div>

            {/* 食材胶囊栏 */}
            <div className="chips edit-chips" aria-label="识别到的食材">
              {items.map((it) => {
                const isAct = activeItem?.id === it.id
                return (
                  <div
                    key={it.id}
                    className={`chip edit-chip${isAct ? ' is-active' : ''}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      void triggerHaptic('tick')
                      setActiveId(it.id)
                      setCustomEditOpen(false)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        setActiveId(it.id)
                        setCustomEditOpen(false)
                      }
                    }}
                  >
                    <span>{it.name}</span>
                    <span className="num edit-chip-g">{it.portion_g}g</span>
                    {items.length > 1 ? (
                      <button
                        type="button"
                        className="edit-chip-del"
                        aria-label={`移除${it.name}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          removeIngredient(it.id)
                        }}
                      >
                        ✕
                      </button>
                    ) : null}
                  </div>
                )
              })}
              <button
                type="button"
                className="chip edit-chip-add"
                onClick={() => {
                  void triggerHaptic('light')
                  setFoodQuery('')
                  setSearchMode(searchMode === 'add' ? null : 'add')
                }}
              >
                ＋ 漏识别？补加
              </button>
            </div>

            {/* 当前选中食材的精细修改面板 */}
            {activeItem ? (
              <div className="active-editor">
                <div className="active-editor-top">
                  <div>
                    <b className="active-food-name">{activeItem.name}</b>
                    <span className="active-food-macro num">
                      碳 {activeItem.carb}g · 蛋 {activeItem.protein}g · 脂 {activeItem.fat}g
                    </span>
                  </div>
                  <div className="active-food-kcal num">
                    <b>{activeItem.kcal}</b>
                    <span>kcal</span>
                  </div>
                </div>

                {/* 快捷加减步进器 */}
                <div className="gram-steppers">
                  {[-50, -10, 10, 50].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      className="gram-step-btn num"
                      onClick={() => {
                        void triggerHaptic('tick')
                        updateActiveGrams(activeItem.portion_g + delta)
                      }}
                    >
                      {delta > 0 ? `+${delta}g` : `${delta}g`}
                    </button>
                  ))}
                  <span className="gram-current num">{activeItem.portion_g} g</span>
                </div>

                <input
                  type="range"
                  min={10}
                  max={600}
                  step={5}
                  value={Math.min(600, activeItem.portion_g)}
                  onChange={(e) => updateActiveGrams(Number(e.target.value), false)}
                  style={{ width: '100%', accentColor: 'var(--primary)' }}
                />

                <div className="active-quick-actions">
                  {[50, 100, 160, 220, 300].map((g) => (
                    <button
                      key={g}
                      type="button"
                      className={`chip mini-chip${activeItem.portion_g === g ? ' is-on' : ''}`}
                      onClick={() => {
                        void triggerHaptic('tick')
                        updateActiveGrams(g)
                      }}
                    >
                      {g}g
                    </button>
                  ))}
                </div>

                <div className="active-fix-row">
                  <button
                    type="button"
                    className="btn btn-soft"
                    onClick={() => {
                      void triggerHaptic('light')
                      setFoodQuery(activeItem.name)
                      setSearchMode(searchMode === 'replace' ? null : 'replace')
                      setCustomEditOpen(false)
                    }}
                  >
                    🔄 识别错了？换食材
                  </button>
                  <button
                    type="button"
                    className="btn btn-soft"
                    onClick={() => {
                      void triggerHaptic('light')
                      setSearchMode(null)
                      setCustomEditOpen((v) => !v)
                    }}
                  >
                    ✏️ {customEditOpen ? '收起手调' : '手改名称/热量'}
                  </button>
                </div>

                {customEditOpen ? (
                  <div className="custom-macro-box">
                    <label>
                      <span>食材名称</span>
                      <input
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        placeholder="输入真实食材名称"
                      />
                    </label>
                    <div className="custom-macro-grid">
                      <label>
                        <span>热量 (kcal)</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          value={customKcal}
                          onChange={(e) => setCustomKcal(e.target.value)}
                        />
                      </label>
                      <label>
                        <span>碳水 (g)</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          value={customCarb}
                          onChange={(e) => setCustomCarb(e.target.value)}
                        />
                      </label>
                      <label>
                        <span>蛋白 (g)</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          value={customProtein}
                          onChange={(e) => setCustomProtein(e.target.value)}
                        />
                      </label>
                      <label>
                        <span>脂肪 (g)</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          value={customFat}
                          onChange={(e) => setCustomFat(e.target.value)}
                        />
                      </label>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ height: '38px', fontSize: 'var(--fs-13)' }}
                      onClick={applyCustomMacroEdit}
                    >
                      应用手动修改
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* 1,780 条营养库实时搜索抽屉（添加或替换食材） */}
            {searchMode ? (
              <div className="db-search-box">
                <div className="db-search-head">
                  <b>
                    {searchMode === 'replace' && activeItem
                      ? `替换「${activeItem.name}」（1,780 营养库）`
                      : '补加食材（1,780 营养库）'}
                  </b>
                  <button type="button" onClick={() => setSearchMode(null)}>
                    收起
                  </button>
                </div>
                <input
                  type="search"
                  value={foodQuery}
                  onChange={(e) => setFoodQuery(e.target.value)}
                  placeholder="输入食材名称，如 米饭、牛肉、牛油果、鸡蛋…"
                  autoFocus
                />
                <div className="db-search-list">
                  {foodHits.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className="db-search-item"
                      onClick={() => applyFoodFromDb(f)}
                    >
                      <span>
                        <b>{f.name}</b>
                        <small>
                          碳 {f.carb} · 蛋 {f.protein} · 脂 {f.fat}g
                        </small>
                      </span>
                      <span className="num db-kcal">{f.kcal} kcal</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          {/* 5. 记录时间、餐别、AI 分析日志与备注 */}
          <section className="card detail">
            <div className="dr">
              <span className="dr-k">记录时间</span>
              <input
                type="time"
                value={recordTime}
                onChange={(e) => setRecordTime(e.target.value)}
                style={{
                  border: 0,
                  background: 'var(--surface-2)',
                  color: 'var(--ink)',
                  fontSize: 'var(--fs-14, 14px)',
                  fontWeight: 700,
                  padding: '4px 10px',
                  borderRadius: '10px',
                  fontFamily: 'var(--font-num)'
                }}
              />
            </div>

            <div
              className="dr"
              role="button"
              tabIndex={0}
              style={{ cursor: 'pointer' }}
              onClick={() => {
                void triggerHaptic('tick')
                setExpandMealPicker((v) => !v)
              }}
              onKeyDown={(e) => e.key === 'Enter' && setExpandMealPicker((v) => !v)}
            >
              <span className="dr-k">餐别</span>
              <span className="dr-v">
                {mealType}
                <svg aria-hidden="true">
                  <use href="/icons.svg#chev"></use>
                </svg>
              </span>
            </div>

            <div
              className="dr"
              role="button"
              tabIndex={0}
              style={{ cursor: 'pointer' }}
              onClick={() => {
                void triggerHaptic('tick')
                setAiLogOpen((v) => !v)
              }}
              onKeyDown={(e) => e.key === 'Enter' && setAiLogOpen((v) => !v)}
            >
              <span className="dr-k">AI 分析日志</span>
              <span className="dr-v" style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                {aiLogOpen ? '收起' : '查看识别依据'}
                <svg aria-hidden="true">
                  <use href="/icons.svg#chev"></use>
                </svg>
              </span>
            </div>

            {aiLogOpen ? (
              <div
                style={{
                  padding: '8px 0 12px',
                  borderTop: '1px dashed var(--line)',
                  fontSize: 'var(--fs-12)',
                  lineHeight: 1.6,
                  color: 'var(--muted)'
                }}
              >
                <p style={{ margin: '0 0 6px', color: 'var(--ink)' }}>
                  识别引擎：{aiMeta}
                </p>
                <p style={{ margin: 0 }}>
                  分析拆解：{items.map((i) => `${i.name} ${i.portion_g}g (${i.kcal} kcal)`).join('、')}。合计 {totalGrams}g / {totals.kcal} kcal（碳 {totals.carb}g · 蛋 {totals.protein}g · 脂 {totals.fat}g）。
                </p>
              </div>
            ) : null}

            {expandMealPicker ? (
              <div
                style={{
                  padding: '8px 0 12px',
                  display: 'flex',
                  gap: '8px',
                  borderTop: '1px dashed var(--line)'
                }}
              >
                {MEAL_TYPES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="chip"
                    onClick={() => {
                      void triggerHaptic('tick')
                      setMealType(m)
                      setExpandMealPicker(false)
                      setRoastStale(true)
                    }}
                    style={
                      mealType === m
                        ? { flex: 1, justifyContent: 'center', background: 'var(--ink)', color: 'var(--surface)' }
                        : { flex: 1, justifyContent: 'center' }
                    }
                  >
                    {m}
                  </button>
                ))}
              </div>
            ) : null}

            <textarea
              className="note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="写一句关于这顿 Plog 的小感受或打卡备注…"
            ></textarea>
          </section>

          <p className="hint">
            <svg aria-hidden="true">
              <use href="/icons.svg#info"></use>
            </svg>
            <span>
              点击照片锚点或食材胶囊均可直接修改克数、换食材或手调数值，修改后可一键让 AI 重新锐评（{aiMeta}）。
            </span>
          </p>
        </main>

        <div className="screen-footer">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              void triggerHaptic('light')
              cameraInputRef.current?.click()
            }}
          >
            <svg width="17" height="17" aria-hidden="true">
              <use href="/icons.svg#camera"></use>
            </svg>
            重拍 Plog
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={handleSave}>
            保存 Plog 到{mealType}
          </button>
        </div>
      </div>
    </>
  )
}
