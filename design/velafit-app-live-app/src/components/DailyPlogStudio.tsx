import { useEffect, useMemo, useRef, useState } from 'react'
import { triggerHaptic } from '../lib/native'
import { useVelaFitStore, type MealGroup } from '../lib/store'

type StudioTemplate =
  | 'diary'
  | 'spiral'
  | 'plate'
  | 'receipt'
  | 'memo'
  | 'scenic'
  | 'wood'
  | 'cafe'
  | 'nosh'

type DockPanel = 'tpl' | 'note' | 'select' | 'bg'

const SCENIC_BGS: { id: string; label: string; css: string; c1: string; c2: string }[] = [
  { id: 'sea', label: '海盐晴空', css: 'linear-gradient(160deg, #6894a6 0%, #3d6f82 52%, #597c65 100%)', c1: '#6894a6', c2: '#3d6f82' },
  { id: 'sunset', label: '暮色晚霞', css: 'linear-gradient(160deg, #56709e 0%, #9b7f98 50%, #e0a77e 100%)', c1: '#56709e', c2: '#e0a77e' },
  { id: 'forest', label: '松林晨雾', css: 'linear-gradient(160deg, #5b7868 0%, #3d5649 55%, #27382f 100%)', c1: '#5b7868', c2: '#27382f' },
  { id: 'cream', label: '暖阳向日葵', css: 'linear-gradient(160deg, #8798b8 0%, #b89886 55%, #d69c5b 100%)', c1: '#8798b8', c2: '#d69c5b' }
]

const TEMPLATES: { id: StudioTemplate; label: string; emoji: string; badge?: string }[] = [
  { id: 'diary', label: '干饭日记', emoji: '📓', badge: 'Nosh' },
  { id: 'spiral', label: '线圈本', emoji: '📒', badge: 'Nosh' },
  { id: 'plate', label: '复古餐盘', emoji: '🍽️', badge: 'Nosh' },
  { id: 'receipt', label: '小票', emoji: '🧾' },
  { id: 'memo', label: '便签', emoji: '📎' },
  { id: 'scenic', label: '风景', emoji: '🌅' },
  { id: 'wood', label: '木夹板', emoji: '🪵' },
  { id: 'cafe', label: '深木桌', emoji: '☕' },
  { id: 'nosh', label: '漫画', emoji: '🎨' }
]

const MOOD_PRESETS = [
  '☺ 我的干饭日记',
  '✨ 今天也很幸福',
  '🥗 轻松减脂打卡',
  '🍰 周末放纵时刻',
  '☕ 慢慢吃好好爱自己'
]

const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const STICKER_ANGLES = [-3.2, 2.6, -2.2, 3.1, -1.8, 2.4]

type EntryItem = {
  key: string
  mealType: string
  time: string
  title: string
  kcal: number
  carb: number
  protein: number
  fat: number
  img: string
  roastText?: string
}

function formatZhDate(dateStr: string): string {
  const parts = dateStr.split('-')
  if (parts.length !== 3) return dateStr
  return `${parts[0]}年${Number(parts[1])}月${Number(parts[2])}日`
}

