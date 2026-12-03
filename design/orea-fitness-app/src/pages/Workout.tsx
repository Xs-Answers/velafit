import { Link } from 'react-router-dom'
import { Statusbar, Tabbar, SectionHead } from '../components'
import './workout.css'

export default function Workout() {
  return (
    <>
<div className="screen p-workout">
  <Statusbar />

  <div className="topbar">
    <div className="topbar-row">
      <h1 className="page-title">运动</h1>
      <div className="top-actions">
        <Link to="/insights" className="dot-btn"  aria-label="训练分布">
          <svg width="19" height="19" aria-hidden="true"><use href="/icons.svg#chart"></use></svg>
        </Link>
        <Link to="/workout" className="dot-btn"  aria-label="分享计划">
          <svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#share"></use></svg>
        </Link>
      </div>
    </div>
    <nav className="tabs" aria-label="训练分栏">
      <Link to="/workout" >健身记录</Link>
      <Link to="/workout"  aria-current="page">训练计划</Link>
      <Link to="/library" >全部动作</Link>
    </nav>
  </div>

  <main className="content">
    <section className="card plan">
      <div className="plan-top">
        <div className="plan-name">
          <b>三分化训练</b>
          <span>第 3 周 · 每周 4 练 · 共 8 周</span>
        </div>
        <div className="plan-progress"><b>9</b><span>/ 32 次</span></div>
      </div>
      <div className="bar"><i style={{ width: '28%' }}></i></div>
    </section>

    <section className="card today">
      <div className="hero-main">
        <img className="hero-img" src="/assets/ex-barbell.png" alt="杠铃" />
        <div className="hero-body">
          <h3>背部训练日</h3>
          <span className="hero-meta">4 个动作 · 16 组 · 约 65 分钟</span>
          <div className="hero-tags">
            <span className="chip">背部</span>
            <span className="chip">中级</span>
          </div>
        </div>
      </div>
      <Link to="/session" className="btn btn-primary btn-block" >
        <svg width="17" height="17" aria-hidden="true"><use href="/icons.svg#play"></use></svg>
        开始训练
      </Link>
    </section>

    <section className="card stats">
      <div className="stat"><b>3</b><span>本周已运动</span></div>
      <div className="stat"><b>12.4<span style={{ fontSize: 'var(--fs-12)' }}>t</span></b><span>总容量</span></div>
      <div className="stat"><b>3<span style={{ fontSize: 'var(--fs-12)' }}>h</span>12<span style={{ fontSize: 'var(--fs-12)' }}>m</span></b><span>训练时长</span></div>
    </section>

    <SectionHead title="今日动作" href="workout.html" more="换一个动作" />
    <section className="card ex-list">
      <Link to="/exercise" className="ex" >
        <span className="ex-no">01</span>
        <span className="ex-thumb"><img src="/assets/ex-barbell.png" alt="" /></span>
        <span className="ex-body">
          <span className="ex-name">杠铃划船</span>
          <span className="ex-meta">4 组 × 10 次<i></i>背部</span>
        </span>
        <svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
      </Link>
      <Link to="/exercise" className="ex" >
        <span className="ex-no">02</span>
        <span className="ex-thumb"><img src="/assets/ex-stretch.png" alt="" /></span>
        <span className="ex-body">
          <span className="ex-name">高位下拉</span>
          <span className="ex-meta">4 组 × 12 次<i></i>背阔肌</span>
        </span>
        <svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
      </Link>
      <Link to="/exercise" className="ex" >
        <span className="ex-no">03</span>
        <span className="ex-thumb"><img src="/assets/ex-dumbbell.png" alt="" /></span>
        <span className="ex-body">
          <span className="ex-name">单臂哑铃划船</span>
          <span className="ex-meta">4 组 × 10 次<i></i>背阔肌</span>
        </span>
        <svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
      </Link>
      <Link to="/exercise" className="ex" >
        <span className="ex-no">04</span>
        <span className="ex-thumb"><img src="/assets/ex-rope.png" alt="" /></span>
        <span className="ex-body">
          <span className="ex-name">面拉</span>
          <span className="ex-meta">4 组 × 15 次<i></i>三角肌后束</span>
        </span>
        <svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
      </Link>
    </section>

    <section className="card next">
      <span className="next-ic"><svg aria-hidden="true"><use href="/icons.svg#calendar"></use></svg></span>
      <div className="next-body">
        <b>下个训练日：明天</b>
        <span>第三天 · 练胸日 · 4 个动作</span>
      </div>
      <svg width="15" height="15" style={{ color: 'var(--muted-2)' }} aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
    </section>

    <section className="card links">
      <Link to="/plan-editor" className="link-row" >创建训练计划<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></Link>
      <Link to="/workout" className="link-row" >生成智能训练计划<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></Link>
      <Link to="/workout" className="link-row" >通过分享码导入计划<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></Link>
    </section>
  </main>

  <Tabbar active="workout" />
</div>
    </>
  )
}
