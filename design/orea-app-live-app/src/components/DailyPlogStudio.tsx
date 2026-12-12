import { useMemo, useState } from 'react'
import { triggerHaptic } from '../lib/native'
import { summarizeDayMeals, type MealGroup } from '../lib/store'

type StudioTemplate = 'receipt' | 'memo' | 'scenic' | 'nosh'

const SCENIC_BGS: { id: string; label: string; css: string; c1: string; c2: string }[] = [
  { id: 'sea', label: '海盐晴空', css: 'linear-gradient(160deg, #6894a6 0%, #3d6f82 52%, #597c65 100%)', c1: '#6894a6', c2: '#3d6f82' },
  { id: 'sunset', label: '暮色晚霞', css: 'linear-gradient(160deg, #56709e 0%, #9b7f98 50%, #e0a77e 100%)', c1: '#56709e', c2: '#e0a77e' },
  { id: 'forest', label: '松林晨雾', css: 'linear-gradient(160deg, #5b7868 0%, #3d5649 55%, #27382f 100%)', c1: '#5b7868', c2: '#27382f' },
  { id: 'cream', label: '奶油向日葵', css: 'linear-gradient(160deg, #8798b8 0%, #b89886 55%, #d69c5b 100%)', c1: '#8798b8', c2: '#d69c5b' }
]

