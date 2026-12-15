import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Camera,
  Check,
  ChevronLeft,
  ImagePlus,
  Loader2,
  Minus,
  Plus,
  Search,
  Trash2
} from 'lucide-react'
import { Statusbar } from '../components'
import { AmbientBackdrop } from '../components/LiquidVisuals'
import { AnimatedNumber, MotionCard, VELAFIT_SPRING, SegmentedControl, ToastPill } from '../components/MotionUI'
import { compressImageFile, recognizeMealInput, searchFoods } from '../lib/api'
import { triggerHaptic } from '../lib/native'
import {
  MEAL_TYPES,
  TODAY_DATE,
  makeMealItem,
  velafitActions,
  recalcItemForGrams,
  summarizeMealItems,
  useVelaFitStore,
  type FoodNutrient,
  type MealItem,
  type MealType
} from '../lib/store'
import './scan.css'

export default function Scan() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const store = useVelaFitStore()
  const activeDate = store.selectedDate || TODAY_DATE

  const initialMeal = (MEAL_TYPES.includes(params.get('meal') as MealType)
    ? (params.get('meal') as MealType)
    : '午餐') as MealType

  const [mealType, setMealType] = useState<MealType>(initialMeal)
  const [photo, setPhoto] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [items, setItems] = useState<MealItem[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')

  // Inline quick food search
  const [searchOpen, setSearchOpen] = useState(false)
  const [foodQuery, setFoodQuery] = useState('')
  const [foodHits, setFoodHits] = useState<FoodNutrient[]>([])

  const cameraRef = useRef<HTMLInputElement | null>(null)
  const albumRef = useRef<HTMLInputElement | null>(null)

  const totals = useMemo(() => summarizeMealItems(items), [items])

  // Auto-handle shared image from Android intent if present
  useEffect(() => {
    if (params.get('source') === 'shared') {
      try {
        const shared = sessionStorage.getItem('velafit:shared-image')
        if (shared) {
          sessionStorage.removeItem('velafit:shared-image')
          setPhoto(shared)
          void runRecognize(shared, undefined, '')
        }
      } catch {
        // ignore storage errors
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Debounced food search
  useEffect(() => {
    if (!searchOpen) return
    const q = foodQuery.trim()
    if (!q) {
      setFoodHits([])
      return
    }
    let alive = true
    const t = window.setTimeout(async () => {
      try {
        const hits = await searchFoods(q, 8)
        if (alive) setFoodHits(hits)
      } catch {
        if (alive) setFoodHits([])
      }
    }, 180)
    return () => {
      alive = false
      window.clearTimeout(t)
    }
  }, [foodQuery, searchOpen])

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(''), 2200)
  }

  const runRecognize = async (dataUrl?: string | null, blob?: Blob, textNote?: string) => {
    setBusy(true)
    setError('')
    try {
      const res = await recognizeMealInput({
        imageDataUrl: dataUrl ?? undefined,
        blob,
        note: textNote ?? note,
        meal: mealType
      })
      if (res.items && res.items.length > 0) {
        setItems(res.items)
        void triggerHaptic('success')
      } else {
        setError('未识别出明确食物，请补充文字描述或手动添加食材。')
      }
    } catch (e) {
      setError((e as Error).message || '识别失败，请检查网络或重试')
    } finally {
      setBusy(false)
    }
  }

  const handleFile = async (file?: File) => {
    if (!file) return
    try {
      const { dataUrl, blob } = await compressImageFile(file)
      setPhoto(dataUrl)
      void triggerHaptic('light')
      await runRecognize(dataUrl, blob, note)
    } catch {
      setError('图片读取失败，请重新选择')
    }
  }

  const adjustGrams = (idx: number, delta: number) => {
    void triggerHaptic('tick')
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it
        const nextG = Math.max(10, Math.min(2000, Math.round(it.portion_g + delta)))
        return recalcItemForGrams(it, nextG)
      })
    )
  }

  const removeItem = (idx: number) => {
    void triggerHaptic('tick')
    setItems((prev) => prev.filter((_, i) => i !== idx))
  }

  const addFromFoodBank = (food: FoodNutrient) => {
    void triggerHaptic('light')
    const g = 100
    const next = makeMealItem(
      food.name,
      photo ?? '/assets/studio-nutrition.jpg',
      g,
      Math.round(food.kcal),
      Math.round(food.carb * 10) / 10,
      Math.round(food.protein * 10) / 10,
      Math.round(food.fat * 10) / 10,
      { foodId: food.id, matched: true }
    )
    setItems((prev) => [...prev, next])
    setFoodQuery('')
    setFoodHits([])
    setSearchOpen(false)
  }

  const handleSave = () => {
    if (items.length === 0) {
      showToast('请先拍照或添加至少一项食物')
      return
    }
    const now = new Date()
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    velafitActions.addMealRecord({
      date: activeDate,
      mealType,
      time: timeStr,
      items,
      photoUrl: photo ?? undefined,
      note: note.trim() || undefined
    })
    void triggerHaptic('success')
    navigate(`/nutrition?date=${activeDate}`)
  }

  return (
    <div className="screen p-scan">
      <AmbientBackdrop mood="mint" />
      <Statusbar />
      <ToastPill message={toast} />

      <div className="topbar">
        <div className="topbar-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="dot-btn"
              aria-label="返回"
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/nutrition'))}
            >
              <ChevronLeft size={20} strokeWidth={2.2} />
            </button>
            <h1 className="page-title">拍照识别</h1>
          </div>
          <SegmentedControl
            ariaLabel="餐次选择"
            layoutId="scan-meal-pill"
            value={mealType}
            options={MEAL_TYPES.map((m) => ({ value: m, label: m }))}
            onChange={(m) => {
              void triggerHaptic('tick')
              setMealType(m)
            }}
          />
        </div>
      </div>

      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={(e) => {
          void handleFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <input
        ref={albumRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          void handleFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />

      <main className="content has-footer" style={{ gap: 14 }}>
        {/* 极简拍照 / 选图主卡片 */}
        <MotionCard delay={0.02} style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {photo ? (
            <div style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', background: 'var(--surface-2)' }}>
              <img
                src={photo}
                alt="待识别餐食"
                style={{ width: '100%', height: 210, objectFit: 'cover', display: 'block' }}
              />
              {busy ? (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'rgba(15, 23, 42, 0.48)',
                    backdropFilter: 'blur(4px)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    color: '#fff',
                    fontSize: 13,
                    fontWeight: 600
                  }}
                >
                  <Loader2 size={24} className="spin" />
                  正在识别食材并查库核算热量…
                </div>
              ) : (
                <div style={{ position: 'absolute', right: 10, bottom: 10, display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="chip"
                    style={{ background: 'rgba(15,23,42,0.72)', color: '#fff', border: 'none' }}
                    onClick={() => cameraRef.current?.click()}
                  >
                    <Camera size={13} /> 重拍
                  </button>
                  <button
                    type="button"
                    className="chip"
                    style={{ background: 'rgba(15,23,42,0.72)', color: '#fff', border: 'none' }}
                    onClick={() => albumRef.current?.click()}
                  >
                    <ImagePlus size={13} /> 换图
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: 12,
                padding: '18px 10px 8px'
              }}
            >
              <img
                src="/assets/studio-nutrition.jpg"
                alt="餐食识别"
                style={{ width: 84, height: 84, borderRadius: 20, objectFit: 'cover', boxShadow: 'var(--shadow-sm)' }}
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <b style={{ fontSize: 15, color: 'var(--ink)' }}>拍一张餐食照片，自动算热量</b>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                  由视觉模型识别食材与克数，本地 1,780 条营养库确定性核算
                </span>
              </div>
              <div style={{ display: 'flex', gap: 10, width: '100%', marginTop: 4 }}>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  className="btn btn-primary"
                  style={{ flex: 1, height: 46 }}
                  onClick={() => cameraRef.current?.click()}
                >
                  <Camera size={17} strokeWidth={2.1} />
                  拍照识别
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  className="btn btn-ghost"
                  style={{ flex: 1, height: 46 }}
                  onClick={() => albumRef.current?.click()}
                >
                  <ImagePlus size={17} strokeWidth={2.1} />
                  相册选图
                </motion.button>
              </div>
            </div>
          )}

          {/* 极简文字补充/直接识别栏 */}
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="补充或直接输入：如 鸡胸肉200g + 米饭一碗"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (note.trim() || photo)) {
                  void runRecognize(photo, undefined, note)
                }
              }}
              style={{
                flex: 1,
                height: 40,
                padding: '0 14px',
                borderRadius: 12,
                border: '1px solid var(--line-strong)',
                background: 'var(--surface-2)',
                color: 'var(--ink)',
                fontSize: 13,
                outline: 'none'
              }}
            />
            <button
              type="button"
              className="btn btn-soft"
              disabled={busy || (!note.trim() && !photo)}
              style={{ height: 40, padding: '0 14px', fontSize: 13 }}
              onClick={() => void runRecognize(photo, undefined, note)}
            >
              {busy ? '识别中…' : '识别'}
            </button>
          </div>

          {error ? (
            <div style={{ fontSize: 12, color: 'var(--c-alert-deep)', padding: '2px 4px' }}>{error}</div>
          ) : null}
        </MotionCard>

        {/* 识别结果与宏量汇总 */}
        <MotionCard delay={0.05} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
              <b className="num" style={{ fontSize: 28, color: 'var(--ink)', lineHeight: 1 }}>
                <AnimatedNumber value={totals.kcal} />
              </b>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>kcal</span>
            </div>
            <div className="num" style={{ display: 'flex', gap: 10, fontSize: 12, color: 'var(--muted)' }}>
              <span>碳水 {totals.carb}g</span>
              <span>蛋白 {totals.protein}g</span>
              <span>脂肪 {totals.fat}g</span>
            </div>
          </div>

          {items.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', borderTop: '1px solid var(--line)' }}>
              {items.map((it, idx) => (
                <div
                  key={`${it.id}-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '10px 0',
                    borderBottom: '1px solid var(--line)'
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)' }}>{it.name}</div>
                    <div className="num" style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                      {it.kcal} kcal · 碳 {it.carb}g 蛋 {it.protein}g 脂 {it.fat}g
                    </div>
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      aria-label="减少克数"
                      onClick={() => adjustGrams(idx, -25)}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        background: 'var(--surface-3)',
                        color: 'var(--ink)',
                        display: 'grid',
                        placeItems: 'center'
                      }}
                    >
                      <Minus size={13} />
                    </button>
                    <span className="num" style={{ minWidth: 44, textAlign: 'center', fontSize: 12, fontWeight: 600 }}>
                      {it.portion_g}g
                    </span>
                    <button
                      type="button"
                      aria-label="增加克数"
                      onClick={() => adjustGrams(idx, 25)}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        background: 'var(--surface-3)',
                        color: 'var(--ink)',
                        display: 'grid',
                        placeItems: 'center'
                      }}
                    >
                      <Plus size={13} />
                    </button>
                    <button
                      type="button"
                      aria-label="删除食材"
                      onClick={() => removeItem(idx)}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        color: 'var(--muted)',
                        display: 'grid',
                        placeItems: 'center'
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--muted)', padding: '6px 0' }}>
              拍照识别后将在这里列出食材与克数，支持微调克数或手动补充。
            </div>
          )}

          {/* 快捷补充食物库搜索 */}
          {searchOpen ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', height: 38, borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--line-strong)' }}>
                <Search size={14} style={{ color: 'var(--muted)' }} />
                <input
                  type="text"
                  autoFocus
                  value={foodQuery}
                  onChange={(e) => setFoodQuery(e.target.value)}
                  placeholder="搜索食物库（如 鸡蛋、牛奶、米饭）"
                  style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', color: 'var(--ink)', fontSize: 13 }}
                />
              </div>
              {foodHits.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {foodHits.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => addFromFoodBank(f)}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: 'var(--surface-2)',
                        fontSize: 13,
                        color: 'var(--ink)'
                      }}
                    >
                      <span>{f.name}</span>
                      <span className="num" style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {Math.round(f.kcal)} kcal / 100g
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ height: 40, fontSize: 13 }}
              onClick={() => setSearchOpen(true)}
            >
              <Plus size={15} />
              手动搜索添加食材
            </button>
          )}
        </MotionCard>
      </main>

      <div className="screen-footer">
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          transition={VELAFIT_SPRING.snappy}
          className="btn btn-primary btn-block"
          disabled={items.length === 0 || busy}
          onClick={handleSave}
        >
          <Check size={17} strokeWidth={2.4} />
          保存到{mealType}（{totals.kcal} kcal）
        </motion.button>
      </div>
    </div>
  )
}
