import { useEffect, useRef, useState } from 'react'
import { triggerHaptic } from '../lib/native'
import { velafitActions, useVelaFitStore } from '../lib/store'

export function WeightRulerModal({
  open,
  onClose,
  initialKg,
  dateLabel,
  onSave
}: {
  open: boolean
  onClose: () => void
  initialKg: number
  dateLabel?: string
  onSave: (kg: number, timeStr: string) => void
}) {
  const profile = useVelaFitStore((s) => s.profile)
  const [unit, setUnit] = useState<'kg' | 'jin'>(profile.weightUnit === 'jin' ? 'jin' : 'kg')
  const [kg, setKg] = useState<number>(initialKg)
  const [timeStr, setTimeStr] = useState(() => {
    const now = new Date()
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  })
  const rulerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (open) {
      setKg(initialKg)
      setUnit(profile.weightUnit === 'jin' ? 'jin' : 'kg')
    }
  }, [open, initialKg, profile.weightUnit])

  if (!open) return null

  const hM = Math.max(1.2, profile.heightCm / 100)
  const bmi = Math.round((kg / (hM * hM)) * 10) / 10
  const bmiZone =
    bmi < 18.5
      ? { label: '偏瘦', color: '#3b82f6' }
      : bmi < 24
        ? { label: '标准健康', color: '#22c55e' }
        : bmi < 28
          ? { label: '偏重', color: '#f59e0b' }
          : { label: '偏胖', color: '#ef4444' }

  const displayVal = unit === 'jin' ? (kg * 2).toFixed(1) : kg.toFixed(1)
  const stepKg = unit === 'jin' ? 0.05 : 0.1

  const adjust = (delta: number) => {
    void triggerHaptic('tick')
    setKg((prev) => Math.max(30, Math.min(180, Math.round((prev + delta) * 20) / 20)))
  }

  // Generate 41 ticks centered on current kg
  const ticks = Array.from({ length: 41 }, (_, i) => i - 20)

  const handleToggleUnit = (next: 'kg' | 'jin') => {
    void triggerHaptic('tick')
    setUnit(next)
    velafitActions.updateProfile({ weightUnit: next })
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="体重刻度记录"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'rgba(11, 26, 51, 0.44)',
        backdropFilter: 'blur(12px)',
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
          maxWidth: 396,
          borderRadius: '28px 28px 0 0',
          padding: '18px 20px calc(26px + env(safe-area-inset-bottom, 0px))',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          background: 'rgba(255,255,255,0.96)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <b style={{ fontSize: 'var(--fs-17)' }}>记录体重</b>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div
              style={{
                display: 'inline-flex',
                padding: 3,
                borderRadius: 999,
                background: 'rgba(11,26,51,0.06)'
              }}
            >
              {(['kg', 'jin'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => handleToggleUnit(u)}
                  style={{
                    height: 26,
                    padding: '0 10px',
                    borderRadius: 999,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 700,
                    background: unit === u ? '#0b1a33' : 'transparent',
                    color: unit === u ? '#fff' : '#687384'
                  }}
                >
                  {u === 'jin' ? '斤' : 'kg'}
                </button>
              ))}
            </div>
            <button type="button" className="dot-btn" onClick={onClose} aria-label="关闭">
              ✕
            </button>
          </div>
        </div>

        {/* 时间选择器 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <span
            style={{
              padding: '5px 12px',
              borderRadius: 999,
              background: 'rgba(11,26,51,0.05)',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--ink-soft)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <span>🕒 {dateLabel || '今天'}</span>
            <input
              type="time"
              value={timeStr}
              onChange={(e) => setTimeStr(e.target.value)}
              style={{
                border: 'none',
                background: 'transparent',
                font: 'inherit',
                fontWeight: 700,
                color: 'var(--ink)',
                outline: 'none'
              }}
            />
          </span>
        </div>

        {/* 大号数值 + BMI 实时徽章 */}
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
          <div className="num" style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            <b style={{ fontSize: 44, fontWeight: 800, color: 'var(--ink)', letterSpacing: '-0.03em' }}>
              {displayVal}
            </b>
            <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--muted)' }}>
              {unit === 'jin' ? '斤' : 'kg'}
            </span>
          </div>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: '3px 10px',
              borderRadius: 999,
              background: `${bmiZone.color}1C`,
              color: bmiZone.color
            }}
          >
            BMI {bmi} · {bmiZone.label}
          </span>
        </div>

        {/* 横向高精度刻度标尺 */}
        <div
          ref={rulerRef}
          style={{
            position: 'relative',
            background: 'var(--surface-2)',
            borderRadius: 18,
            padding: '18px 12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10
          }}
        >
          {/* 中央指示指针 */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 10,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 3,
              height: 44,
              borderRadius: 999,
              background: 'var(--primary)',
              zIndex: 2
            }}
          />
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              height: 36,
              padding: '0 4px',
              overflow: 'hidden'
            }}
          >
            {ticks.map((offset) => {
              const isMajor = offset % 5 === 0
              return (
                <span
                  key={offset}
                  style={{
                    width: isMajor ? 2 : 1.5,
                    height: isMajor ? 28 : 14,
                    borderRadius: 2,
                    background: offset === 0 ? 'var(--primary)' : isMajor ? 'rgba(11,26,51,0.42)' : 'rgba(11,26,51,0.16)'
                  }}
                />
              )
            })}
          </div>
          <input
            type="range"
            min={35}
            max={140}
            step={stepKg}
            value={kg}
            onChange={(e) => setKg(Number(e.target.value))}
            aria-label="滑动调整体重"
            style={{ width: '100%', accentColor: 'var(--primary)' }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <button
              type="button"
              className="btn btn-soft"
              style={{ flex: 1, height: 34, fontSize: 12 }}
              onClick={() => adjust(-0.5)}
            >
              -0.5 {unit === 'jin' ? 'kg(1斤)' : 'kg'}
            </button>
            <button
              type="button"
              className="btn btn-soft"
              style={{ flex: 1, height: 34, fontSize: 12 }}
              onClick={() => adjust(-stepKg)}
            >
              -0.1 {unit === 'jin' ? '斤' : 'kg'}
            </button>
            <button
              type="button"
              className="btn btn-soft"
              style={{ flex: 1, height: 34, fontSize: 12 }}
              onClick={() => adjust(stepKg)}
            >
              +0.1 {unit === 'jin' ? '斤' : 'kg'}
            </button>
            <button
              type="button"
              className="btn btn-soft"
              style={{ flex: 1, height: 34, fontSize: 12 }}
              onClick={() => adjust(0.5)}
            >
              +0.5 {unit === 'jin' ? 'kg(1斤)' : 'kg'}
            </button>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={() => {
            void triggerHaptic('success')
            onSave(Math.round(kg * 10) / 10, timeStr)
            onClose()
          }}
        >
          保存体重（{displayVal} {unit === 'jin' ? '斤' : 'kg'}）
        </button>
      </section>
    </div>
  )
}
