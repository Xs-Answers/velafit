import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Statusbar } from '../components'
import { triggerHaptic } from '../lib/native'
import { computeTargets, velafitActions, useVelaFitStore, type UserProfile } from '../lib/store'
import './onboarding-activity.css'

const ACTIVITY_OPTIONS: { key: UserProfile['activityLevel']; title: string; desc: string }[] = [
  {
    key: 'sedentary',
    title: '基本不活跃',
    desc: '整天大部分时间都坐着，通常每天步行不足 5,000 步'
  },
  {
    key: 'light',
    title: '轻度活跃',
    desc: '全天偶尔活动，通常每天步行 5,000 至 8,000 步'
  },
  {
    key: 'moderate',
    title: '中度活跃',
    desc: '大部分时间处于活动状态，通常每天步行 8,000 至 15,000 步'
  },
  {
    key: 'active',
    title: '非常活跃',
    desc: '经常活动或从事体力劳动，每天步数超过 15,000 步'
  }
]

export default function OnboardingActivity() {
  const profile = useVelaFitStore((s) => s.profile)
  const targets = useMemo(() => computeTargets(profile), [profile])

  const selectLevel = (level: UserProfile['activityLevel']) => {
    velafitActions.updateProfile({ activityLevel: level })
    void triggerHaptic('light')
  }

  return (
    <>
      <div className="ob p-onboarding-activity">
        <Statusbar />

        <div className="ob-head">
          <div className="topbar-row" style={{ justifyContent: 'space-between' }}>
            <Link to="/onboarding-goalweight" className="dot-btn" aria-label="返回" data-back="">
              <svg width="19" height="19" aria-hidden="true">
                <use href="/icons.svg#back"></use>
              </svg>
            </Link>
            <span
              className="ob-step"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                height: 26,
                padding: '0 9px',
                borderRadius: 8,
                background: 'var(--surface-3)',
                color: 'var(--muted)',
                fontFamily: 'var(--font-num)',
                fontSize: 'var(--fs-12)',
                fontWeight: 600
              }}
            >
              4/4
            </span>
          </div>
          <div className="ob-bar" aria-label="第 4 步，共 4 步">
            <i className="on"></i>
            <i className="on"></i>
            <i className="on"></i>
            <i className="on"></i>
          </div>
        </div>

        <main className="ob-body">
          <h1 className="ob-q">你的日常活动量处于什么水平？</h1>
          <p className="ob-sub">VelaFit 会根据你的活动水平设定每日消耗与步数目标，之后可以随时调整。</p>

          <div className="opts" role="radiogroup" aria-label="日常活动量">
            {ACTIVITY_OPTIONS.map((opt) => {
              const active = profile.activityLevel === opt.key
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`ob-opt${active ? ' on' : ''}`}
                  onClick={() => selectLevel(opt.key)}
                  style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }}
                >
                  <span className="ob-opt-body">
                    <b>{opt.title}</b>
                    <span>{opt.desc}</span>
                  </span>
                  <span className="ob-check">
                    <svg aria-hidden="true">
                      <use href="/icons.svg#check"></use>
                    </svg>
                  </span>
                </button>
              )
            })}
          </div>

          <div className="step-foot">
            <span className="mini">
              预计每日步数目标 <em>{targets.stepsGoal.toLocaleString()}</em> 步
            </span>
            <span className="mini">
              每日消耗目标 <em>{targets.burnGoal.toLocaleString()}</em> kcal
            </span>
          </div>

          <p className="ob-note">
            <svg aria-hidden="true">
              <use href="/icons.svg#info"></use>
            </svg>
            每日推荐摄入上限 <b>{targets.kcalLimit.toLocaleString()} kcal</b>（TDEE {targets.tdee.toLocaleString()} kcal）。目标会随着你的活动情况定期更新，你也可以随时在「我的」中手动调整。
          </p>
        </main>

        <div className="ob-foot">
          <Link to="/" className="btn btn-primary" onClick={() => void triggerHaptic('success')}>
            完成
          </Link>
        </div>
      </div>
    </>
  )
}
