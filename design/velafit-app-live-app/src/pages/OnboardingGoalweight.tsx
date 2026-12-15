import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Statusbar } from '../components'
import { openAndroidHealthConnect, triggerHaptic } from '../lib/native'
import { computeTargets, velafitActions, useVelaFitStore } from '../lib/store'
import './onboarding-goalweight.css'

const MIN_KG = 40.0
const MAX_KG = 120.0

function snapHalfKg(v: number) {
  const clamped = Math.max(MIN_KG, Math.min(MAX_KG, v))
  return Math.round(clamped * 2) / 2
}

export default function OnboardingGoalweight() {
  const navigate = useNavigate()
  const profile = useVelaFitStore((s) => s.profile)
  const goalKg = profile.goalWeightKg
  const weeklyPace = profile.weeklyPaceKg ?? 0.5
  const [generating, setGenerating] = useState(false)
  const targets = useMemo(() => computeTargets(profile), [profile])

  const dragRef = useRef<{ active: boolean; startX: number; startKg: number }>({
    active: false,
    startX: 0,
    startKg: goalKg
  })

  const updateGoal = (nextRaw: number) => {
    const next = snapHalfKg(nextRaw)
    if (next !== goalKg) {
      velafitActions.updateProfile({ goalWeightKg: next })
      void triggerHaptic('tick')
    }
  }

  const diff = Math.round((goalKg - profile.currentWeightKg) * 10) / 10
  const diffLabel = `${diff > 0 ? '+' : ''}${diff.toFixed(1)} kg`

  const hM = profile.heightCm / 100
  const goalBmi = Math.round((goalKg / (hM * hM)) * 10) / 10
  const goalBmiLabel = goalBmi < 18.5 ? '偏瘦' : goalBmi < 24 ? '标准' : goalBmi < 28 ? '超重' : '肥胖'

  // Dynamic centered ticks around goalKg so cursor at 50% is always pixel-aligned
  const centerInt = Math.round(goalKg)
  const visibleTicks = Array.from({ length: 7 }, (_, i) => centerInt - 3 + i).filter(
    (v) => v >= MIN_KG && v <= MAX_KG
  )
  const tickOffsetPx = -((goalKg % 1) * 18)

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { active: true, startX: e.clientX, startKg: goalKg }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return
    const deltaKg = (dragRef.current.startX - e.clientX) / 28
    updateGoal(dragRef.current.startKg + deltaKg)
  }

  const handlePointerUp = () => {
    dragRef.current.active = false
  }

  return (
    <>
      <div className="ob p-onboarding-goalweight">
        <Statusbar />

        <div className="ob-head">
          <div className="ob-head-top">
            <Link to="/onboarding-height" className="dot-btn" aria-label="返回" data-back="">
              <svg width="19" height="19" aria-hidden="true">
                <use href="/icons.svg#back"></use>
              </svg>
            </Link>
            <span className="ob-step">3/4</span>
          </div>
        </div>

        <div className="gbody">
          <h1 className="ob-q" style={{ textAlign: 'center', fontSize: 'var(--fs-20)', margin: '0' }}>
            设置你的目标体重，向着更好的自己出发！
          </h1>

          <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginTop: 22 }}>
            <button
              type="button"
              className="dot-btn"
              aria-label="减少 0.5 千克"
              onClick={() => updateGoal(goalKg - 0.5)}
            >
              −
            </button>
            <div className="gbig" style={{ margin: 0 }}>
              <b>{goalKg.toFixed(1)}</b>
              <span>kg</span>
            </div>
            <button
              type="button"
              className="dot-btn"
              aria-label="增加 0.5 千克"
              onClick={() => updateGoal(goalKg + 0.5)}
            >
              +
            </button>
          </div>

          <div
            className="hrule"
            role="slider"
            aria-label="目标体重标尺"
            aria-valuemin={MIN_KG}
            aria-valuemax={MAX_KG}
            aria-valuenow={goalKg}
            tabIndex={0}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                e.preventDefault()
                updateGoal(goalKg + 0.5)
              } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                e.preventDefault()
                updateGoal(goalKg - 0.5)
              }
            }}
            style={{ overflow: 'hidden', touchAction: 'none', cursor: 'ew-resize', userSelect: 'none' }}
          >
            <div className="hr-ticks" style={{ backgroundPositionX: `${tickOffsetPx}px` }}></div>
            <span className="hr-pill" style={{ left: '50%' }}>
              {diffLabel}
            </span>
            <span className="hr-cur" style={{ left: '50%' }}></span>
            {visibleTicks.map((val) => {
              const leftPct = 50 + (val - goalKg) * 18
              const isExact = Math.abs(val - goalKg) < 0.26
              return (
                <span key={val} className={`hr-num${isExact ? ' on' : ''}`} style={{ left: `${leftPct}%` }}>
                  {val}
                </span>
              )
            })}
          </div>

          <input
            type="range"
            aria-label="目标体重滑杆"
            min={MIN_KG}
            max={MAX_KG}
            step={0.5}
            value={goalKg}
            onChange={(e) => updateGoal(Number(e.target.value))}
            style={{ width: '100%', marginTop: 8, accentColor: 'var(--primary)' }}
          />

          <section className="suggest">
            <span className="suggest-k">每周减重 / 增重节奏（{weeklyPace.toFixed(1)} kg / 周）</span>
            <input
              type="range"
              min={0.1}
              max={1.5}
              step={0.1}
              value={weeklyPace}
              onChange={(e) => {
                void triggerHaptic('tick')
                velafitActions.updateProfile({ weeklyPaceKg: Number(e.target.value) })
              }}
              style={{ width: '100%', accentColor: 'var(--primary)', margin: '6px 0' }}
            />
            <span className="suggest-k">健康建议区间（基于身高 {profile.heightCm} cm）：</span>
            <span className="suggest-v">
              {targets.suggestedRange[0].toFixed(1)} kg - {targets.suggestedRange[1].toFixed(1)} kg
            </span>
            <p>
              当前体重 {profile.currentWeightKg.toFixed(1)} kg，每日推荐摄入上限{' '}
              <b>{targets.kcalLimit.toLocaleString()} kcal</b> · 预计{' '}
              <b>{Math.max(2, Math.ceil(Math.abs(profile.currentWeightKg - goalKg) / Math.max(0.1, weeklyPace)))} 周</b> 达成。
            </p>
            <button
              type="button"
              className="btn btn-soft"
              style={{ height: 34, fontSize: 12, marginTop: 8, width: '100%' }}
              onClick={async () => {
                void triggerHaptic('light')
                velafitActions.updateProfile({ healthConnectSynced: true })
                await openAndroidHealthConnect()
              }}
            >
              ❤️ 一键授权 Health Connect 同步步数与睡眠
            </button>
          </section>

          <p className="ob-note" style={{ alignSelf: 'stretch', marginTop: '14px' }}>
            <svg aria-hidden="true">
              <use href="/icons.svg#info"></use>
            </svg>
            目标体重指数（BMI）：{goalBmi.toFixed(1)} · {goalBmiLabel}（当前 {targets.bmi.toFixed(1)} · {targets.bmiLabel}
            ）。最佳称重时间是每天早上起床后、进食前。
          </p>
        </div>

        <div className="ob-foot">
          <button
            type="button"
            className="btn btn-primary"
            disabled={generating}
            onClick={() => {
              void triggerHaptic('success')
              setGenerating(true)
              window.setTimeout(() => {
                navigate('/onboarding-activity')
              }, 700)
            }}
          >
            {generating ? '✨ 正在生成你的专属热量与训练计划…' : '确定并继续'}
          </button>
        </div>
      </div>
    </>
  )
}
