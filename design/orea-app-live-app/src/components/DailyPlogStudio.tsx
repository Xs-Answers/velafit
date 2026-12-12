import { useEffect, useMemo, useRef, useState } from 'react'
import { triggerHaptic } from '../lib/native'
import type { MealGroup } from '../lib/store'

type StudioTemplate = 'receipt' | 'memo' | 'scenic' | 'wood' | 'cafe' | 'nosh'
type DockPanel = 'tpl' | 'select' | 'bg'

const SCENIC_BGS: { id: string; label: string; css: string; c1: string; c2: string }[] = [
  { id: 'sea', label: '海盐晴空', css: 'linear-gradient(160deg, #6894a6 0%, #3d6f82 52%, #597c65 100%)', c1: '#6894a6', c2: '#3d6f82' },
  { id: 'sunset', label: '暮色晚霞', css: 'linear-gradient(160deg, #56709e 0%, #9b7f98 50%, #e0a77e 100%)', c1: '#56709e', c2: '#e0a77e' },
  { id: 'forest', label: '松林晨雾', css: 'linear-gradient(160deg, #5b7868 0%, #3d5649 55%, #27382f 100%)', c1: '#5b7868', c2: '#27382f' },
  { id: 'cream', label: '暖阳向日葵', css: 'linear-gradient(160deg, #8798b8 0%, #b89886 55%, #d69c5b 100%)', c1: '#8798b8', c2: '#d69c5b' }
]

const TEMPLATES: { id: StudioTemplate; label: string; emoji: string }[] = [
  { id: 'receipt', label: '小票', emoji: '🧾' },
  { id: 'memo', label: '便签', emoji: '📎' },
  { id: 'scenic', label: '风景', emoji: '🌅' },
  { id: 'wood', label: '木夹板', emoji: '🪵' },
  { id: 'cafe', label: '深木桌', emoji: '☕' },
  { id: 'nosh', label: '卡通', emoji: '🎨' }
]

