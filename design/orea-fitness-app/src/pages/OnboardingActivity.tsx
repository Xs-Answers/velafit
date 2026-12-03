import { Link } from 'react-router-dom'
import { Statusbar } from '../components'
import './onboarding-activity.css'

export default function OnboardingActivity() {
  return (
    <>
<div className="ob p-onboarding-activity">
  <Statusbar />

  <div className="ob-head">
    <div className="topbar-row" style={{ justifyContent: 'flex-start' }}>
      <Link to="/onboarding-goalweight" className="dot-btn"  aria-label="返回" data-back="">
        <svg width="19" height="19" aria-hidden="true"><use href="/icons.svg#back"></use></svg>
      </Link>
    </div>
    <div className="ob-bar" aria-label="第 8 步，共 9 步">
      <i className="on"></i><i className="on"></i><i className="on"></i><i className="on"></i><i className="on"></i><i className="on"></i><i className="on"></i><i className="on"></i><i></i>
    </div>
  </div>

  <main className="ob-body">
    <h1 className="ob-q">你的日常活动量处于什么水平？</h1>
    <p className="ob-sub">Orea 会根据你的活动水平设定每日消耗与步数目标，之后可以随时调整。</p>

    <div className="opts">
      <Link to="/onboarding-activity" className="ob-opt" >
        <span className="ob-opt-body">
          <b>基本不活跃</b>
          <span>整天大部分时间都坐着，通常每天步行不足 5,000 步</span>
        </span>
        <span className="ob-check"><svg aria-hidden="true"><use href="/icons.svg#check"></use></svg></span>
      </Link>
      <Link to="/onboarding-activity" className="ob-opt on"  aria-current="true">
        <span className="ob-opt-body">
          <b>轻度活跃</b>
          <span>全天偶尔活动，通常每天步行 5,000 至 8,000 步</span>
        </span>
        <span className="ob-check"><svg aria-hidden="true"><use href="/icons.svg#check"></use></svg></span>
      </Link>
      <Link to="/onboarding-activity" className="ob-opt" >
        <span className="ob-opt-body">
          <b>中度活跃</b>
          <span>大部分时间处于活动状态，通常每天步行 8,000 至 15,000 步</span>
        </span>
        <span className="ob-check"><svg aria-hidden="true"><use href="/icons.svg#check"></use></svg></span>
      </Link>
      <Link to="/onboarding-activity" className="ob-opt" >
        <span className="ob-opt-body">
          <b>非常活跃</b>
          <span>经常活动或从事体力劳动，每天步数超过 15,000 步</span>
        </span>
        <span className="ob-check"><svg aria-hidden="true"><use href="/icons.svg#check"></use></svg></span>
      </Link>
    </div>

    <div className="step-foot">
      <span className="mini">预计每日步数目标 <em>7,500</em> 步</span>
      <span className="mini">每日消耗目标 <em>520</em> kcal</span>
    </div>

    <p className="ob-note">
      <svg aria-hidden="true"><use href="/icons.svg#info"></use></svg>
      保持适度活动有助于改善身体状态。目标会随着你近期的活动情况定期更新，你也可以手动调整。
    </p>
  </main>

  <div className="ob-foot">
    <Link to="/" className="btn btn-primary" >完成</Link>
  </div>
</div>
    </>
  )
}