export function DailyPlogStudio({
  open,
  onClose,
  date,
  groups
}: {
  open: boolean
  onClose: () => void
  date: string
  groups: MealGroup[]
}) {
  const profile = useVelaFitStore((s) => s.profile)
  const dayMetric = useVelaFitStore((s) => s.metricsByDate[date])
  const targetKcal = profile.customKcalLimit || 2000
  const weightKg = dayMetric?.weightKg ?? profile.currentWeightKg

  const [tpl, setTpl] = useState<StudioTemplate>('diary')
  const [dockPanel, setDockPanel] = useState<DockPanel>('tpl')
  const [bgIdx, setBgIdx] = useState(0)
  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null)
  const [excludedKeys, setExcludedKeys] = useState<string[]>([])
  const [moodTag, setMoodTag] = useState(MOOD_PRESETS[0])
  const [showKcal, setShowKcal] = useState(true)
  const [showWeightSticker, setShowWeightSticker] = useState(true)
  const [mealNotes, setMealNotes] = useState<Record<string, string>>({})
  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null)
  const [savedTip, setSavedTip] = useState('')
  const bgFileRef = useRef<HTMLInputElement | null>(null)

  const allEntries = useMemo<EntryItem[]>(
    () =>
      groups.map((g, idx) => ({
        key: `${g.mealType}-${idx}`,
        mealType: g.mealType,
        time: g.time,
        title: g.dish || g.items.map((i) => i.name).join(' & '),
        kcal: Math.round(g.items.reduce((s, i) => s + i.kcal, 0)),
        carb: Math.round(g.items.reduce((s, i) => s + i.carb, 0) * 10) / 10,
        protein: Math.round(g.items.reduce((s, i) => s + i.protein, 0) * 10) / 10,
        fat: Math.round(g.items.reduce((s, i) => s + i.fat, 0) * 10) / 10,
        img: g.photoUrl || g.items[0]?.img || '/assets/food-hero.png',
        roastText: g.roast?.text
      })),
    [groups]
  )

  useEffect(() => {
    setExcludedKeys([])
    setEditingNoteKey(null)
  }, [date, groups.length])

  const visibleEntries = useMemo(
    () => allEntries.filter((e) => !excludedKeys.includes(e.key)),
    [allEntries, excludedKeys]
  )

  const totals = useMemo(
    () => ({
      kcal: visibleEntries.reduce((s, e) => s + e.kcal, 0),
      carb: Math.round(visibleEntries.reduce((s, e) => s + e.carb, 0) * 10) / 10,
      protein: Math.round(visibleEntries.reduce((s, e) => s + e.protein, 0) * 10) / 10,
      fat: Math.round(visibleEntries.reduce((s, e) => s + e.fat, 0) * 10) / 10
    }),
    [visibleEntries]
  )

  const weekdayEn = useMemo(() => {
    const d = new Date(`${date}T12:00:00`)
    return Number.isNaN(d.getTime()) ? 'Today' : WEEKDAYS_EN[d.getDay()]
  }, [date])

  const macroPct = useMemo(() => {
    const c = totals.carb * 4
    const f = totals.fat * 9
    const p = totals.protein * 4
    const sum = Math.max(1, c + f + p)
    return {
      carb: Math.round((c / sum) * 100),
      fat: Math.round((f / sum) * 100),
      protein: Math.max(0, 100 - Math.round((c / sum) * 100) - Math.round((f / sum) * 100))
    }
  }, [totals])

  if (!open) return null

  const activeBg = SCENIC_BGS[bgIdx] ?? SCENIC_BGS[0]
  const useGrid2x2 = visibleEntries.length >= 4 && (tpl === 'wood' || tpl === 'cafe' || tpl === 'scenic')

  const toggleInclude = (key: string) => {
    void triggerHaptic('tick')
    setExcludedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    )
  }

  const handleUploadBg = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomBgUrl(reader.result)
        if (tpl === 'receipt' || tpl === 'nosh' || tpl === 'diary' || tpl === 'spiral' || tpl === 'plate') {
          setTpl('scenic')
        }
        void triggerHaptic('success')
      }
    }
    reader.readAsDataURL(file)
  }

  const loadImg = (src: string) =>
    new Promise<HTMLImageElement>((res, rej) => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => res(img)
      img.onerror = () => rej(new Error('img'))
      img.src = src
    })

  /** 绘制 Nosh 标志性白边 + 虚线剪纸缝线实体贴纸 */
  const drawDieCutSticker = (
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    cx: number,
    cy: number,
    radius: number,
    angleDeg = 0,
    dashed = true,
    borderWidth = 10
  ) => {
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate((angleDeg * Math.PI) / 180)

    // 外层阴影 + 厚白贴纸描边
    ctx.save()
    ctx.shadowColor = 'rgba(56, 40, 26, 0.22)'
    ctx.shadowBlur = 18
    ctx.shadowOffsetY = 7
    ctx.fillStyle = '#FFFFFF'
    ctx.beginPath()
    ctx.arc(0, 0, radius + borderWidth, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    // 虚线剪纸缝线
    if (dashed) {
      ctx.save()
      ctx.setLineDash([5, 5])
      ctx.strokeStyle = 'rgba(138, 118, 98, 0.42)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(0, 0, radius + borderWidth - 3, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }

    // 圆形食物图片裁剪
    ctx.save()
    ctx.beginPath()
    ctx.arc(0, 0, radius, 0, Math.PI * 2)
    ctx.clip()
    const sc = Math.max((radius * 2) / img.width, (radius * 2) / img.height)
    ctx.drawImage(img, -(img.width * sc) / 2, -(img.height * sc) / 2, img.width * sc, img.height * sc)
    ctx.restore()

    ctx.restore()
  }

  /** 绘制带右下角微卷阴影的暖杏色便签条 */
  const drawStickyNote = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    title: string,
    noteText: string
  ) => {
    const h = noteText ? 86 : 44
    ctx.save()
    ctx.shadowColor = 'rgba(107, 81, 56, 0.14)'
    ctx.shadowBlur = 14
    ctx.shadowOffsetY = 5
    ctx.fillStyle = '#F7ECE1'
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, 14)
    ctx.fill()
    ctx.restore()

    // 右下角卷角小三角
    ctx.save()
    ctx.fillStyle = '#E6D4C2'
    ctx.beginPath()
    ctx.moveTo(x + w - 16, y + h)
    ctx.lineTo(x + w, y + h - 16)
    ctx.lineTo(x + w - 16, y + h - 16)
    ctx.closePath()
    ctx.fill()
    ctx.restore()

    ctx.fillStyle = '#534133'
    ctx.font = '700 22px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(title.slice(0, 10), x + w / 2, y + 30)

    if (noteText) {
      ctx.fillStyle = '#7C6553'
      ctx.font = '500 18px system-ui, sans-serif'
      ctx.fillText(noteText.slice(0, 14), x + w / 2, y + 64)
    }
    ctx.textAlign = 'left'
  }

  /** 1:1 按当前所选模板样式绘制高清 Canvas PNG（全 9 套模板 100% 还原） */
  const handleDownload = async () => {
    void triggerHaptic('success')
    try {
      const canvas = document.createElement('canvas')
      const W = 720
      const diaryRows = Math.max(1, Math.ceil(visibleEntries.length / 2))
      const H =
        tpl === 'diary'
          ? Math.max(980, 320 + diaryRows * 330)
          : tpl === 'spiral'
            ? Math.max(980, 340 + Math.ceil(visibleEntries.length / 3) * 240)
            : tpl === 'plate'
              ? 960
              : useGrid2x2
                ? 980
                : Math.max(960, 440 + visibleEntries.length * 158)

      canvas.width = W
      canvas.height = H
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      // ============ 模板 A：📓 Nosh 干饭日记（横线活页纸 + 卷角便签 + 体重贴纸） ============
      if (tpl === 'diary') {
        // 外框微暖米灰底
        ctx.fillStyle = '#F5EFE6'
        ctx.fillRect(0, 0, W, H)

        // 纸张卡片
        ctx.save()
        ctx.shadowColor = 'rgba(84, 62, 42, 0.14)'
        ctx.shadowBlur = 28
        ctx.shadowOffsetY = 10
        ctx.fillStyle = '#FCF9F4'
        ctx.beginPath()
        ctx.roundRect(32, 32, W - 64, H - 64, 30)
        ctx.fill()
        ctx.restore()

        // 横线纸底纹
        ctx.strokeStyle = 'rgba(181, 165, 148, 0.22)'
        ctx.lineWidth = 1.5
        for (let ly = 198; ly < H - 70; ly += 48) {
          ctx.beginPath()
          ctx.moveTo(96, ly)
          ctx.lineTo(W - 56, ly)
          ctx.stroke()
        }

        // 左侧活页打孔圆孔
        for (let hy = 216; hy < H - 80; hy += 68) {
          ctx.fillStyle = '#EDE4D8'
          ctx.beginPath()
          ctx.arc(64, hy, 9, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = 'rgba(160, 140, 120, 0.28)'
          ctx.lineWidth = 1.5
          ctx.stroke()
        }

        // 顶部日期 & 热量（不焦虑模式可隐藏）
        ctx.fillStyle = '#8F7A68'
        ctx.font = '600 22px system-ui, sans-serif'
        ctx.fillText(`${formatZhDate(date)}${showKcal ? ' 热量' : ' · 美食手帐'}`, 96, 98)

        if (showKcal) {
          ctx.fillStyle = '#4B392B'
          ctx.font = '800 48px system-ui, sans-serif'
          ctx.fillText(`${totals.kcal}`, 96, 156)
          const kw = ctx.measureText(`${totals.kcal}`).width
          ctx.fillStyle = '#B8A89A'
          ctx.font = '600 32px system-ui, sans-serif'
          ctx.fillText(` / ${targetKcal} kcal`, 96 + kw, 156)
        } else {
          ctx.fillStyle = '#4B392B'
          ctx.font = '800 36px system-ui, sans-serif'
          ctx.fillText(`今日记录 ${visibleEntries.length} 餐 🍽️`, 96, 152)
        }

        // 右上角品牌 + 心情胶囊
        ctx.fillStyle = '#4B392B'
        ctx.font = '900 24px system-ui, sans-serif'
        ctx.textAlign = 'right'
        ctx.fillText('velafit · nosh', W - 62, 98)
        ctx.textAlign = 'left'

        const tagText = moodTag.slice(0, 12)
        ctx.font = '700 20px system-ui, sans-serif'
        const tw = Math.min(220, ctx.measureText(tagText).width + 32)
        ctx.fillStyle = '#EFE4D6'
        ctx.beginPath()
        ctx.roundRect(W - 62 - tw, 118, tw, 40, 14)
        ctx.fill()
        ctx.fillStyle = '#6B5442'
        ctx.textAlign = 'center'
        ctx.fillText(tagText, W - 62 - tw / 2, 145)
        ctx.textAlign = 'left'

        // 可选体重手写贴纸
        if (showWeightSticker) {
          ctx.save()
          ctx.translate(182, 214)
          ctx.rotate((-5 * Math.PI) / 180)
          ctx.shadowColor = 'rgba(75,57,43,0.12)'
          ctx.shadowBlur = 12
          ctx.fillStyle = '#FFFFFF'
          ctx.beginPath()
          ctx.roundRect(-84, -24, 168, 48, 24)
          ctx.fill()
          ctx.setLineDash([4, 4])
          ctx.strokeStyle = 'rgba(138,118,98,0.45)'
          ctx.lineWidth = 1.5
          ctx.stroke()
          ctx.setLineDash([])
          ctx.fillStyle = '#3B5998'
          ctx.font = '800 22px system-ui, sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText(`体重 ${weightKg}kg`, 0, 8)
          ctx.restore()
        }

        // 2 列错落贴纸 + 热量胶囊 + 卷角便签
        const startY = showWeightSticker ? 330 : 292
        for (let i = 0; i < visibleEntries.length; i++) {
          const m = visibleEntries[i]
          const col = i % 2
          const row = Math.floor(i / 2)
          const cx = col === 0 ? 236 : 514
          const cy = startY + row * 316 + (col === 1 ? 18 : 0)
          const angle = STICKER_ANGLES[i % STICKER_ANGLES.length]

          try {
            const img = await loadImg(m.img)
            drawDieCutSticker(ctx, img, cx, cy, 80, angle, true, 10)
          } catch {
            // ignore
          }

          // 右上角暖杏色热量胶囊
          if (showKcal) {
            ctx.save()
            ctx.fillStyle = '#F3E7DA'
            ctx.beginPath()
            ctx.roundRect(cx + 34, cy - 78, 92, 34, 17)
            ctx.fill()
            ctx.fillStyle = '#7A604B'
            ctx.font = '700 18px system-ui, sans-serif'
            ctx.textAlign = 'center'
            ctx.fillText(`${m.kcal}kcal`, cx + 80, cy - 55)
            ctx.restore()
          }

          // 下方菜名或卷角便签备注
          const customNote = mealNotes[m.key]?.trim()
          if (customNote) {
            drawStickyNote(ctx, cx - 114, cy + 98, 228, m.title, customNote)
          } else {
            ctx.fillStyle = '#534133'
            ctx.font = '700 23px system-ui, sans-serif'
            ctx.textAlign = 'center'
            ctx.fillText(m.title.slice(0, 10), cx, cy + 128)
            ctx.fillStyle = '#9A8573'
            ctx.font = '500 18px system-ui, sans-serif'
            ctx.fillText(`${m.mealType} · ${m.time}`, cx, cy + 158)
            ctx.textAlign = 'left'
          }
        }

        ctx.fillStyle = '#A89480'
        ctx.font = '600 18px system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('VelaFit · 不焦虑的每日美食手帐', W / 2, H - 56)
        ctx.textAlign = 'left'
      }
      // ============ 模板 B：📒 Nosh 线圈方格本 ============
      else if (tpl === 'spiral') {
        ctx.fillStyle = '#FAF6EE'
        ctx.fillRect(0, 0, W, H)

        // 顶部暖黄装订边
        ctx.fillStyle = '#F5C469'
        ctx.fillRect(0, 0, W, 62)
        ctx.fillStyle = '#D49E42'
        ctx.fillRect(0, 62, W, 6)

        // 金属双线圈环
        for (let rx = 46; rx < W - 36; rx += 54) {
          ctx.fillStyle = '#3A322A'
          ctx.beginPath()
          ctx.arc(rx, 80, 9, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = '#C8CDD4'
          ctx.lineWidth = 6
          ctx.beginPath()
          ctx.moveTo(rx - 4, 24)
          ctx.lineTo(rx - 4, 80)
          ctx.moveTo(rx + 6, 24)
          ctx.lineTo(rx + 6, 80)
          ctx.stroke()
        }

        // 方格纸底纹
        ctx.strokeStyle = 'rgba(182, 165, 146, 0.24)'
        ctx.lineWidth = 1
        for (let gx = 42; gx <= W - 42; gx += 34) {
          ctx.beginPath()
          ctx.moveTo(gx, 114)
          ctx.lineTo(gx, H - 140)
          ctx.stroke()
        }
        for (let gy = 114; gy <= H - 140; gy += 34) {
          ctx.beginPath()
          ctx.moveTo(42, gy)
          ctx.lineTo(W - 42, gy)
          ctx.stroke()
        }

        // 2 或 3 列整齐贴纸网格
        const cols = visibleEntries.length >= 5 ? 3 : 2
        const cellW = (W - 104) / cols
        const radius = cols === 3 ? 62 : 84
        for (let i = 0; i < visibleEntries.length; i++) {
          const m = visibleEntries[i]
          const col = i % cols
          const row = Math.floor(i / cols)
          const cx = 52 + cellW * col + cellW / 2
          const cy = 228 + row * (cols === 3 ? 232 : 286)
          try {
            const img = await loadImg(m.img)
            drawDieCutSticker(ctx, img, cx, cy, radius, STICKER_ANGLES[i % STICKER_ANGLES.length] * 0.6, true, 9)
          } catch {
            // ignore
          }
          ctx.fillStyle = '#4A3A2E'
          ctx.font = '700 22px system-ui, sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText(m.title.slice(0, 9), cx, cy + radius + 42)
          const sub = mealNotes[m.key]?.trim() || (showKcal ? `${m.kcal} kcal` : m.mealType)
          ctx.fillStyle = '#937D6B'
          ctx.font = '500 18px system-ui, sans-serif'
          ctx.fillText(sub.slice(0, 12), cx, cy + radius + 70)
          ctx.textAlign = 'left'
        }

        // 底部 Nosh 风格品牌 + 治愈英文小语
        ctx.fillStyle = '#2B2320'
        ctx.font = '900 34px system-ui, sans-serif'
        ctx.fillText('velafit', 56, H - 68)
        ctx.fillStyle = '#8C7A6B'
        ctx.font = '500 16px system-ui, sans-serif'
        ctx.fillText("Today's little joys might come from warm bread or a shared meal.", 168, H - 80)
        ctx.fillText(`Enjoy the food. Keep the memory. · ${date}`, 168, H - 56)
      }
      // ============ 模板 C：🍽️ Nosh 复古条纹不锈钢餐盘 ============
      else if (tpl === 'plate') {
        // 墨绿×奶杏复古竖条纹
        const stripeColors = ['#FBF4D8', '#3F634F', '#FAD1BF', '#3F634F', '#FAD1BF', '#3F634F', '#FBF4D8']
        const sw = W / stripeColors.length
        stripeColors.forEach((c, idx) => {
          ctx.fillStyle = c
          ctx.fillRect(idx * sw, 0, sw + 1, H)
        })

        // 顶部复古暖红大标题 food of the day
        ctx.fillStyle = '#D94927'
        ctx.font = '900 72px Georgia, serif'
        ctx.textAlign = 'center'
        ctx.fillText('food of the day', W / 2, 134)

        // 金属拉丝不锈钢圆盘
        const pcx = W / 2
        const pcy = 510
        const pr = 258
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.34)'
        ctx.shadowBlur = 32
        ctx.shadowOffsetY = 14
        const rimGrad = ctx.createLinearGradient(pcx - pr, pcy - pr, pcx + pr, pcy + pr)
        rimGrad.addColorStop(0, '#E8E4DC')
        rimGrad.addColorStop(0.45, '#B2ACA2')
        rimGrad.addColorStop(0.7, '#F0ECE4')
        rimGrad.addColorStop(1, '#8C867C')
        ctx.fillStyle = rimGrad
        ctx.beginPath()
        ctx.arc(pcx, pcy, pr, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()

        // 内盘面
        const innerGrad = ctx.createRadialGradient(pcx - 50, pcy - 60, 20, pcx, pcy, pr - 34)
        innerGrad.addColorStop(0, '#F4F1EA')
        innerGrad.addColorStop(0.65, '#CBC6BD')
        innerGrad.addColorStop(1, '#9E998F')
        ctx.fillStyle = innerGrad
        ctx.beginPath()
        ctx.arc(pcx, pcy, pr - 34, 0, Math.PI * 2)
        ctx.fill()

        ctx.strokeStyle = 'rgba(255,255,255,0.45)'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(pcx, pcy, pr - 34, 0, Math.PI * 2)
        ctx.stroke()

        // 盘内环绕摆放食物贴纸
        const plateItems = visibleEntries.slice(0, 6)
        const count = plateItems.length
        for (let i = 0; i < count; i++) {
          const m = plateItems[i]
          let cx = pcx
          let cy = pcy
          if (count === 1) {
            cx = pcx
            cy = pcy
          } else if (count === 2) {
            cx = pcx + (i === 0 ? -92 : 92)
            cy = pcy + (i === 0 ? -18 : 22)
          } else {
            const rad = (i / count) * Math.PI * 2 - Math.PI / 2
            const orbit = count <= 4 ? 104 : 122
            cx = pcx + Math.cos(rad) * orbit
            cy = pcy + Math.sin(rad) * orbit
          }
          const r = count <= 2 ? 78 : count <= 4 ? 66 : 56
          try {
            const img = await loadImg(m.img)
            drawDieCutSticker(ctx, img, cx, cy, r, STICKER_ANGLES[i % STICKER_ANGLES.length] * 1.4, false, 8)
          } catch {
            // ignore
          }
        }

        // 底部暖白印章条
        ctx.fillStyle = 'rgba(251, 244, 216, 0.92)'
        ctx.beginPath()
        ctx.roundRect(110, 824, W - 220, 72, 36)
        ctx.fill()
        ctx.fillStyle = '#3F634F'
        ctx.font = '800 24px system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(
          showKcal
            ? `${date} · ${totals.kcal} kcal · ${moodTag}`
            : `${date} · ${visibleEntries.length} 餐美味 · ${moodTag}`,
          W / 2,
          868
        )
        ctx.textAlign = 'left'
      }
      // ============ 原有 6 套模板（小票 / 便签 / 风景 / 木夹板 / 深木桌 / 漫画） ============
      else {
        if (customBgUrl && (tpl === 'scenic' || tpl === 'memo' || tpl === 'cafe')) {
          try {
            const bgImg = await loadImg(customBgUrl)
            const sc = Math.max(W / bgImg.width, H / bgImg.height)
            ctx.drawImage(bgImg, (W - bgImg.width * sc) / 2, (H - bgImg.height * sc) / 2, bgImg.width * sc, bgImg.height * sc)
            ctx.fillStyle = 'rgba(11, 20, 34, 0.28)'
            ctx.fillRect(0, 0, W, H)
          } catch {
            ctx.fillStyle = activeBg.c1
            ctx.fillRect(0, 0, W, H)
          }
        } else if (tpl === 'scenic') {
          const grad = ctx.createLinearGradient(0, 0, W, H)
          grad.addColorStop(0, activeBg.c1)
          grad.addColorStop(1, activeBg.c2)
          ctx.fillStyle = grad
          ctx.fillRect(0, 0, W, H)
        } else if (tpl === 'wood') {
          const grad = ctx.createLinearGradient(0, 0, W, H)
          grad.addColorStop(0, '#8d5b34')
          grad.addColorStop(1, '#5e391e')
          ctx.fillStyle = grad
          ctx.fillRect(0, 0, W, H)
          ctx.fillStyle = '#fbf6ec'
          ctx.beginPath()
          ctx.roundRect(42, 68, W - 84, H - 110, 22)
          ctx.fill()
          ctx.fillStyle = '#c89b4b'
          ctx.beginPath()
          ctx.roundRect(W / 2 - 96, 36, 192, 54, 14)
          ctx.fill()
        } else if (tpl === 'cafe') {
          const grad = ctx.createLinearGradient(0, 0, W, H)
          grad.addColorStop(0, '#2c221d')
          grad.addColorStop(1, '#18120f')
          ctx.fillStyle = grad
          ctx.fillRect(0, 0, W, H)
        } else if (tpl === 'memo') {
          const grad = ctx.createLinearGradient(0, 0, W, H)
          grad.addColorStop(0, activeBg.c1)
          grad.addColorStop(1, activeBg.c2)
          ctx.fillStyle = grad
          ctx.fillRect(0, 0, W, H)
          ctx.fillStyle = '#F5EFE2'
          ctx.beginPath()
          ctx.roundRect(44, 62, W - 88, H - 116, 18)
          ctx.fill()
          ctx.fillStyle = '#1c1f24'
          ctx.beginPath()
          ctx.roundRect(W / 2 - 48, 30, 96, 44, 10)
          ctx.fill()
        } else if (tpl === 'nosh') {
          ctx.fillStyle = '#FFF9EC'
          ctx.fillRect(0, 0, W, H)
          ctx.strokeStyle = '#2B2320'
          ctx.lineWidth = 10
          ctx.strokeRect(22, 22, W - 44, H - 44)
        } else {
          ctx.fillStyle = '#EEF1F7'
          ctx.fillRect(0, 0, W, H)
          ctx.fillStyle = '#FFFFFF'
          ctx.beginPath()
          ctx.roundRect(38, 46, W - 76, H - 110, 24)
          ctx.fill()
          ctx.fillStyle = '#EEF1F7'
          for (let sx = 54; sx < W - 54; sx += 28) {
            ctx.beginPath()
            ctx.arc(sx, H - 64, 10, 0, Math.PI * 2)
            ctx.fill()
          }
        }

        const isLightText = tpl === 'scenic' || tpl === 'cafe'
        const ink = isLightText ? '#FFFFFF' : tpl === 'nosh' ? '#2B2320' : '#0B1A33'
        const muted = isLightText ? 'rgba(255,255,255,0.82)' : '#687384'

        if (tpl === 'receipt') {
          ctx.fillStyle = ink
          ctx.font = '800 50px system-ui, sans-serif'
          if (showKcal) {
            ctx.fillText(`${totals.kcal}`, 74, 140)
            const kw = ctx.measureText(`${totals.kcal}`).width
            ctx.font = '700 24px system-ui, sans-serif'
            ctx.fillText('kcal', 84 + kw, 140)
          } else {
            ctx.fillText(`${visibleEntries.length} 餐记录`, 74, 140)
          }
          ctx.fillStyle = muted
          ctx.font = '600 22px system-ui, sans-serif'
          ctx.fillText(`${moodTag} · ${date}`, 74, 178)

          const rcx = W - 122
          const rcy = 142
          const rr = 38
          const drawArc = (start: number, pct: number, color: string) => {
            const end = start + (pct / 100) * Math.PI * 2
            ctx.strokeStyle = color
            ctx.lineWidth = 14
            ctx.lineCap = 'round'
            ctx.beginPath()
            ctx.arc(rcx, rcy, rr, start, Math.max(start + 0.05, end - 0.14))
            ctx.stroke()
            return end
          }
          let ang = -Math.PI / 2
          ang = drawArc(ang, macroPct.carb, '#34c77b')
          ang = drawArc(ang, macroPct.fat, '#4a7cff')
          drawArc(ang, macroPct.protein, '#f59b23')

          ctx.font = '700 20px system-ui, sans-serif'
          ctx.fillStyle = '#24a865'
          ctx.fillText(`碳水 ${macroPct.carb}%  ${totals.carb}g`, 74, 232)
          ctx.fillStyle = '#3b6ef5'
          ctx.fillText(`脂肪 ${macroPct.fat}%  ${totals.fat}g`, 288, 232)
          ctx.fillStyle = '#e28616'
          ctx.fillText(`蛋白 ${macroPct.protein}%  ${totals.protein}g`, 494, 232)

          ctx.setLineDash([8, 6])
          ctx.strokeStyle = '#d5dbe6'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(74, 260)
          ctx.lineTo(W - 74, 260)
          ctx.stroke()
          ctx.setLineDash([])
        } else {
          ctx.fillStyle = ink
          ctx.font = '800 42px system-ui, sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText(tpl === 'nosh' ? `🎨 ${weekdayEn} Plog` : `✦ ${weekdayEn} ✦`, W / 2, 146)
          ctx.font = '600 22px system-ui, sans-serif'
          ctx.fillStyle = muted
          ctx.fillText(
            showKcal
              ? `${date} · ${totals.kcal} kcal · 碳 ${totals.carb}g / 蛋 ${totals.protein}g / 脂 ${totals.fat}g`
              : `${date} · ${moodTag}`,
            W / 2,
            186
          )
          ctx.textAlign = 'left'
        }

        if (useGrid2x2) {
          const items4 = visibleEntries.slice(0, 4)
          for (let i = 0; i < items4.length; i++) {
            const m = items4[i]
            const col = i % 2
            const row = Math.floor(i / 2)
            const cx = col === 0 ? W * 0.29 : W * 0.71
            const cy = 350 + row * 280
            try {
              const img = await loadImg(m.img)
              drawDieCutSticker(ctx, img, cx, cy, 86, STICKER_ANGLES[i % STICKER_ANGLES.length], false, 8)
            } catch {
              // ignore
            }
            ctx.textAlign = 'center'
            ctx.fillStyle = ink
            ctx.font = '700 24px system-ui, sans-serif'
            ctx.fillText(m.title.slice(0, 11), cx, cy + 126)
            ctx.fillStyle = muted
            ctx.font = '600 21px system-ui, sans-serif'
            ctx.fillText(mealNotes[m.key]?.trim().slice(0, 12) || (showKcal ? `${m.kcal} kcal` : m.mealType), cx, cy + 158)
          }
          ctx.textAlign = 'left'
        } else {
          let y = tpl === 'receipt' ? 300 : 254
          for (let i = 0; i < visibleEntries.length; i++) {
            const m = visibleEntries[i]
            const flip = (tpl === 'memo' || tpl === 'scenic') && i % 2 === 1
            const cx = flip ? W - 134 : 134
            const cy = y + 52
            try {
              const img = await loadImg(m.img)
              drawDieCutSticker(ctx, img, cx, cy, tpl === 'receipt' ? 42 : 52, 0, false, tpl === 'receipt' ? 5 : 7)
            } catch {
              // ignore
            }
            ctx.fillStyle = ink
            ctx.font = '700 25px system-ui, sans-serif'
            const tx = flip ? 84 : 210
            ctx.fillText(m.title.slice(0, 16), tx, y + 44)
            ctx.fillStyle = muted
            ctx.font = '600 21px system-ui, sans-serif'
            const sub = mealNotes[m.key]?.trim()
              ? `📝 ${mealNotes[m.key].trim().slice(0, 18)}`
              : showKcal
                ? `${m.mealType} ${m.time} · ${m.kcal} kcal`
                : `${m.mealType} · ${m.time}`
            ctx.fillText(sub, tx, y + 80)
            y += 148
          }
        }

        ctx.fillStyle = muted
        ctx.font = '600 20px system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('分享自 VelaFit App · 追踪你的饮食摄入与运动消耗', W / 2, H - 92)
        ctx.textAlign = 'left'
      }

      const a = document.createElement('a')
      a.href = canvas.toDataURL('image/png')
      a.download = `velafit-plog-${tpl}-${date}.png`
      a.click()
      setSavedTip('高清手帐 PNG 已保存')
      window.setTimeout(() => setSavedTip(''), 2200)
    } catch {
      setSavedTip('保存失败')
      window.setTimeout(() => setSavedTip(''), 2000)
    }
  }

  const stageBgStyle = customBgUrl
    ? {
        backgroundImage: `linear-gradient(rgba(11,20,34,0.26), rgba(11,20,34,0.26)), url(${customBgUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center'
      }
    : { background: activeBg.css }

  const openNoteEditor = (key: string) => {
    void triggerHaptic('tick')
    setEditingNoteKey(key)
    setDockPanel('note')
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 85,
        background: 'rgba(11, 26, 51, 0.56)',
        backdropFilter: 'blur(12px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 'calc(14px + env(safe-area-inset-top, 0px)) 16px calc(16px + env(safe-area-inset-bottom, 0px))'
      }}
      onClick={onClose}
    >
      <input
        ref={bgFileRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) handleUploadBg(f)
          e.target.value = ''
        }}
      />

      {/* Top bar */}
      <div
        style={{ width: '100%', maxWidth: '398px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="icon-btn"
          aria-label="关闭"
          onClick={onClose}
          style={{ background: 'rgba(255,255,255,0.92)', color: '#0b1a33' }}
        >
          ✕
        </button>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <span style={{ color: '#fff', fontWeight: 700, fontSize: '15px' }}>
            美食手帐 Plog（{visibleEntries.length}/{allEntries.length} 餐）
          </span>
          <span style={{ color: 'rgba(255,255,255,0.72)', fontSize: '11px' }}>
            点任意食物可写小心情备注
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            void triggerHaptic('tick')
            setShowKcal((v) => !v)
          }}
          style={{
            height: '32px',
            padding: '0 10px',
            borderRadius: '999px',
            background: showKcal ? 'rgba(255,255,255,0.2)' : '#fef3c7',
            color: showKcal ? '#ffffff' : '#92400e',
            fontSize: '11px',
            fontWeight: 700,
            border: '1px solid rgba(255,255,255,0.28)'
          }}
        >
          {showKcal ? 'kcal 显' : '😌 隐热量'}
        </button>
      </div>

      {/* Preview stage */}
      <div
        style={{ width: '100%', maxWidth: '372px', maxHeight: '58dvh', overflowY: 'auto', borderRadius: '24px' }}
        onClick={(e) => e.stopPropagation()}
      >
        {tpl === 'diary' ? (
          /* 📓 Nosh 干饭日记：横线活页纸 + 左侧打孔 + 虚线剪纸贴纸 + 卷角便签备注 + 体重贴纸 */
          <div
            style={{
              background: '#fcf9f4',
              color: '#4b392b',
              borderRadius: '24px',
              padding: '18px 16px 20px 36px',
              position: 'relative',
              boxShadow: '0 18px 40px rgba(40, 28, 18, 0.28)',
              backgroundImage:
                'repeating-linear-gradient(to bottom, transparent 0px, transparent 31px, rgba(181,165,148,0.22) 31px, rgba(181,165,148,0.22) 32px)'
            }}
          >
            {/* 左侧打孔活页圆孔 */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: '12px',
                top: '76px',
                bottom: '22px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                pointerEvents: 'none'
              }}
            >
              {Array.from({ length: 8 }).map((_, idx) => (
                <span
                  key={idx}
                  style={{
                    width: '10px',
                    height: '10px',
                    borderRadius: '50%',
                    background: '#ede4d8',
                    boxShadow: 'inset 0 1px 2px rgba(107,81,56,0.25)'
                  }}
                />
              ))}
            </div>

            {/* 顶部信息区 */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
              <div>
                <div style={{ fontSize: '11px', color: '#8f7a68', fontWeight: 600 }}>
                  {formatZhDate(date)}{showKcal ? ' 热量' : ' · 美食手帐'}
                </div>
                {showKcal ? (
                  <div className="num" style={{ marginTop: '2px', lineHeight: 1.1 }}>
                    <b style={{ fontSize: '26px', fontWeight: 800, color: '#4b392b' }}>{totals.kcal}</b>
                    <span style={{ fontSize: '15px', color: '#b8a89a', fontWeight: 600 }}> / {targetKcal} kcal</span>
                  </div>
                ) : (
                  <div style={{ fontSize: '18px', fontWeight: 800, marginTop: '4px', color: '#4b392b' }}>
                    今日幸福食记 · {visibleEntries.length} 餐
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '5px' }}>
                <span style={{ fontSize: '12px', fontWeight: 900, letterSpacing: '0.02em', color: '#4b392b' }}>
                  velafit · nosh
                </span>
                <button
                  type="button"
                  onClick={() => setDockPanel('note')}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '10px',
                    background: '#efe4d6',
                    color: '#6b5442',
                    fontSize: '11px',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer'
                  }}
                >
                  {moodTag}
                </button>
              </div>
            </div>

            {/* 手写体重贴纸 */}
            {showWeightSticker ? (
              <div style={{ marginTop: '10px', marginBottom: '2px' }}>
                <span
                  style={{
                    display: 'inline-block',
                    transform: 'rotate(-4deg)',
                    background: '#ffffff',
                    color: '#3b5998',
                    fontSize: '13px',
                    fontWeight: 800,
                    padding: '4px 12px',
                    borderRadius: '999px',
                    border: '1.5px dashed rgba(138,118,98,0.45)',
                    boxShadow: '0 4px 12px rgba(75,57,43,0.12)'
                  }}
                >
                  体重 {weightKg}kg
                </span>
              </div>
            ) : null}

            {/* 2 列实体贴纸 + 卷角便签备注 */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px 12px', marginTop: '14px' }}>
              {visibleEntries.map((m, i) => {
                const angle = STICKER_ANGLES[i % STICKER_ANGLES.length]
                const noteText = mealNotes[m.key]?.trim()
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => openNoteEditor(m.key)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '8px',
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      cursor: 'pointer',
                      marginTop: i % 2 === 1 ? '10px' : '0'
                    }}
                  >
                    <div style={{ position: 'relative', transform: `rotate(${angle}deg)` }}>
                      <div
                        style={{
                          padding: '5px',
                          borderRadius: '50%',
                          background: '#ffffff',
                          boxShadow: '0 8px 18px rgba(56, 40, 26, 0.18)',
                          border: '1.5px dashed rgba(138, 118, 98, 0.4)'
                        }}
                      >
                        <img
                          src={m.img}
                          alt={m.title}
                          style={{
                            width: '92px',
                            height: '92px',
                            borderRadius: '50%',
                            objectFit: 'cover',
                            display: 'block'
                          }}
                        />
                      </div>
                      {showKcal ? (
                        <span
                          className="num"
                          style={{
                            position: 'absolute',
                            top: '-4px',
                            right: '-14px',
                            background: '#f3e7da',
                            color: '#7a604b',
                            fontSize: '10px',
                            fontWeight: 800,
                            padding: '3px 7px',
                            borderRadius: '999px',
                            boxShadow: '0 2px 6px rgba(75,57,43,0.12)'
                          }}
                        >
                          {m.kcal}kcal
                        </span>
                      ) : null}
                    </div>

                    {noteText ? (
                      <div
                        style={{
                          width: '100%',
                          background: '#f7ece1',
                          borderRadius: '10px 10px 4px 10px',
                          padding: '7px 9px',
                          textAlign: 'left',
                          position: 'relative',
                          boxShadow: '0 4px 10px rgba(107, 81, 56, 0.12)'
                        }}
                      >
                        <b style={{ fontSize: '12px', color: '#4b392b', display: 'block' }}>{m.title}</b>
                        <span style={{ fontSize: '11px', color: '#7c6553', lineHeight: 1.35, display: 'block', marginTop: '2px' }}>
                          {noteText}
                        </span>
                        <span
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            right: 0,
                            bottom: 0,
                            width: '10px',
                            height: '10px',
                            background: 'linear-gradient(135deg, #e6d4c2 50%, transparent 50%)'
                          }}
                        />
                      </div>
                    ) : (
                      <div style={{ textAlign: 'center' }}>
                        <b style={{ fontSize: '12px', color: '#534133', display: 'block' }}>{m.title}</b>
                        <span style={{ fontSize: '10px', color: '#a89480' }}>+ 点我写心情备注</span>
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        ) : tpl === 'spiral' ? (
          /* 📒 Nosh 线圈方格手帐本（对标笔记 06） */
          <div style={{ background: '#faf6ee', borderRadius: '22px', overflow: 'hidden', boxShadow: '0 18px 40px rgba(40,28,18,0.28)' }}>
            {/* 顶部暖黄装订边 + 金属线圈 */}
            <div style={{ height: '34px', background: '#f5c469', borderBottom: '3px solid #d49e42', position: 'relative', display: 'flex', justifyContent: 'space-around', alignItems: 'flex-end', padding: '0 14px' }}>
              {Array.from({ length: 11 }).map((_, i) => (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', transform: 'translateY(8px)' }}>
                  <span style={{ width: '7px', height: '20px', borderRadius: '4px', border: '2px solid #9ca3af', background: 'linear-gradient(180deg, #fff, #9ca3af)' }} />
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#3a322a', marginTop: '-2px' }} />
                </div>
              ))}
            </div>
            {/* 方格底纹内容区 */}
            <div
              style={{
                padding: '22px 14px 16px',
                backgroundImage:
                  'linear-gradient(to right, rgba(182,165,146,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(182,165,146,0.2) 1px, transparent 1px)',
                backgroundSize: '20px 20px'
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: visibleEntries.length >= 5 ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)',
                  gap: '14px 10px'
                }}
              >
                {visibleEntries.map((m, i) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => openNoteEditor(m.key)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '6px',
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      cursor: 'pointer'
                    }}
                  >
                    <div
                      style={{
                        padding: '4px',
                        borderRadius: '50%',
                        background: '#fff',
                        border: '1.5px dashed rgba(138,118,98,0.38)',
                        boxShadow: '0 6px 14px rgba(56,40,26,0.16)',
                        transform: `rotate(${STICKER_ANGLES[i % STICKER_ANGLES.length] * 0.6}deg)`
                      }}
                    >
                      <img
                        src={m.img}
                        alt={m.title}
                        style={{
                          width: visibleEntries.length >= 5 ? '72px' : '88px',
                          height: visibleEntries.length >= 5 ? '72px' : '88px',
                          borderRadius: '50%',
                          objectFit: 'cover',
                          display: 'block'
                        }}
                      />
                    </div>
                    <b style={{ fontSize: '12px', color: '#4a3a2e', textAlign: 'center' }}>{m.title}</b>
                    <span style={{ fontSize: '10px', color: '#937d6b' }}>
                      {mealNotes[m.key]?.trim() || (showKcal ? `${m.kcal} kcal` : m.mealType)}
                    </span>
                  </button>
                ))}
              </div>
              <div style={{ marginTop: '16px', paddingTop: '10px', borderTop: '1px solid rgba(182,165,146,0.3)', display: 'flex', alignItems: 'center', gap: '10px' }}>
                <b style={{ fontSize: '18px', fontWeight: 900, color: '#2b2320' }}>velafit</b>
                <span style={{ fontSize: '9px', lineHeight: 1.4, color: '#8c7a6b' }}>
                  Today&apos;s little joys might come from warm bread or a shared meal. Enjoy the food. Keep the memory.
                </span>
              </div>
            </div>
          </div>
        ) : tpl === 'plate' ? (
          /* 🍽️ Nosh 复古竖条纹不锈钢餐盘模板（对标笔记 17 food of the day） */
          <div
            style={{
              borderRadius: '24px',
              padding: '18px 14px 18px',
              background:
                'repeating-linear-gradient(to right, #fbf4d8 0 14%, #3f634f 14% 28%, #fad1bf 28% 42%, #3f634f 42% 58%, #fad1bf 58% 72%, #3f634f 72% 86%, #fbf4d8 86% 100%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
              boxShadow: '0 18px 40px rgba(0,0,0,0.3)'
            }}
          >
            <div style={{ fontFamily: 'Georgia, serif', fontWeight: 900, fontSize: '30px', color: '#d94927', letterSpacing: '-0.02em', textShadow: '0 2px 0 rgba(255,255,255,0.65)' }}>
              food of the day
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', width: '100%' }}>
              <span style={{ fontSize: '26px', filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.3))' }} aria-hidden="true">🍴</span>
              <div
                style={{
                  width: '256px',
                  height: '256px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #e8e4dc 0%, #aba59b 48%, #f0ece4 75%, #8b857b 100%)',
                  padding: '18px',
                  boxShadow: '0 14px 28px rgba(0,0,0,0.34), inset 0 2px 6px rgba(255,255,255,0.6)',
                  display: 'grid',
                  placeItems: 'center'
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    borderRadius: '50%',
                    background: 'radial-gradient(circle at 35% 30%, #f4f1ea 0%, #c8c3ba 68%, #9b968c 100%)',
                    border: '2px solid rgba(255,255,255,0.5)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'center',
                    alignContent: 'center',
                    gap: '8px',
                    padding: '14px'
                  }}
                >
                  {visibleEntries.slice(0, 6).map((m, i) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => openNoteEditor(m.key)}
                      title={m.title}
                      style={{
                        border: 'none',
                        padding: 0,
                        background: 'transparent',
                        cursor: 'pointer',
                        transform: `rotate(${STICKER_ANGLES[i % STICKER_ANGLES.length] * 1.3}deg)`
                      }}
                    >
                      <img
                        src={m.img}
                        alt={m.title}
                        style={{
                          width: visibleEntries.length <= 2 ? '76px' : visibleEntries.length <= 4 ? '66px' : '54px',
                          height: visibleEntries.length <= 2 ? '76px' : visibleEntries.length <= 4 ? '66px' : '54px',
                          borderRadius: '50%',
                          objectFit: 'cover',
                          border: '3.5px solid #ffffff',
                          boxShadow: '0 6px 12px rgba(0,0,0,0.28)'
                        }}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <span style={{ fontSize: '26px', filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.3))' }} aria-hidden="true">🥄</span>
            </div>
            <div
              style={{
                background: 'rgba(251, 244, 216, 0.94)',
                color: '#3f634f',
                padding: '6px 16px',
                borderRadius: '999px',
                fontSize: '12px',
                fontWeight: 800
              }}
            >
              {showKcal ? `${date} · ${totals.kcal} kcal · ${moodTag}` : `${date} · ${moodTag}`}
            </div>
          </div>
        ) : tpl === 'receipt' ? (
          <div style={{ background: '#eef1f7', padding: '14px', borderRadius: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 10px 8px', fontSize: '12px', color: '#687384', fontFamily: 'Georgia, serif' }}>
              <span style={{ width: '6px', height: '16px', borderRadius: '4px', background: '#34c77b' }} />
              <span>Printing…</span>
            </div>
            <div
              style={{
                background: '#ffffff',
                borderRadius: '18px 18px 8px 8px',
                padding: '18px 16px 20px',
                boxShadow: '0 14px 32px -12px rgba(11,26,51,0.18)',
                color: '#0b1a33',
                position: 'relative'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div className="num" style={{ fontSize: '28px', fontWeight: 800 }}>
                    {showKcal ? (
                      <>
                        {totals.kcal} <small style={{ fontSize: '14px' }}>kcal</small>
                      </>
                    ) : (
                      `${visibleEntries.length} 餐小票`
                    )}
                  </div>
                  <div style={{ fontSize: '12px', color: '#687384' }}>{moodTag} · {date}</div>
                </div>
                <svg width="48" height="48" viewBox="0 0 56 56" style={{ transform: 'rotate(-90deg)' }}>
                  <circle cx="28" cy="28" r="20" fill="none" stroke="#eee" strokeWidth="9" />
                  <circle cx="28" cy="28" r="20" fill="none" stroke="#34c77b" strokeWidth="9" strokeDasharray={`${macroPct.carb * 1.2} 126`} />
                  <circle cx="28" cy="28" r="20" fill="none" stroke="#4a7cff" strokeWidth="9" strokeDasharray={`${macroPct.fat * 1.2} 126`} strokeDashoffset={-macroPct.carb * 1.25} />
                  <circle cx="28" cy="28" r="20" fill="none" stroke="#f59b23" strokeWidth="9" strokeDasharray={`${macroPct.protein * 1.2} 126`} strokeDashoffset={-(macroPct.carb + macroPct.fat) * 1.25} />
                </svg>
              </div>
              <div className="num" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', margin: '14px 0', padding: '10px 0', borderTop: '1px solid #eef1f7', borderBottom: '1px dashed #d5dbe6', fontSize: '12px' }}>
                <div><span style={{ color: '#24a865', display: 'block' }}>碳水 {macroPct.carb}%</span><b>{totals.carb} g</b></div>
                <div><span style={{ color: '#3b6ef5', display: 'block' }}>脂肪 {macroPct.fat}%</span><b>{totals.fat} g</b></div>
                <div><span style={{ color: '#e28616', display: 'block' }}>蛋白质 {macroPct.protein}%</span><b>{totals.protein} g</b></div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {visibleEntries.map((m) => (
                  <div key={m.key} onClick={() => openNoteEditor(m.key)} style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                    <img src={m.img} alt={m.title} style={{ width: '44px', height: '44px', borderRadius: '50%', objectFit: 'cover', border: '3px solid #fff', boxShadow: '0 4px 10px rgba(11,26,51,0.14)' }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '14px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.title}</div>
                      <div style={{ fontSize: '11px', color: '#687384' }}>
                        {mealNotes[m.key]?.trim() ? `📝 ${mealNotes[m.key]}` : `${m.mealType} · ${m.time}`}
                      </div>
                    </div>
                    {showKcal ? <span className="num" style={{ fontSize: '13px', fontWeight: 700 }}>{m.kcal} kcal</span> : null}
                  </div>
                ))}
              </div>
              <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px dashed #d5dbe6', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', color: '#687384' }}>
                <div>
                  <b style={{ color: '#0b1a33', display: 'block' }}>分享自 VelaFit App</b>
                  <span>追踪你的饮食摄入和运动消耗热量</span>
                </div>
                <span style={{ width: '28px', height: '28px', borderRadius: '8px', background: '#0b1a33', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800 }}>O</span>
              </div>
            </div>
          </div>
        ) : tpl === 'wood' ? (
          <div style={{ background: 'linear-gradient(155deg, #8d5b34 0%, #5e391e 100%)', padding: '26px 16px 18px', borderRadius: '24px', position: 'relative' }}>
            <div style={{ position: 'absolute', top: '8px', left: '50%', transform: 'translateX(-50%)', width: '96px', height: '24px', borderRadius: '7px', background: 'linear-gradient(180deg, #e0b86b, #b38435)', boxShadow: '0 4px 10px rgba(0,0,0,0.32)', zIndex: 2 }} />
            <div style={{ background: '#fbf6ec', color: '#2b211a', borderRadius: '14px', padding: '22px 14px 16px', boxShadow: '0 12px 26px rgba(0,0,0,0.28)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', border: '1.5px solid #8d5b34', color: '#8d5b34' }}>Meal</span>
                <b style={{ fontSize: '20px' }}>{weekdayEn}</b>
                <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', border: '1.5px solid #8d5b34', color: '#8d5b34' }}>Happy</span>
              </div>
              <div style={useGrid2x2 ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', textAlign: 'center' } : { display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {visibleEntries.map((m) => (
                  <div key={m.key} onClick={() => openNoteEditor(m.key)} style={useGrid2x2 ? { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', cursor: 'pointer' } : { display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                    <img src={m.img} alt={m.title} style={{ width: useGrid2x2 ? '84px' : '70px', height: useGrid2x2 ? '84px' : '70px', borderRadius: '50%', objectFit: 'cover', border: '4px solid #fff', boxShadow: '0 6px 14px rgba(0,0,0,0.16)' }} />
                    <div>
                      <b style={{ fontSize: '13px', display: 'block' }}>{m.title}</b>
                      <small className="num" style={{ color: '#7a6352' }}>
                        {mealNotes[m.key]?.trim() || (showKcal ? `${m.kcal} kcal` : m.mealType)}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : tpl === 'cafe' ? (
          <div style={{ ...(customBgUrl ? stageBgStyle : { background: 'linear-gradient(155deg, #2c221d 0%, #17110e 100%)' }), color: '#f8efe4', padding: '20px 16px', borderRadius: '24px' }}>
            <div style={{ textAlign: 'center', marginBottom: '14px' }}>
              <b style={{ fontSize: '21px', display: 'block' }}>☀ {weekdayEn} ☁</b>
              <span className="num" style={{ fontSize: '12px', opacity: 0.78 }}>
                {showKcal ? `${date} · ${totals.kcal} kcal` : `${date} · ${moodTag}`}
              </span>
            </div>
            <div style={useGrid2x2 ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', textAlign: 'center' } : { display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {visibleEntries.map((m) => (
                <div key={m.key} onClick={() => openNoteEditor(m.key)} style={useGrid2x2 ? { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', cursor: 'pointer' } : { display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                  <img src={m.img} alt={m.title} style={{ width: useGrid2x2 ? '86px' : '74px', height: useGrid2x2 ? '86px' : '74px', borderRadius: '50%', objectFit: 'cover', border: '4px solid #fff', boxShadow: '0 8px 20px rgba(0,0,0,0.4)' }} />
                  <div>
                    <b style={{ fontSize: '13px', display: 'block' }}>{m.title}</b>
                    <small className="num" style={{ opacity: 0.8 }}>
                      {mealNotes[m.key]?.trim() || (showKcal ? `${m.kcal} kcal` : m.mealType)}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : tpl === 'memo' ? (
          <div style={{ ...stageBgStyle, padding: '22px 18px', borderRadius: '24px', position: 'relative' }}>
            <div style={{ position: 'absolute', top: '8px', left: '50%', transform: 'translateX(-50%)', width: '42px', height: '22px', borderRadius: '6px', background: '#1c1f24', boxShadow: '0 4px 10px rgba(0,0,0,0.35)', zIndex: 2 }} />
            <div style={{ background: '#f5efe2', color: '#23201c', borderRadius: '10px', padding: '22px 16px', transform: 'rotate(-1deg)', boxShadow: '0 16px 34px rgba(0,0,0,0.28)' }}>
              <div style={{ textAlign: 'center', fontSize: '22px', fontWeight: 800, marginBottom: '14px' }}>✦ {weekdayEn} ✦</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {visibleEntries.map((m, idx) => (
                  <div key={m.key} onClick={() => openNoteEditor(m.key)} style={{ display: 'flex', flexDirection: idx % 2 === 1 ? 'row-reverse' : 'row', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                    <img src={m.img} alt={m.title} style={{ width: '84px', height: '84px', borderRadius: '50%', objectFit: 'cover', border: '4px solid #fff', boxShadow: '0 8px 18px rgba(0,0,0,0.16)' }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '14px', fontWeight: 700 }}>{m.title}</div>
                      <div className="num" style={{ fontSize: '12px', opacity: 0.72, marginTop: '3px' }}>
                        {mealNotes[m.key]?.trim() || (showKcal ? `${m.kcal} kcal` : m.mealType)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : tpl === 'scenic' ? (
          <div style={{ ...stageBgStyle, color: '#ffffff', padding: '22px 18px 24px', borderRadius: '24px', minHeight: '380px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ padding: '2px 10px', borderRadius: '999px', border: '1.5px solid rgba(255,255,255,0.75)', fontSize: '11px', fontWeight: 700 }}>Health</span>
              <span style={{ fontSize: '20px', fontWeight: 800 }}>{weekdayEn}</span>
              <span style={{ padding: '2px 10px', borderRadius: '999px', border: '1.5px solid rgba(255,255,255,0.75)', fontSize: '11px', fontWeight: 700 }}>Good ✿</span>
            </div>
            <div style={useGrid2x2 ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', textAlign: 'center' } : { display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {visibleEntries.map((m, idx) => (
                <div key={m.key} onClick={() => openNoteEditor(m.key)} style={useGrid2x2 ? { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', cursor: 'pointer' } : { display: 'flex', flexDirection: idx % 2 === 1 ? 'row-reverse' : 'row', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                  <img src={m.img} alt={m.title} style={{ width: useGrid2x2 ? '84px' : '94px', height: useGrid2x2 ? '84px' : '94px', borderRadius: '50%', objectFit: 'cover', border: '4px solid #ffffff', boxShadow: '0 10px 24px rgba(0,0,0,0.25)' }} />
                  <div style={useGrid2x2 ? undefined : { flex: 1 }}>
                    <div style={{ fontSize: '14px', fontWeight: 700, textShadow: '0 1px 6px rgba(0,0,0,0.3)' }}>{m.title}</div>
                    <div className="num" style={{ fontSize: '12px', opacity: 0.9, marginTop: '3px' }}>
                      {mealNotes[m.key]?.trim() || (showKcal ? `${m.kcal} kcal` : m.mealType)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ background: '#fff9ec', color: '#2b2320', borderRadius: '24px', border: '3px solid #2b2320', boxShadow: '0 6px 0 #2b2320', padding: '20px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <b style={{ fontSize: '18px' }}>🎨 {weekdayEn} Plog</b>
              {showKcal ? (
                <span className="num" style={{ background: '#ff7849', color: '#fff', padding: '3px 10px', borderRadius: '999px', border: '2px solid #2b2320', fontSize: '12px', fontWeight: 800 }}>
                  {totals.kcal} kcal
                </span>
              ) : null}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {visibleEntries.map((m) => (
                <div key={m.key} onClick={() => openNoteEditor(m.key)} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px', borderRadius: '16px', background: '#ffffff', border: '2px solid #2b2320', boxShadow: '0 3px 0 #2b2320', cursor: 'pointer' }}>
                  <img src={m.img} alt={m.title} style={{ width: '50px', height: '50px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #2b2320' }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ fontSize: '14px', display: 'block' }}>{m.title}</b>
                    {mealNotes[m.key]?.trim() ? (
                      <small style={{ fontSize: '11px', color: '#7a5a42', display: 'block', marginTop: '2px' }}>📝 {mealNotes[m.key]}</small>
                    ) : m.roastText ? (
                      <small style={{ fontSize: '11px', color: '#7a5a42', display: 'block', marginTop: '2px' }}>🔥 {m.roastText.slice(0, 32)}…</small>
                    ) : null}
                  </div>
                  {showKcal ? <b className="num" style={{ fontSize: '13px' }}>{m.kcal}</b> : null}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom dock: 模板 | 备注 | 选择 | 样式 + 独立下载圆球 */}
      <div style={{ width: '100%', maxWidth: '398px', display: 'flex', flexDirection: 'column', gap: '10px' }} onClick={(e) => e.stopPropagation()}>
        {savedTip ? (
          <div style={{ alignSelf: 'center', padding: '6px 14px', borderRadius: '999px', background: '#16181d', color: '#fff', fontSize: '12px', fontWeight: 700 }}>
            ✓ {savedTip}
          </div>
        ) : null}

        {/* 子面板 */}
        {dockPanel === 'tpl' ? (
          <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  void triggerHaptic('tick')
                  setTpl(t.id)
                }}
                style={{
                  flex: '0 0 auto',
                  height: '36px',
                  padding: '0 12px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  fontWeight: 700,
                  background: tpl === t.id ? '#16181d' : 'rgba(255,255,255,0.92)',
                  color: tpl === t.id ? '#ffffff' : '#1b2434',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <span>{t.emoji} {t.label}</span>
                {t.badge ? (
                  <span style={{ fontSize: '9px', padding: '1px 5px', borderRadius: '999px', background: tpl === t.id ? '#f59e0b' : '#fef3c7', color: tpl === t.id ? '#16181d' : '#92400e' }}>
                    {t.badge}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        ) : dockPanel === 'note' ? (
          <div
            style={{
              background: 'rgba(255,255,255,0.95)',
              borderRadius: '16px',
              padding: '10px 12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            }}
          >
            {/* 心情标签快捷切换 */}
            <div style={{ display: 'flex', gap: '5px', overflowX: 'auto' }}>
              {MOOD_PRESETS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    void triggerHaptic('tick')
                    setMoodTag(m)
                  }}
                  style={{
                    flex: '0 0 auto',
                    height: '26px',
                    padding: '0 9px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: 700,
                    background: moodTag === m ? '#4b392b' : '#f3ece4',
                    color: moodTag === m ? '#ffffff' : '#6b5442'
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
            {/* 选中某餐写卷角便签 */}
            <div style={{ display: 'flex', gap: '6px', overflowX: 'auto' }}>
              {visibleEntries.map((e) => {
                const active = (editingNoteKey ?? visibleEntries[0]?.key) === e.key
                return (
                  <button
                    key={e.key}
                    type="button"
                    onClick={() => setEditingNoteKey(e.key)}
                    style={{
                      flex: '0 0 auto',
                      height: '26px',
                      padding: '0 9px',
                      borderRadius: '8px',
                      fontSize: '11px',
                      fontWeight: 600,
                      background: active ? '#16181d' : '#eef1f6',
                      color: active ? '#fff' : '#3a4252'
                    }}
                  >
                    {e.title.slice(0, 6)} {mealNotes[e.key]?.trim() ? '📝' : ''}
                  </button>
                )
              })}
            </div>
            {visibleEntries.length > 0 ? (() => {
              const targetKey = editingNoteKey ?? visibleEntries[0].key
              const targetMeal = visibleEntries.find((e) => e.key === targetKey) ?? visibleEntries[0]
              return (
                <input
                  value={mealNotes[targetMeal.key] ?? ''}
                  onChange={(ev) =>
                    setMealNotes((prev) => ({ ...prev, [targetMeal.key]: ev.target.value }))
                  }
                  placeholder={`给「${targetMeal.title}」写一句小心情（如：和朋友一起吃超开心🍪）`}
                  style={{
                    height: '36px',
                    borderRadius: '10px',
                    border: '1px solid #d5dbe6',
                    padding: '0 10px',
                    fontSize: '12px',
                    color: '#0b1a33',
                    background: '#ffffff'
                  }}
                />
              )
            })() : null}
          </div>
        ) : dockPanel === 'select' ? (
          <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
            {allEntries.map((e) => {
              const included = !excludedKeys.includes(e.key)
              return (
                <button
                  key={e.key}
                  type="button"
                  onClick={() => toggleInclude(e.key)}
                  style={{
                    flex: '0 0 auto',
                    height: '34px',
                    padding: '0 11px',
                    borderRadius: '999px',
                    fontSize: '12px',
                    fontWeight: 600,
                    background: included ? '#ffffff' : 'rgba(255,255,255,0.35)',
                    color: included ? '#0b1a33' : '#ffffff',
                    textDecoration: included ? 'none' : 'line-through'
                  }}
                >
                  {included ? '✓ ' : '＋ '}
                  {e.mealType}·{e.title.slice(0, 6)}
                </button>
              )
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
            <button
              type="button"
              onClick={() => {
                void triggerHaptic('tick')
                setShowKcal((v) => !v)
              }}
              style={{
                flex: '0 0 auto',
                height: '36px',
                padding: '0 11px',
                borderRadius: '10px',
                background: showKcal ? 'rgba(255,255,255,0.92)' : '#fef3c7',
                color: showKcal ? '#0b1a33' : '#92400e',
                fontSize: '12px',
                fontWeight: 700
              }}
            >
              {showKcal ? '👁️ 显示热量' : '😌 隐藏热量'}
            </button>
            <button
              type="button"
              onClick={() => {
                void triggerHaptic('tick')
                setShowWeightSticker((v) => !v)
              }}
              style={{
                flex: '0 0 auto',
                height: '36px',
                padding: '0 11px',
                borderRadius: '10px',
                background: showWeightSticker ? '#dbeafe' : 'rgba(255,255,255,0.7)',
                color: '#1e3a8a',
                fontSize: '12px',
                fontWeight: 700
              }}
            >
              ⚖️ 体重贴纸
            </button>
            <button
              type="button"
              onClick={() => {
                void triggerHaptic('light')
                bgFileRef.current?.click()
              }}
              style={{
                flex: '0 0 auto',
                height: '36px',
                padding: '0 11px',
                borderRadius: '10px',
                background: 'rgba(255,255,255,0.94)',
                color: '#0b1a33',
                fontSize: '12px',
                fontWeight: 700
              }}
            >
              🖼️ 相册底图
            </button>
            {SCENIC_BGS.map((b, i) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  void triggerHaptic('tick')
                  setCustomBgUrl(null)
                  setBgIdx(i)
                }}
                style={{
                  flex: '0 0 auto',
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: b.css,
                  border: !customBgUrl && bgIdx === i ? '2.5px solid #ffffff' : '1.5px solid rgba(255,255,255,0.45)'
                }}
                title={b.label}
              />
            ))}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px', padding: '5px', borderRadius: '999px', background: 'rgba(255,255,255,0.94)', backdropFilter: 'blur(20px)' }}>
            {(
              [
                { id: 'tpl', label: '🎨 模板' },
                { id: 'note', label: '📝 备注' },
                { id: 'select', label: '☑️ 选择' },
                { id: 'bg', label: '✨ 样式' }
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  void triggerHaptic('tick')
                  setDockPanel(d.id)
                }}
                style={{
                  height: '38px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  fontWeight: 700,
                  background: dockPanel === d.id ? '#16181d' : 'transparent',
                  color: dockPanel === d.id ? '#ffffff' : '#3a4252'
                }}
              >
                {d.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label="下载饮食 Plog"
            onClick={() => void handleDownload()}
            style={{
              width: '50px',
              height: '50px',
              flex: '0 0 50px',
              borderRadius: '50%',
              background: '#ffffff',
              color: '#16181d',
              display: 'grid',
              placeItems: 'center',
              fontSize: '19px',
              fontWeight: 800,
              boxShadow: '0 10px 24px rgba(0,0,0,0.22)'
            }}
          >
            ⬇
          </button>
        </div>
      </div>
    </div>
  )
}
