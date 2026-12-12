import { Link } from 'react-router-dom'
import { Statusbar } from '../components'
import { triggerHaptic } from '../lib/native'
import { oreaActions, useOreaStore } from '../lib/store'
import './onboarding-gender.css'

export default function OnboardingGender() {
  const gender = useOreaStore((s) => s.profile.gender)

  const selectGender = (next: 'female' | 'male') => {
    oreaActions.updateProfile({ gender: next })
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
            请选择你的性别
          </h1>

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
