import { Link } from 'react-router-dom'
import { Statusbar } from '../components'
import './onboarding-goalweight.css'

export default function OnboardingGoalweight() {
  return (
    <>
<div className="ob p-onboarding-goalweight">
  <Statusbar />

  <div className="ob-head">
    <div className="ob-head-top">
      <Link to="/onboarding-height" className="dot-btn"  aria-label="返回" data-back="">
        <svg width="19" height="19" aria-hidden="true"><use href="/icons.svg#back"></use></svg>
      </Link>
      <span className="ob-step">6/9</span>
    </div>
  </div>

  <div className="gbody">
    <h1 className="ob-q" style={{ textAlign: 'center', fontSize: 'var(--fs-20)', margin: '0' }}>设置你的目标体重，向着更好的自己出发！</h1>

    <div className="gbig"><b>65.0</b><span>kg</span></div>

    <div className="hrule" aria-hidden="true">
      <div className="hr-ticks"></div>
      <span className="hr-pill" style={{ left: '44%' }}>-3.4 kg</span>
      <span className="hr-cur" style={{ left: '44%' }}></span>
      <span className="hr-num" style={{ left: '6%' }}>62</span>
      <span className="hr-num" style={{ left: '25%' }}>63</span>
      <span className="hr-num" style={{ left: '44%' }}>64</span>
      <span className="hr-num" style={{ left: '63%' }}>65</span>
      <span className="hr-num" style={{ left: '82%' }}>66</span>
      <span className="hr-num" style={{ left: '96%' }}>67</span>
    </div>

    <section className="suggest">
      <span className="suggest-k">建议区间：</span>
      <span className="suggest-v">56.7 kg - 73.5 kg</span>
      <p>该范围基于你的身体数据与健康指南计算得出，供你参考。Orea 会基于你的目标为你生成可执行的计划，辅助你达成目标体重。</p>
    </section>

    <p className="ob-note" style={{ alignSelf: 'stretch', marginTop: '14px' }}>
      <svg aria-hidden="true"><use href="/icons.svg#info"></use></svg>
      体重指数（BMI）：22.3 · 标准。最佳称重时间是每天早上起床后、进食前。
    </p>
  </div>

  <div className="ob-foot">
    <Link to="/onboarding-activity" className="btn btn-primary" >确定</Link>
  </div>
</div>
    </>
  )
}
