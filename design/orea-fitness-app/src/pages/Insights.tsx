import { Link } from 'react-router-dom'
import { Statusbar, Tabbar, SectionHead } from '../components'
import './insights.css'

export default function Insights() {
  return (
    <>
<div className="screen p-insights">
  <Statusbar />

  <div className="topbar">
    <div className="topbar-row">
      <Link to="/" className="dot-btn"  aria-label="返回" data-back="">
        <svg width="19" height="19" aria-hidden="true"><use href="/icons.svg#back"></use></svg>
      </Link>
      <span className="nav-title">数据洞察</span>
      <Link to="/insights" className="dot-btn"  aria-label="导出数据">
        <svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#share"></use></svg>
      </Link>
    </div>
    <div className="segmented" role="tablist" aria-label="周期">
      <Link to="/insights"  aria-current="true">按周</Link>
      <Link to="/insights" >按月</Link>
      <Link to="/insights" >按年</Link>
    </div>
  </div>

  <main className="content">
    <section className="card trend">
      <div className="trend-top">
        <div className="trend-k">
          <span>体重 · 本周</span>
          <div className="trend-v"><b>68.4</b><i>kg</i></div>
        </div>
        <span className="delta">↓ 0.6 kg 对比上周</span>
      </div>
      <svg className="chart" viewBox="0 0 320 116" preserveAspectRatio="none" aria-label="近七周体重趋势">
        <defs>
          <linearGradient id="wg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#6b85f8" stop-opacity=".22"/>
            <stop offset="100%" stop-color="#6b85f8" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <line x1="0" y1="30" x2="320" y2="30" stroke="rgba(11,26,51,.10)" stroke-dasharray="4 4"/>
        <path d="M6 32 L58 40 L110 34 L162 52 L214 58 L266 50 L314 66 L314 116 L6 116 Z" fill="url(#wg)"/>
        <path d="M6 32 L58 40 L110 34 L162 52 L214 58 L266 50 L314 66" fill="none" stroke="#6b85f8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="314" cy="66" r="4.5" fill="#fff" stroke="#6b85f8" stroke-width="2.6"/>
      </svg>
      <div className="axis"><span>8/07</span><span>8/14</span><span>8/21</span><span>8/28</span><span>9/04</span><span>9/11</span><span>今天</span></div>
      <div className="axis" style={{ color: 'var(--muted)' }}><span>初始体重 72.0 kg · 目标体重 65.0 kg · 距离目标还有 3.4 kg</span></div>
    </section>

    <section className="card kcal">
      <div className="kcal-head">
        <b>摄入与消耗</b>
        <span>本周日均 1,702 kcal</span>
      </div>
      <div className="bars">
        <div className="bg"><div className="pair"><i className="in" style={{ height: '76%' }}></i><i className="out" style={{ height: '48%' }}></i></div><em>一</em></div>
        <div className="bg"><div className="pair"><i className="in" style={{ height: '88%' }}></i><i className="out" style={{ height: '62%' }}></i></div><em>二</em></div>
        <div className="bg"><div className="pair"><i className="in" style={{ height: '64%' }}></i><i className="out" style={{ height: '34%' }}></i></div><em>三</em></div>
        <div className="bg"><div className="pair"><i className="in" style={{ height: '82%' }}></i><i className="out" style={{ height: '74%' }}></i></div><em>四</em></div>
        <div className="bg"><div className="pair"><i className="in" style={{ height: '26%' }}></i><i className="out" style={{ height: '12%' }}></i></div><em>五</em></div>
        <div className="bg"><div className="pair"><i className="in" style={{ height: '22%' }}></i><i className="out" style={{ height: '14%' }}></i></div><em>六</em></div>
        <div className="bg"><div className="pair"><i className="in" style={{ height: '24%' }}></i><i className="out" style={{ height: '18%' }}></i></div><em>日</em></div>
      </div>
      <div className="kcal-legend">
        <span><em style={{ background: 'var(--c-food)' }}></em>摄入热量</span>
        <span><em style={{ background: 'var(--primary)' }}></em>消耗热量</span>
      </div>
    </section>

    <SectionHead title="训练分布" href="workout.html" more="本周" />
    <section className="card dist">
      <div className="drow"><span className="drow-k">背部</span><div className="bar"><i style={{ width: '88%', background: 'var(--i3)' }}></i></div><span className="drow-n">12 组</span></div>
      <div className="drow"><span className="drow-k">胸部</span><div className="bar"><i style={{ width: '66%', background: 'var(--i2)' }}></i></div><span className="drow-n">9 组</span></div>
      <div className="drow"><span className="drow-k">腿部</span><div className="bar"><i style={{ width: '100%', background: 'var(--i5)' }}></i></div><span className="drow-n">14 组</span></div>
      <div className="drow"><span className="drow-k">肩部</span><div className="bar"><i style={{ width: '44%', background: 'var(--i1)' }}></i></div><span className="drow-n">6 组</span></div>
      <div className="drow"><span className="drow-k">核心</span><div className="bar"><i style={{ width: '22%', background: 'var(--i4)' }}></i></div><span className="drow-n">3 组</span></div>
    </section>

    <section className="ai">
      <span className="ai-ic"><svg aria-hidden="true"><use href="/icons.svg#spark"></use></svg></span>
      <div className="ai-body">
        <h4>AI 饮食洞察</h4>
        <p>本周有 3 天热量缺口超过 500 kcal，蛋白质平均达标 92%。体重下降 0.6 kg 属于健康速度，建议把缺口控制在 300–400 kcal，避免肌肉量流失。</p>
      </div>
    </section>

  </main>

  <Tabbar active="home" />
</div>
    </>
  )
}