const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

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
  const [bgIdx, setBgIdx] = useState(0)
  const [savedTip, setSavedTip] = useState('')

  const totals = useMemo(() => summarizeDayMeals(groups), [groups])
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

  const mealSummaries = useMemo(
    () =>
      groups.map((g) => ({
        mealType: g.mealType,
        time: g.time,
        title: g.dish || g.items.map((i) => i.name).join(' & '),
        kcal: g.items.reduce((s, i) => s + i.kcal, 0),
        img: g.photoUrl || g.items[0]?.img || '/assets/food-hero.png',
        roastText: g.roast?.text
      })),
    [groups]
  )

  if (!open) return null

  const activeBg = SCENIC_BGS[bgIdx] ?? SCENIC_BGS[0]

  const handleDownload = async () => {
    void triggerHaptic('success')
    try {
      const canvas = document.createElement('canvas')
      const W = 720
      const H = Math.max(940, 420 + mealSummaries.length * 168)
      canvas.width = W
      canvas.height = H
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      if (tpl === 'scenic') {
        const grad = ctx.createLinearGradient(0, 0, W, H)
        grad.addColorStop(0, activeBg.c1)
        grad.addColorStop(1, activeBg.c2)
        ctx.fillStyle = grad
        ctx.fillRect(0, 0, W, H)
      } else if (tpl === 'memo') {
        ctx.fillStyle = '#384654'
        ctx.fillRect(0, 0, W, H)
        ctx.fillStyle = '#F5EFE3'
        ctx.beginPath()
        ctx.roundRect(44, 52, W - 88, H - 104, 18)
        ctx.fill()
      } else if (tpl === 'nosh') {
        ctx.fillStyle = '#FFF9EC'
        ctx.fillRect(0, 0, W, H)
        ctx.strokeStyle = '#2B2320'
        ctx.lineWidth = 10
        ctx.strokeRect(22, 22, W - 44, H - 44)
      } else {
        ctx.fillStyle = '#FFFFFF'
        ctx.fillRect(0, 0, W, H)
      }

      const darkText = tpl !== 'scenic'
      ctx.fillStyle = darkText ? '#0B1A33' : '#FFFFFF'
      ctx.font = '800 42px system-ui, sans-serif'
      ctx.fillText(tpl === 'receipt' ? `${totals.kcal} kcal` : weekdayEn, 68, 128)
      ctx.font = '600 22px system-ui, sans-serif'
      ctx.fillStyle = darkText ? '#5B6577' : 'rgba(255,255,255,0.85)'
      ctx.fillText(
        `${date} · 碳水 ${totals.carb}g · 脂肪 ${totals.fat}g · 蛋白 ${totals.protein}g`,
        68,
        168
      )

      let y = 230
      for (const m of mealSummaries) {
        try {
          const img = new Image()
          img.crossOrigin = 'anonymous'
          await new Promise<void>((res, rej) => {
            img.onload = () => res()
            img.onerror = () => rej(new Error('img'))
            img.src = m.img
          })
          // White sticker ring
          ctx.fillStyle = '#FFFFFF'
          ctx.beginPath()
          ctx.arc(128, y + 54, 56, 0, Math.PI * 2)
          ctx.fill()
          ctx.save()
          ctx.beginPath()
          ctx.arc(128, y + 54, 48, 0, Math.PI * 2)
          ctx.clip()
          const sc = Math.max(96 / img.width, 96 / img.height)
          ctx.drawImage(img, 128 - (img.width * sc) / 2, y + 54 - (img.height * sc) / 2, img.width * sc, img.height * sc)
          ctx.restore()
        } catch {
          // ignore image draw errors
        }

        ctx.fillStyle = darkText ? '#0B1A33' : '#FFFFFF'
        ctx.font = '700 26px system-ui, sans-serif'
        ctx.fillText(m.title.slice(0, 18), 210, y + 46)
        ctx.fillStyle = darkText ? '#5B6577' : 'rgba(255,255,255,0.85)'
        ctx.font = '600 22px system-ui, sans-serif'
        ctx.fillText(`${m.mealType} ${m.time} · ${m.kcal} kcal`, 210, y + 82)
        y += 148
      }

      ctx.fillStyle = darkText ? '#687384' : 'rgba(255,255,255,0.85)'
      ctx.font = '600 20px system-ui, sans-serif'
      ctx.fillText('分享自 Orea App · 追踪你的饮食摄入与运动消耗', 68, H - 56)

      const a = document.createElement('a')
      a.href = canvas.toDataURL('image/png')
      a.download = `orea-daily-plog-${tpl}-${date}.png`
      a.click()
      setSavedTip('保存成功')
      window.setTimeout(() => setSavedTip(''), 2000)
    } catch {
      setSavedTip('保存失败')
      window.setTimeout(() => setSavedTip(''), 2000)
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 85,
        background: 'rgba(11, 26, 51, 0.48)',
        backdropFilter: 'blur(12px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 'calc(18px + env(safe-area-inset-top, 0px)) 16px calc(20px + env(safe-area-inset-bottom, 0px))'
      }}
      onClick={onClose}
    >
      {/* Top close bar */}
      <div
        style={{
          width: '100%',
          maxWidth: '398px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="icon-btn"
          aria-label="关闭"
          onClick={onClose}
          style={{ background: 'rgba(255,255,255,0.9)', color: '#0b1a33' }}
        >
          ✕
        </button>
        <span style={{ color: '#fff', fontWeight: 700, fontSize: '15px' }}>饮食 Plog 工作室</span>
        <span style={{ width: '38px' }} />
      </div>

      {/* Preview stage */}
      <div
        style={{
          width: '100%',
          maxWidth: '372px',
          maxHeight: '66dvh',
          overflowY: 'auto',
          borderRadius: '24px'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {tpl === 'receipt' ? (
          /* 🧾 小票出纸模板（对标 15_01.png & 16_04.png） */
          <div style={{ background: '#f1f3f8', padding: '14px', borderRadius: '24px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '6px 12px 10px',
                fontSize: '12px',
                color: '#687384',
                fontFamily: 'Georgia, serif'
              }}
            >
              <span style={{ width: '6px', height: '16px', borderRadius: '4px', background: '#34c77b' }} />
              <span>Printing…</span>
            </div>
            <div
              style={{
                background: '#ffffff',
                borderRadius: '18px 18px 6px 6px',
                padding: '18px 16px 20px',
                boxShadow: '0 14px 32px -12px rgba(11,26,51,0.18)',
                color: '#0b1a33'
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
              <div
                className="num"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: '8px',
                  margin: '14px 0',
                  padding: '10px 0',
                  borderTop: '1px solid #eef1f7',
                  borderBottom: '1px dashed #d5dbe6',
                  fontSize: '12px'
                }}
              >
                <div><span style={{ color: '#24a865', display: 'block' }}>碳水 {macroPct.carb}%</span><b>{totals.carb} g</b></div>
                <div><span style={{ color: '#3b6ef5', display: 'block' }}>脂肪 {macroPct.fat}%</span><b>{totals.fat} g</b></div>
                <div><span style={{ color: '#e28616', display: 'block' }}>蛋白质 {macroPct.protein}%</span><b>{totals.protein} g</b></div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {mealSummaries.length ? (
                  mealSummaries.map((m, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <img
                        src={m.img}
                        alt={m.title}
                        style={{
                          width: '44px',
                          height: '44px',
                          borderRadius: '50%',
                          objectFit: 'cover',
                          border: '3px solid #fff',
                          boxShadow: '0 4px 10px rgba(11,26,51,0.14)'
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '14px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.title}</div>
                        <div style={{ fontSize: '11px', color: '#687384' }}>{m.mealType} · {m.time}</div>
                      </div>
                      <span className="num" style={{ fontSize: '13px', fontWeight: 700 }}>{m.kcal} kcal</span>
                    </div>
                  ))
                ) : (
                  <p style={{ margin: '12px 0', textAlign: 'center', fontSize: '13px', color: '#687384' }}>
                    这一天还没有饮食记录，先去记一餐吧
                  </p>
                )}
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
        ) : tpl === 'memo' ? (
          /* 📎 金属夹便签纸模板（对标 15_04.jpg 左图） */
          <div style={{ background: activeBg.css, padding: '22px 18px', borderRadius: '24px', position: 'relative' }}>
            <div style={{ position: 'absolute', top: '8px', left: '50%', transform: 'translateX(-50%)', width: '42px', height: '22px', borderRadius: '6px', background: '#1c1f24', boxShadow: '0 4px 10px rgba(0,0,0,0.35)', zIndex: 2 }} />
            <div
              style={{
                background: '#f5efe2',
                color: '#23201c',
                borderRadius: '10px',
                padding: '22px 16px',
                transform: 'rotate(-1deg)',
                boxShadow: '0 16px 34px rgba(0,0,0,0.28)'
              }}
            >
              <div style={{ textAlign: 'center', fontSize: '22px', fontWeight: 800, letterSpacing: '0.02em', marginBottom: '14px' }}>
                ✦ {weekdayEn} ✦
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {mealSummaries.map((m, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      flexDirection: idx % 2 === 1 ? 'row-reverse' : 'row',
                      alignItems: 'center',
                      gap: '12px'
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
                        border: '4px solid #fff',
                        boxShadow: '0 8px 18px rgba(0,0,0,0.16)'
                      }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '14px', fontWeight: 700, lineHeight: 1.4 }}>{m.title}</div>
                      <div className="num" style={{ fontSize: '13px', fontWeight: 600, opacity: 0.72, marginTop: '3px' }}>
                        {m.kcal} kcal
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: '14px', textAlign: 'right', fontSize: '12px', opacity: 0.65 }}>
                Total {totals.kcal} kcal · Orea
              </div>
            </div>
          </div>
        ) : tpl === 'scenic' ? (
          /* 🌅 风景氛围手绘贴纸模板（对标 15_04.jpg 右图 & 15_05.png） */
          <div
            style={{
              background: activeBg.css,
              color: '#ffffff',
              padding: '22px 18px 24px',
              borderRadius: '24px',
              position: 'relative',
              minHeight: '420px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ padding: '2px 10px', borderRadius: '999px', border: '1.5px solid rgba(255,255,255,0.75)', fontSize: '11px', fontWeight: 700 }}>
                Health
              </span>
              <span style={{ fontSize: '20px', fontWeight: 800 }}>{weekdayEn}</span>
              <span style={{ padding: '2px 10px', borderRadius: '999px', border: '1.5px solid rgba(255,255,255,0.75)', fontSize: '11px', fontWeight: 700 }}>
                Good ✿
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', marginTop: '4px' }}>
              {mealSummaries.map((m, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    flexDirection: idx % 2 === 1 ? 'row-reverse' : 'row',
                    alignItems: 'center',
                    gap: '12px'
                  }}
                >
                  <img
                    src={m.img}
                    alt={m.title}
                    style={{
                      width: '104px',
                      height: '104px',
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '4px solid #ffffff',
                      boxShadow: '0 10px 24px rgba(0,0,0,0.25)'
                    }}
                  />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '15px', fontWeight: 700, textShadow: '0 1px 6px rgba(0,0,0,0.25)' }}>{m.title}</div>
                    <div className="num" style={{ fontSize: '13px', opacity: 0.9, marginTop: '4px' }}>{m.kcal} kcal</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="num" style={{ marginTop: 'auto', fontSize: '12px', opacity: 0.85, textAlign: 'center' }}>
              今日合计 {totals.kcal} kcal · 碳 {totals.carb}g · 蛋 {totals.protein}g · 脂 {totals.fat}g
            </div>
          </div>
        ) : (
          /* 🎨 Nosh 卡通手账风 */
          <div
            style={{
              background: '#fff9ec',
              color: '#2b2320',
              borderRadius: '24px',
              border: '3px solid #2b2320',
              boxShadow: '0 6px 0 #2b2320',
              padding: '20px 16px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <b style={{ fontSize: '18px' }}>🎨 {weekdayEn} Plog</b>
              <span className="num" style={{ background: '#ff7849', color: '#fff', padding: '3px 10px', borderRadius: '999px', border: '2px solid #2b2320', fontSize: '12px', fontWeight: 800 }}>
                {totals.kcal} kcal
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {mealSummaries.map((m, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px',
                    borderRadius: '16px',
                    background: '#ffffff',
                    border: '2px solid #2b2320',
                    boxShadow: '0 3px 0 #2b2320'
                  }}
                >
                  <img
                    src={m.img}
                    alt={m.title}
                    style={{ width: '54px', height: '54px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #2b2320' }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ fontSize: '14px', display: 'block' }}>{m.title}</b>
                    {m.roastText ? (
                      <small style={{ fontSize: '11px', color: '#7a5a42', display: 'block', marginTop: '2px' }}>
                        🔥 {m.roastText.slice(0, 34)}…
                      </small>
                    ) : null}
                  </div>
                  <b className="num" style={{ fontSize: '13px' }}>{m.kcal}</b>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom dock matching 15_05.png: templates + bg + circular download button */}
      <div
        style={{
          width: '100%',
          maxWidth: '398px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {savedTip ? (
          <div style={{ alignSelf: 'center', padding: '6px 14px', borderRadius: '999px', background: '#16181d', color: '#fff', fontSize: '12px', fontWeight: 700 }}>
            ✓ {savedTip}
          </div>
        ) : null}

        {tpl === 'scenic' || tpl === 'memo' ? (
          <div style={{ display: 'flex', justifyContent: 'center', gap: '8px' }}>
            {SCENIC_BGS.map((b, i) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  void triggerHaptic('tick')
                  setBgIdx(i)
                }}
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '10px',
                  background: b.css,
                  border: bgIdx === i ? '2.5px solid #ffffff' : '1.5px solid rgba(255,255,255,0.45)',
                  boxShadow: bgIdx === i ? '0 0 0 2px #16181d' : 'none'
                }}
                title={b.label}
              />
            ))}
          </div>
        ) : null}

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              flex: 1,
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: '4px',
              padding: '5px',
              borderRadius: '999px',
              background: 'rgba(255,255,255,0.92)',
              backdropFilter: 'blur(20px)'
            }}
          >
            {(
              [
                { id: 'receipt', label: '🧾 小票' },
                { id: 'memo', label: '📎 便签' },
                { id: 'scenic', label: '🌅 风景' },
                { id: 'nosh', label: '🎨 卡通' }
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  void triggerHaptic('tick')
                  setTpl(t.id)
                }}
                style={{
                  height: '38px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  fontWeight: 700,
                  background: tpl === t.id ? '#16181d' : 'transparent',
                  color: tpl === t.id ? '#ffffff' : '#3a4252'
                }}
              >
                {t.label}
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
