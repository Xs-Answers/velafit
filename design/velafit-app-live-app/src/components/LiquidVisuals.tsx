import { useEffect, useState } from 'react'
import { askVelaFitAgent } from '../lib/api'
import { sharePosterDataUrl } from '../lib/native'
import { useVelaFitStore } from '../lib/store'
import { renderLiquidSharePoster, type SharePosterOptions } from '../lib/visual'

export function AmbientBackdrop({
  mood = 'day',
  customTint
}: {
  mood?: 'day' | 'mint' | 'coral' | 'violet'
  customTint?: string
}) {
  return (
    <div
      className={`lg-ambient lg-ambient-${mood}`}
      aria-hidden="true"
      style={customTint ? ({ '--lg-custom-tint': customTint } as React.CSSProperties) : undefined}
    />
  )
}

export function LiquidMacroRings({
  kcal,
  carb,
  protein,
  fat
}: {
  kcal: number
  carb: number
  protein: number
  fat: number
}) {
  const items = [
    { label: '卡路里', val: `${Math.round(kcal)}`, unit: 'kcal', color: 'var(--c-burn)', pct: Math.min(100, (kcal / 800) * 100) },
    { label: '蛋白质', val: `${protein}`, unit: 'g', color: 'var(--c-food)', pct: Math.min(100, (protein / 60) * 100) },
    { label: '碳水', val: `${carb}`, unit: 'g', color: 'var(--c-meal)', pct: Math.min(100, (carb / 90) * 100) },
    { label: '脂肪', val: `${fat}`, unit: 'g', color: 'var(--c-sleep)', pct: Math.min(100, (fat / 30) * 100) }
  ]
  const C = 2 * Math.PI * 28
  return (
    <div className="lg-macro-rings">
      {items.map((it) => (
        <div className="lg-macro-cell" key={it.label}>
          <div className="lg-macro-svg-wrap">
            <svg viewBox="0 0 68 68" aria-hidden="true">
              <circle cx="34" cy="34" r="28" fill="none" stroke="var(--surface-3)" strokeWidth="5" />
              <circle
                className="lg-macro-ring-fg"
                cx="34"
                cy="34"
                r="28"
                fill="none"
                stroke={it.color}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={C}
                strokeDashoffset={C * (1 - Math.max(0.08, it.pct / 100))}
                transform="rotate(-90 34 34)"
              />
            </svg>
            <div className="lg-macro-num num">
              <b>{it.val}</b>
              <small>{it.unit}</small>
            </div>
          </div>
          <span className="lg-macro-lbl">{it.label}</span>
        </div>
      ))}
    </div>
  )
}

export type AnchorIngredient = {
  id: string
  name: string
  portion_g: number
  kcal: number
  matched?: boolean
  anchor?: [number, number]
}

export function PhotoIngredientAnchors({
  items,
  activeId,
  onSelect
}: {
  items: AnchorIngredient[]
  activeId?: string
  onSelect?: (id: string) => void
}) {
  return (
    <div className="lg-photo-anchors">
      {items.map((it, idx) => {
        const [x, y] = it.anchor ?? [28 + (idx * 24) % 52, 34 + (idx * 19) % 42]
        const active = activeId === it.id
        return (
          <button
            type="button"
            key={it.id}
            className={`lg-anchor-pill${active ? ' is-active' : ''}${it.matched === false ? ' is-warn' : ''}`}
            style={{ left: `${x}%`, top: `${y}%` }}
            onClick={() => onSelect?.(it.id)}
          >
            <span className="lg-anchor-dot" />
            <b>{it.name}</b>
            <span className="num">{it.portion_g}g</span>
          </button>
        )
      })}
    </div>
  )
}