const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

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
  const [tpl, setTpl] = useState<StudioTemplate>('receipt')
  const [dockPanel, setDockPanel] = useState<DockPanel>('tpl')
  const [bgIdx, setBgIdx] = useState(0)
  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null)
  const [excludedKeys, setExcludedKeys] = useState<string[]>([])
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
        if (tpl === 'receipt' || tpl === 'nosh') setTpl('scenic')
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

  const drawStickerCircle = (
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    cx: number,
    cy: number,
    radius: number,
    borderColor = '#FFFFFF',
    borderWidth = 8
  ) => {
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.22)'
    ctx.shadowBlur = 18
    ctx.shadowOffsetY = 8
    ctx.fillStyle = borderColor
    ctx.beginPath()
    ctx.arc(cx, cy, radius + borderWidth, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.clip()
    const sc = Math.max((radius * 2) / img.width, (radius * 2) / img.height)
    ctx.drawImage(img, cx - (img.width * sc) / 2, cy - (img.height * sc) / 2, img.width * sc, img.height * sc)
    ctx.restore()
  }

  /** 1:1 按当前所选模板样式绘制高清 Canvas PNG */
  const handleDownload = async () => {
    void triggerHaptic('success')
    try {
      const canvas = document.createElement('canvas')
      const W = 720
      const H = useGrid2x2 ? 980 : Math.max(960, 440 + visibleEntries.length * 158)
      canvas.width = W
      canvas.height = H
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      // 1. 背景层（1:1 对应 6 套模板）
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
        // Clipboard paper
        ctx.fillStyle = '#fbf6ec'
        ctx.beginPath()
        ctx.roundRect(42, 68, W - 84, H - 110, 22)
        ctx.fill()
        // Brass metal clip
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
        // receipt thermal paper + scalloped bottom edge
        ctx.fillStyle = '#EEF1F7'
        ctx.fillRect(0, 0, W, H)
        ctx.fillStyle = '#FFFFFF'
        ctx.beginPath()
        ctx.roundRect(38, 46, W - 76, H - 110, 24)
        ctx.fill()
        // Scalloped bottom teeth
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

      // 2. 头部标题与三色环（小票模板）
      if (tpl === 'receipt') {
        ctx.fillStyle = ink
        ctx.font = '800 50px system-ui, sans-serif'
        ctx.fillText(`${totals.kcal}`, 74, 140)
        const kw = ctx.measureText(`${totals.kcal}`).width
        ctx.font = '700 24px system-ui, sans-serif'
        ctx.fillText('kcal', 84 + kw, 140)
        ctx.fillStyle = muted
        ctx.font = '600 22px system-ui, sans-serif'
        ctx.fillText(`食物热量 · ${date}`, 74, 178)

        // 3-color macro ring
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

        // 3-col macro bar + dashed divider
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
        ctx.fillText(`${date} · ${totals.kcal} kcal · 碳 ${totals.carb}g / 蛋 ${totals.protein}g / 脂 ${totals.fat}g`, W / 2, 186)
        ctx.textAlign = 'left'
      }

      // 3. 餐食列表 / 2×2 四宫格渲染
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
            drawStickerCircle(ctx, img, cx, cy, 86, '#FFFFFF', 8)
          } catch {
            // ignore
          }
          ctx.textAlign = 'center'
          ctx.fillStyle = ink
          ctx.font = '700 24px system-ui, sans-serif'
          ctx.fillText(m.title.slice(0, 11), cx, cy + 126)
          ctx.fillStyle = muted
          ctx.font = '600 21px system-ui, sans-serif'
          ctx.fillText(`${m.kcal} kcal`, cx, cy + 158)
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
            drawStickerCircle(ctx, img, cx, cy, tpl === 'receipt' ? 42 : 52, '#FFFFFF', tpl === 'receipt' ? 5 : 7)
          } catch {
            // ignore
          }
          ctx.fillStyle = ink
          ctx.font = '700 25px system-ui, sans-serif'
          const tx = flip ? 84 : 210
          ctx.fillText(m.title.slice(0, 16), tx, y + 44)
          ctx.fillStyle = muted
          ctx.font = '600 21px system-ui, sans-serif'
          ctx.fillText(`${m.mealType} ${m.time} · ${m.kcal} kcal`, tx, y + 80)
          y += 148
        }
      }

      // 4. Footer
      ctx.fillStyle = muted
      ctx.font = '600 20px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('分享自 Orea App · 追踪你的饮食摄入与运动消耗', W / 2, H - 92)
      ctx.textAlign = 'left'

      const a = document.createElement('a')
      a.href = canvas.toDataURL('image/png')
      a.download = `orea-plog-${tpl}-${date}.png`
      a.click()
      setSavedTip('保存成功')
      window.setTimeout(() => setSavedTip(''), 2000)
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

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 85,
        background: 'rgba(11, 26, 51, 0.52)',
        backdropFilter: 'blur(12px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 'calc(16px + env(safe-area-inset-top, 0px)) 16px calc(18px + env(safe-area-inset-bottom, 0px))'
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
        <span style={{ color: '#fff', fontWeight: 700, fontSize: '15px' }}>
          饮食 Plog 工作室（{visibleEntries.length}/{allEntries.length} 餐）
        </span>
        <span style={{ width: '38px' }} />
      </div>

      {/* Preview stage */}
      <div
        style={{ width: '100%', maxWidth: '372px', maxHeight: '60dvh', overflowY: 'auto', borderRadius: '24px' }}
        onClick={(e) => e.stopPropagation()}
      >
        {tpl === 'receipt' ? (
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
                    {totals.kcal} <small style={{ fontSize: '14px' }}>kcal</small>
                  </div>
                  <div style={{ fontSize: '12px', color: '#687384' }}>食物热量 · {date}</div>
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
                  <div key={m.key} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <img src={m.img} alt={m.title} style={{ width: '44px', height: '44px', borderRadius: '50%', objectFit: 'cover', border: '3px solid #fff', boxShadow: '0 4px 10px rgba(11,26,51,0.14)' }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '14px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.title}</div>
                      <div style={{ fontSize: '11px', color: '#687384' }}>{m.mealType} · {m.time}</div>
                    </div>
                    <span className="num" style={{ fontSize: '13px', fontWeight: 700 }}>{m.kcal} kcal</span>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px dashed #d5dbe6', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', color: '#687384' }}>
                <div>
                  <b style={{ color: '#0b1a33', display: 'block' }}>分享自 Orea App</b>
                  <span>追踪你的饮食摄入和运动消耗热量</span>
                </div>
                <span style={{ width: '28px', height: '28px', borderRadius: '8px', background: '#0b1a33', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800 }}>O</span>
              </div>
            </div>
          </div>
        ) : tpl === 'wood' ? (
          /* 🪵 木质手持菜单夹板模板（对标笔记 16-03 & 17-02） */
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
                  <div key={m.key} style={useGrid2x2 ? { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' } : { display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <img src={m.img} alt={m.title} style={{ width: useGrid2x2 ? '84px' : '70px', height: useGrid2x2 ? '84px' : '70px', borderRadius: '50%', objectFit: 'cover', border: '4px solid #fff', boxShadow: '0 6px 14px rgba(0,0,0,0.16)' }} />
                    <div>
                      <b style={{ fontSize: '13px', display: 'block' }}>{m.title}</b>
                      <small className="num" style={{ color: '#7a6352' }}>{m.kcal} kcal</small>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : tpl === 'cafe' ? (
          /* ☕ 深色咖啡木桌 2×2 四宫格模板（对标笔记 17-02 左图） */
          <div style={{ ...(customBgUrl ? stageBgStyle : { background: 'linear-gradient(155deg, #2c221d 0%, #17110e 100%)' }), color: '#f8efe4', padding: '20px 16px', borderRadius: '24px' }}>
            <div style={{ textAlign: 'center', marginBottom: '14px' }}>
              <b style={{ fontSize: '21px', display: 'block' }}>☀ {weekdayEn} ☁</b>
              <span className="num" style={{ fontSize: '12px', opacity: 0.78 }}>{date} · {totals.kcal} kcal</span>
            </div>
            <div style={useGrid2x2 ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', textAlign: 'center' } : { display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {visibleEntries.map((m) => (
                <div key={m.key} style={useGrid2x2 ? { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' } : { display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <img src={m.img} alt={m.title} style={{ width: useGrid2x2 ? '86px' : '74px', height: useGrid2x2 ? '86px' : '74px', borderRadius: '50%', objectFit: 'cover', border: '4px solid #fff', boxShadow: '0 8px 20px rgba(0,0,0,0.4)' }} />
                  <div>
                    <b style={{ fontSize: '13px', display: 'block' }}>{m.title}</b>
                    <small className="num" style={{ opacity: 0.8 }}>{m.kcal} kcal</small>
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
                  <div key={m.key} style={{ display: 'flex', flexDirection: idx % 2 === 1 ? 'row-reverse' : 'row', alignItems: 'center', gap: '12px' }}>
                    <img src={m.img} alt={m.title} style={{ width: '84px', height: '84px', borderRadius: '50%', objectFit: 'cover', border: '4px solid #fff', boxShadow: '0 8px 18px rgba(0,0,0,0.16)' }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '14px', fontWeight: 700 }}>{m.title}</div>
                      <div className="num" style={{ fontSize: '13px', opacity: 0.72, marginTop: '3px' }}>{m.kcal} kcal</div>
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
                <div key={m.key} style={useGrid2x2 ? { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' } : { display: 'flex', flexDirection: idx % 2 === 1 ? 'row-reverse' : 'row', alignItems: 'center', gap: '12px' }}>
                  <img src={m.img} alt={m.title} style={{ width: useGrid2x2 ? '84px' : '94px', height: useGrid2x2 ? '84px' : '94px', borderRadius: '50%', objectFit: 'cover', border: '4px solid #ffffff', boxShadow: '0 10px 24px rgba(0,0,0,0.25)' }} />
                  <div style={useGrid2x2 ? undefined : { flex: 1 }}>
                    <div style={{ fontSize: '14px', fontWeight: 700, textShadow: '0 1px 6px rgba(0,0,0,0.3)' }}>{m.title}</div>
                    <div className="num" style={{ fontSize: '12px', opacity: 0.9, marginTop: '3px' }}>{m.kcal} kcal</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ background: '#fff9ec', color: '#2b2320', borderRadius: '24px', border: '3px solid #2b2320', boxShadow: '0 6px 0 #2b2320', padding: '20px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <b style={{ fontSize: '18px' }}>🎨 {weekdayEn} Plog</b>
              <span className="num" style={{ background: '#ff7849', color: '#fff', padding: '3px 10px', borderRadius: '999px', border: '2px solid #2b2320', fontSize: '12px', fontWeight: 800 }}>
                {totals.kcal} kcal
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {visibleEntries.map((m) => (
                <div key={m.key} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px', borderRadius: '16px', background: '#ffffff', border: '2px solid #2b2320', boxShadow: '0 3px 0 #2b2320' }}>
                  <img src={m.img} alt={m.title} style={{ width: '50px', height: '50px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #2b2320' }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ fontSize: '14px', display: 'block' }}>{m.title}</b>
                    {m.roastText ? <small style={{ fontSize: '11px', color: '#7a5a42', display: 'block', marginTop: '2px' }}>🔥 {m.roastText.slice(0, 32)}…</small> : null}
                  </div>
                  <b className="num" style={{ fontSize: '13px' }}>{m.kcal}</b>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom dock: 模板 | 选择 | 背景 面板 + 独立下载圆球 */}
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
                  background: tpl === t.id ? '#16181d' : 'rgba(255,255,255,0.9)',
                  color: tpl === t.id ? '#ffffff' : '#1b2434'
                }}
              >
                {t.emoji} {t.label}
              </button>
            ))}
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
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={() => {
                void triggerHaptic('light')
                bgFileRef.current?.click()
              }}
              style={{
                height: '38px',
                padding: '0 12px',
                borderRadius: '12px',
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
                  width: '36px',
                  height: '36px',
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
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px', padding: '5px', borderRadius: '999px', background: 'rgba(255,255,255,0.92)', backdropFilter: 'blur(20px)' }}>
            {(
              [
                { id: 'tpl', label: '🎨 模板' },
                { id: 'select', label: '☑️ 选择' },
                { id: 'bg', label: '🌄 背景' }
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
                  fontSize: '13px',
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
