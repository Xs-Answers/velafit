import { Link } from 'react-router-dom'
import { Statusbar } from '../components'
import './onboarding-height.css'

export default function OnboardingHeight() {
  return (
    <>
<div className="ob p-onboarding-height">
  <Statusbar />

  <div className="ob-head">
    <div className="ob-head-top">
      <Link to="/onboarding-gender" className="dot-btn"  aria-label="返回" data-back="">
        <svg width="19" height="19" aria-hidden="true"><use href="/icons.svg#back"></use></svg>
      </Link>
      <span className="ob-step">3/9</span>
    </div>
  </div>

  <div className="hbody">
    <h1 className="ob-q" style={{ textAlign: 'center', fontSize: 'var(--fs-20)', margin: '0 0 18px' }}>你的身高是多少？</h1>

    <div className="hunit">
      <div className="segmented" role="tablist" aria-label="单位">
        <Link to="/onboarding-height"  aria-current="true">厘米</Link>
        <Link to="/onboarding-height" >英寸</Link>
      </div>
    </div>

    <div className="hbig"><b>175</b><span>厘米</span></div>

    <div className="hstage">
      <div className="vruler" aria-hidden="true">
        <div className="vr-ticks"></div>
        <span className="vr-lab" style={{ top: '0' }}>190</span>
        <span className="vr-lab" style={{ top: '20%' }}>180</span>
        <span className="vr-lab on" style={{ top: '30%' }}>175</span>
        <span className="vr-lab" style={{ top: '40%' }}>170</span>
        <span className="vr-lab" style={{ top: '60%' }}>160</span>
        <span className="vr-lab" style={{ top: '80%' }}>150</span>
        <span className="vr-lab" style={{ top: '100%' }}>140</span>
        <span className="vr-cur" style={{ top: '30%' }}><i></i></span>
      </div>
    </div>
  </div>

  <div className="ob-foot">
    <Link to="/onboarding-goalweight" className="btn btn-primary" >确定</Link>
    <span className="ob-skip">身高会参与 BMI 与基础代谢的计算</span>
  </div>
</div>
    </>
  )
}