export function FoodStickerLightbox({
  photoUrl,
  title,
  meta,
  kcal,
  tintColor,
  onClose,
  onEdit
}: {
  photoUrl: string
  title: string
  meta: string
  kcal: number
  tintColor?: string
  onClose: () => void
  onEdit?: () => void
}) {
  return (
    <div className="lg-modal-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div
        className="lg-polaroid-card"
        style={tintColor ? ({ '--lg-custom-tint': tintColor } as React.CSSProperties) : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="lg-polaroid-photo">
          <img src={photoUrl} alt={title} />
          <span className="lg-polaroid-watermark num">{kcal} kcal · VelaFit Plog</span>
        </div>
        <div className="lg-polaroid-body">
          <div>
            <h4>{title}</h4>
            <p>{meta}</p>
          </div>
          <div className="lg-polaroid-actions">
            {onEdit ? (
              <button type="button" className="btn btn-soft" onClick={onEdit}>
                调整份量
              </button>
            ) : null}
            <button type="button" className="btn btn-primary" onClick={onClose}>
              收起
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function SharePosterModal({
  open,
  onClose,
  posterArgs
}: {
  open: boolean
  onClose: () => void
  posterArgs: SharePosterOptions
}) {
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setBusy(true)
    renderLiquidSharePoster(posterArgs)
      .then((u) => {
        if (!cancelled) setUrl(u)
      })
      .finally(() => {
        if (!cancelled) setBusy(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, posterArgs])

  if (!open) return null
  return (
    <div className="lg-modal-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="lg-poster-modal" onClick={(e) => e.stopPropagation()}>
        <div className="lg-modal-head">
          <b>生成打卡分享卡</b>
          <button type="button" className="dot-btn" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>
        <div className="lg-poster-stage">
          {busy || !url ? <span>正在渲染液态玻璃海报…</span> : <img src={url} alt="分享海报预览" />}
        </div>
        <div className="lg-modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!url}
            onClick={() => url && sharePosterDataUrl(url, posterArgs.title)}
          >
            分享 / 保存图片
          </button>
        </div>
      </div>
    </div>
  )
}

export function AiCoachSheet({
  open,
  onClose,
  initialPrompt = '',
  mode = 'chat',
  onApplyGeneratedPlan
}: {
  open: boolean
  onClose: () => void
  initialPrompt?: string
  mode?: 'chat' | 'diet_insight' | 'period_insight' | 'generate_plan'
  onApplyGeneratedPlan?: () => void
}) {
  const store = useVelaFitStore()
  const [input, setInput] = useState(initialPrompt)
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string; meta?: string }[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open && initialPrompt && messages.length === 0) {
      void send(initialPrompt)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const send = async (text: string) => {
    const q = text.trim()
    if (!q || loading) return
    setMessages((m) => [...m, { role: 'user', text: q }])
    setInput('')
    setLoading(true)
    try {
      const res = await askVelaFitAgent({ prompt: q, mode, stateSnapshot: store })
      setMessages((m) => [
        ...m,
        { role: 'assistant', text: res.reply, meta: `${res.provider} · ${res.model}` }
      ])
    } finally {
      setLoading(false)
    }
  }

  if (!open) return null
  return (
    <div className="lg-modal-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <section className="lg-coach-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" aria-hidden="true" />
        <div className="lg-modal-head">
          <div className="lg-coach-title">
            <span className="lg-coach-orb" aria-hidden="true">✦</span>
            <b>VelaFit AI 智能教练</b>
          </div>
          <button type="button" className="dot-btn" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>
        <div className="lg-coach-msgs">
          {messages.length === 0 ? (
            <p className="pane-hint">
              连接 Google Cloud Vertex AI Agent，基于你今日的热量预算、1,780 条营养库与 1,324 条动作库提供抗幻觉建议。
            </p>
          ) : null}
          {messages.map((m, i) => (
            <div key={i} className={`lg-msg lg-msg-${m.role}`}>
              <p>{m.text}</p>
              {m.meta ? <small>{m.meta}</small> : null}
            </div>
          ))}
          {loading ? (
            <div className="lg-msg lg-msg-assistant">
              <p>
                思考并检索营养与动作库中
                <span className="lg-typing-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </p>
            </div>
          ) : null}
        </div>
        {mode === 'generate_plan' && onApplyGeneratedPlan && messages.some((m) => m.role === 'assistant') ? (
          <button type="button" className="btn btn-soft btn-block" onClick={onApplyGeneratedPlan}>
            一键应用智能训练计划
          </button>
        ) : null}
        <div className="lg-coach-quick">
          {['今晚还能吃什么？', '帮我评估蛋白质缺口', '生成每周4练哑铃计划'].map((q) => (
            <button key={q} type="button" className="chip" onClick={() => void send(q)}>
              {q}
            </button>
          ))}
        </div>
        <form
          className="lg-coach-form"
          onSubmit={(e) => {
            e.preventDefault()
            void send(input)
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="问问饮食搭配、份量估算或训练安排…"
          />
          <button type="submit" className="btn btn-primary" disabled={loading || !input.trim()}>
            发送
          </button>
        </form>
      </section>
    </div>
  )
}
