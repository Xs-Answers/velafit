import { Link } from 'react-router-dom'
import { Statusbar } from '../components'
import { triggerHaptic } from '../lib/native'
import { velafitActions, useVelaFitStore } from '../lib/store'
import './onboarding-gender.css'

export default function OnboardingGender() {
  const profile = useVelaFitStore((s) => s.profile)
  const gender = profile.gender
  const goalType = profile.goalType ?? 'lose'
  const birthYear = Math.max(1950, Math.min(2012, 2026 - profile.age))

  const selectGender = (next: 'female' | 'male') => {
    velafitActions.updateProfile({ gender: next })
    void triggerHaptic('light')
  }

  return (
    <>
      <div className="ob p-onboarding-gender">
        <Statusbar />

        <div className="ob-head">
          <div className="ob-head-top">
            <Link to="/" className="dot-btn" aria-label="返回">
              <svg width="19" height="19" aria-hidden="true">
                <use href="/icons.svg#back"></use>
              </svg>
            </Link>
            <span className="ob-step">1/4</span>
          </div>
        </div>

        <div className="ob-body" style={{ justifyContent: 'flex-start', paddingTop: '6px' }}>
          <h1 className="ob-q" style={{ textAlign: 'center', fontSize: 'var(--fs-20)' }}>
            欢迎使用 VelaFit · 定制你的专属计划
          </h1>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {['📷 AI 识热', '📓 Nosh 手帐', '🏋️ 力量计划', '💗 心率洞察'].map((tag) => (
              <span
                key={tag}
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: 'rgba(11,26,51,0.06)',
                  color: 'var(--ink-soft)'
                }}
              >
                {tag}
              </span>
            ))}
          </div>

          <div className="people">
            <button
              type="button"
              className={`person${gender === 'female' ? ' pick on' : ''}`}
              aria-pressed={gender === 'female'}
              onClick={() => selectGender('female')}
              style={{
                border: 'none',
                background: gender === 'female' ? 'var(--surface)' : 'transparent',
                boxShadow: gender === 'female' ? 'inset 0 0 0 2px var(--primary)' : 'none',
                cursor: 'pointer',
                font: 'inherit'
              }}
            >
              <svg viewBox="0 0 168 168" aria-hidden="true">
                <ellipse cx="84" cy="150" rx="52" ry="9" fill="rgba(11,26,51,.06)" />
                <path d="M52 150c0-24 14-38 32-38s32 14 32 38z" fill="#F7AFC6" />
                <path d="M68 116h32v14H68z" fill="#F6D3BE" />
                <circle cx="84" cy="86" r="34" fill="#F8DCC8" />
                <path
                  d="M50 84c0-22 15-36 34-36s34 14 34 36c0 8-3 12-6 12-2-12-6-16-10-16-6 0-8 6-18 6s-14-6-20-6c-4 0-8 4-10 16-3 0-4-4-4-12Z"
                  fill="#2E2A2B"
                />
                <circle cx="72" cy="88" r="2.6" fill="#2E2A2B" />
                <circle cx="96" cy="88" r="2.6" fill="#2E2A2B" />
                <path d="M78 98c3.6 3 8.4 3 12 0" stroke="#2E2A2B" strokeWidth="2.4" strokeLinecap="round" fill="none" />
                <circle cx="64" cy="96" r="5" fill="#F5A7A7" opacity=".55" />
                <circle cx="104" cy="96" r="5" fill="#F5A7A7" opacity=".55" />
              </svg>
              <b>
                女性 <span aria-hidden="true">♀</span>
              </b>
            </button>

            <button
              type="button"
              className={`person${gender === 'male' ? ' on' : ''}`}
              aria-pressed={gender === 'male'}
              onClick={() => selectGender('male')}
              style={{
                border: 'none',
                background: gender === 'male' ? 'var(--surface)' : 'transparent',
                boxShadow: gender === 'male' ? 'inset 0 0 0 2px var(--primary)' : 'none',
                cursor: 'pointer',
                font: 'inherit'
              }}
            >
              <svg viewBox="0 0 168 168" aria-hidden="true">
                <ellipse cx="84" cy="150" rx="52" ry="9" fill="rgba(11,26,51,.06)" />
                <path d="M52 150c0-24 14-38 32-38s32 14 32 38z" fill="#CBD5F0" />
                <path d="M68 116h32v14H68z" fill="#F6D3BE" />
                <circle cx="84" cy="86" r="34" fill="#F8DCC8" />
                <path
                  d="M50 84c0-22 15-36 34-36s34 14 34 36c0 3 0 5-1 5-3-13-9-18-15-18-7 0-9 5-18 5s-13-5-19-5c-6 0-11 5-14 18-1 0-1-2-1-5Z"
                  fill="#2E2A2B"
                />
                <path d="M52 74h64v7H52z" fill="#F5C542" />
                <circle cx="72" cy="90" r="2.6" fill="#2E2A2B" />
                <circle cx="96" cy="90" r="2.6" fill="#2E2A2B" />
                <path d="M78 100c3.6 3 8.4 3 12 0" stroke="#2E2A2B" strokeWidth="2.4" strokeLinecap="round" fill="none" />
                <circle cx="64" cy="98" r="5" fill="#F5A7A7" opacity=".45" />
                <circle cx="104" cy="98" r="5" fill="#F5A7A7" opacity=".45" />
              </svg>
              <b>
                男性 <span aria-hidden="true">♂</span>
              </b>
            </button>
          </div>

          {/* 出生年份 + 核心目标 4 选 1 */}
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12, marginTop: 14 }}>
            <div
              className="card"
              style={{
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>出生年份（{profile.age} 岁）</span>
              <input
                type="range"
                min={1965}
                max={2010}
                value={birthYear}
                onChange={(e) => {
                  const yr = Number(e.target.value)
                  velafitActions.updateProfile({ age: Math.max(14, 2026 - yr) })
                }}
                style={{ width: 130, accentColor: 'var(--primary)' }}
              />
              <b className="num" style={{ fontSize: 14, color: 'var(--primary)' }}>{birthYear}</b>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
              {(
                [
                  ['lose', '🔥 减重'],
                  ['maintain', '⚖️ 维持'],
                  ['gain', '🍚 增重'],
                  ['muscle', '💪 增肌']
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    void triggerHaptic('tick')
                    velafitActions.updateProfile({ goalType: k })
                  }}
                  style={{
                    height: 36,
                    borderRadius: 12,
                    border: goalType === k ? '1.5px solid var(--primary)' : '1px solid var(--line)',
                    background: goalType === k ? 'var(--primary-soft)' : 'var(--surface)',
                    color: goalType === k ? 'var(--primary)' : 'var(--ink-soft)',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="ob-foot">
          <Link to="/onboarding-height" className="btn btn-primary" onClick={() => void triggerHaptic('light')}>
            确定
          </Link>
          <span className="ob-skip">性别会参与基础代谢与每日推荐摄入量的计算，之后可以在设置里修改</span>
        </div>
      </div>
    </>
  )
}
