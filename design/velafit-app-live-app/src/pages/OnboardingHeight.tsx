import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Statusbar } from '../components'
import { triggerHaptic } from '../lib/native'
import { velafitActions, useVelaFitStore } from '../lib/store'
import './onboarding-height.css'

const MIN_CM = 140
const MAX_CM = 210
const RULER_TICKS = [210, 200, 190, 180, 170, 160, 150, 140]

function clampCm(v: number) {
  return Math.max(MIN_CM, Math.min(MAX_CM, Math.round(v)))
}

export default function OnboardingHeight() {
  const heightCm = useVelaFitStore((s) => s.profile.heightCm)
  const storedUnit = useVelaFitStore((s) => s.profile.unit)
  const [unit, setUnit] = useState<'cm' | 'in'>(storedUnit === 'imperial' ? 'in' : 'cm')

  const rulerRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ active: boolean; startY: number; startCm: number }>({
    active: false,
    startY: 0,
    startCm: heightCm
  })

  const updateHeight = (nextRaw: number) => {
    const next = clampCm(nextRaw)
    if (next !== heightCm) {
      velafitActions.updateProfile({ heightCm: next })
      void triggerHaptic('tick')
    }
  }

  const switchUnit = (next: 'cm' | 'in') => {
    if (next === unit) return
    setUnit(next)
    velafitActions.updateProfile({ unit: next === 'in' ? 'imperial' : 'metric' })
    void triggerHaptic('light')
  }

  const cursorPct = ((MAX_CM - heightCm) / (MAX_CM - MIN_CM)) * 100
  const totalInches = heightCm / 2.54
  const feet = Math.floor(totalInches / 12)
  const remIn = Math.round(totalInches - feet * 12)
  const displayValue = unit === 'cm' ? `${heightCm}` : totalInches.toFixed(1)
  const displayUnit = unit === 'cm' ? '厘米' : `英寸 (${feet}'${remIn}")`

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { active: true, startY: e.clientY, startCm: heightCm }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return
    const rect = rulerRef.current?.getBoundingClientRect()
    const pxPerCm = Math.max(2.5, (rect?.height ?? 300) / (MAX_CM - MIN_CM))
    const deltaCm = (dragRef.current.startY - e.clientY) / pxPerCm
    updateHeight(dragRef.current.startCm + deltaCm)
  }

  const handlePointerUp = () => {
    dragRef.current.active = false
  }

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault()
    const step = e.deltaY < 0 ? 1 : -1
    updateHeight(heightCm + step)
  }

  return (
    <>
      <div className="ob p-onboarding-height">
        <Statusbar />

        <div className="ob-head">
          <div className="ob-head-top">
            <Link to="/onboarding-gender" className="dot-btn" aria-label="返回" data-back="">
              <svg width="19" height="19" aria-hidden="true">
                <use href="/icons.svg#back"></use>
              </svg>
            </Link>
            <span className="ob-step">2/4</span>
          </div>
        </div>

        <div className="hbody">
          <h1 className="ob-q" style={{ textAlign: 'center', fontSize: 'var(--fs-20)', margin: '0 0 18px' }}>
            你的身高是多少？
          </h1>

          <div className="hunit">
            <div className="segmented" role="tablist" aria-label="单位">
              <a
                href="#"
                aria-current={unit === 'cm' ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  switchUnit('cm')
                }}
              >
                厘米
              </a>
              <a
                href="#"
                aria-current={unit === 'in' ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  switchUnit('in')
                }}
              >
                英寸
              </a>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <button
              type="button"
              className="dot-btn"
              aria-label="降低 1 厘米"
              onClick={() => updateHeight(heightCm - 1)}
            >
              −
            </button>
            <div className="hbig">
              <b>{displayValue}</b>
              <span>{displayUnit}</span>
            </div>
            <button
              type="button"
              className="dot-btn"
              aria-label="增加 1 厘米"
              onClick={() => updateHeight(heightCm + 1)}
            >
              +
            </button>
          </div>

          <div className="hstage">
            <div
              ref={rulerRef}
              className="vruler"
              role="slider"
              aria-label="身高标尺"
              aria-valuemin={MIN_CM}
              aria-valuemax={MAX_CM}
              aria-valuenow={heightCm}
              tabIndex={0}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
                  e.preventDefault()
                  updateHeight(heightCm + 1)
                } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
                  e.preventDefault()
                  updateHeight(heightCm - 1)
                }
              }}
              style={{ touchAction: 'none', cursor: 'ns-resize', userSelect: 'none' }}
            >
              <div className="vr-ticks"></div>
              {RULER_TICKS.map((tick) => {
                const topPct = ((MAX_CM - tick) / (MAX_CM - MIN_CM)) * 100
                const labelText = unit === 'cm' ? `${tick}` : (tick / 2.54).toFixed(0)
                const isNear = Math.abs(tick - heightCm) <= 4
                return (
                  <span key={tick} className={`vr-lab${isNear ? ' on' : ''}`} style={{ top: `${topPct}%` }}>
                    {labelText}
                  </span>
                )
              })}
              <span className="vr-cur" style={{ top: `${cursorPct}%` }}>
                <i></i>
              </span>
            </div>
          </div>
        </div>

        <div className="ob-foot">
          <Link to="/onboarding-goalweight" className="btn btn-primary" onClick={() => void triggerHaptic('light')}>
            确定
          </Link>
          <span className="ob-skip">上下拖动标尺、滚轮或点击 ± 微调（140–210 cm）</span>
        </div>
      </div>
    </>
  )
}
