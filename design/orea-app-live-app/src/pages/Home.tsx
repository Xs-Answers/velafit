import { Link } from 'react-router-dom'
import { Statusbar, Tabbar, SectionHead } from '../components'
import './home.css'

export default function Home() {
  return (
    <>
<div className="screen p-home">
  <Statusbar />

  <div className="topbar">
    <div className="topbar-row">
      <div className="greet">
        <span className="date">9 月 18 日 周五</span>
        <h1 className="page-title">今天</h1>
      </div>
      <div className="top-actions">
        <Link to="/insights" className="dot-btn"  aria-label="数据趋势">
          <svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#trend"></use></svg>
        </Link>
        <Link to="/me" className="avatar"  aria-label="我的">YS</Link>
      </div>
    </div>
    <div className="segmented" role="tablist" aria-label="周期">
      <Link to="/"  aria-current="true">按天</Link>
      <Link to="/insights" >按周</Link>
      <Link to="/insights" >按月</Link>
    </div>
  </div>

  <main className="content">
    <div className="wk" aria-label="本周">
      <Link to="/nutrition" className="wk-d" ><b>一</b><span>14</span></Link>
      <Link to="/nutrition" className="wk-d" ><b>二</b><span>15</span></Link>
      <Link to="/nutrition" className="wk-d" ><b>三</b><span>16</span></Link>
      <Link to="/nutrition" className="wk-d" ><b>四</b><span>17</span></Link>
      <Link to="/nutrition" className="wk-d today"  aria-current="date"><b>五</b><span>18</span></Link>
      <Link to="/nutrition" className="wk-d" ><b>六</b><span>19</span></Link>
      <Link to="/nutrition" className="wk-d" ><b>日</b><span>20</span></Link>
    </div>

    <section className="card hero">
      <div className="hero-top">
        <div className="ring-wrap">
          <svg viewBox="0 0 160 160" aria-hidden="true">
            <defs>
              <linearGradient id="ringgrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#8fa5ff"/>
                <stop offset="60%" stop-color="#6b85f8"/>
                <stop offset="100%" stop-color="#4a63d8"/>
              </linearGradient>
            </defs>
            <circle className="ring-track" cx="80" cy="80" r="66"></circle>
            <circle className="ring-val" cx="80" cy="80" r="66" stroke-dasharray="414.7" stroke-dashoffset="57.4"></circle>
          </svg>
          <div className="ring-center">
            <span className="lbl">还可以吃</span>
            <span className="val num">270</span>
            <span className="unit">kcal</span>
          </div>
        </div>
        <div className="hero-stats">
          <div className="hs">
            <span className="hs-lbl">摄入热量</span>
            <span className="hs-line"><span className="hs-val num">1,680</span><span className="hs-unit">kcal</span></span>
            <div className="bar"><i style={{ width: '86%' }}></i></div>
          </div>
          <div className="hs">
            <span className="hs-lbl">热量消耗</span>
            <span className="hs-line"><span className="hs-val num">720</span><span className="hs-unit">kcal</span></span>
            <div className="bar"><i className="burn" style={{ width: '52%' }}></i></div>
          </div>
        </div>
      </div>
      <div className="hero-foot">
        <span>热量摄入（上限 <b>1,950</b> kcal）</span>
        <span>今日目标 <b>1,380</b> kcal</span>
      </div>
    </section>

    <section className="card macros" aria-label="每日营养预算">
      <div className="m">
        <span className="m-name">碳水</span>
        <div className="m-top"><span className="m-val num">186</span><span className="m-max">/ 220 g</span></div>
        <div className="bar"><i className="carb" style={{ width: '85%' }}></i></div>
      </div>
      <div className="m">
        <span className="m-name">蛋白质</span>
        <div className="m-top"><span className="m-val num">108</span><span className="m-max">/ 120 g</span></div>
        <div className="bar"><i className="pro" style={{ width: '90%' }}></i></div>
      </div>
      <div className="m">
        <span className="m-name">脂肪</span>
        <div className="m-top"><span className="m-val num">56</span><span className="m-max">/ 60 g</span></div>
        <div className="bar"><i className="fat" style={{ width: '93%' }}></i></div>
      </div>
    </section>

    <SectionHead title="今日训练" href="workout.html" more="查看计划" />
    <section className="card train">
      <div className="train-main">
        <img className="train-img" src="/assets/ex-barbell.png" alt="杠铃" />
        <div className="train-body">
          <h3>背部训练日</h3>
          <span className="train-meta">4 个动作 · 16 组 · 约 65 分钟</span>
          <span className="train-next">下个训练日：明天 · 第三天：练胸日</span>
        </div>
      </div>
      <Link to="/workout" className="btn btn-primary btn-block" >
        <svg width="17" height="17" aria-hidden="true"><use href="/icons.svg#play"></use></svg>
        开始训练
      </Link>
    </section>

    <SectionHead title="今日进度" href="insights.html" more="全部数据" />
    <section className="metrics">
      <Link to="/insights" className="metric" >
        <div className="metric-head">
          <span className="metric-ic ic-run"><svg aria-hidden="true"><use href="/icons.svg#steps"></use></svg></span>
          <span className="metric-name">步数</span>
        </div>
        <div className="metric-val"><b>6,842</b><span>/ 8,000 步</span></div>
        <div className="bar"><i className="run" style={{ width: '86%' }}></i></div>
      </Link>
      <Link to="/insights" className="metric" >
        <div className="metric-head">
          <span className="metric-ic ic-water"><svg aria-hidden="true"><use href="/icons.svg#water"></use></svg></span>
          <span className="metric-name">饮水</span>
        </div>
        <div className="metric-val"><b>1.4</b><span>/ 2.0 L</span></div>
        <div className="bar"><i className="water" style={{ width: '70%' }}></i></div>
      </Link>
      <Link to="/insights" className="metric" >
        <div className="metric-head">
          <span className="metric-ic ic-sleep"><svg aria-hidden="true"><use href="/icons.svg#sleep"></use></svg></span>
          <span className="metric-name">睡眠</span>
        </div>
        <div className="metric-val"><b>7<small style={{ fontSize: 'var(--fs-12)' }}>h</small>12<small style={{ fontSize: 'var(--fs-12)' }}>m</small></b><span>/ 8 小时</span></div>
        <div className="bar"><i className="sleep" style={{ width: '90%' }}></i></div>
      </Link>
      <Link to="/insights" className="metric" >
        <div className="metric-head">
          <span className="metric-ic ic-weight"><svg aria-hidden="true"><use href="/icons.svg#weight"></use></svg></span>
          <span className="metric-name">体重</span>
        </div>
        <div className="metric-val"><b>68.4</b><span>/ 目标 65.0 kg</span></div>
        <div className="bar"><i className="weight" style={{ width: '64%' }}></i></div>
      </Link>
    </section>

    <SectionHead title="运动记录" href="workout.html" more="全部" />
    <section className="card acts">
      <div className="act">
        <span className="act-ic walk"><svg aria-hidden="true"><use href="/icons.svg#steps"></use></svg></span>
        <div className="act-body">
          <span className="act-name">室外步行</span>
          <span className="act-meta">周四<i></i>24 分钟<i></i>2.73 km</span>
        </div>
        <div className="act-kcal">136<span>kcal</span></div>
      </div>
      <div className="act">
        <span className="act-ic strength"><svg aria-hidden="true"><use href="/icons.svg#dumbbell"></use></svg></span>
        <div className="act-body">
          <span className="act-name">传统力量训练</span>
          <span className="act-meta">周三<i></i>52 分钟<i></i>3,240 kg 总容量</span>
        </div>
        <div className="act-kcal">486<span>kcal</span></div>
      </div>
    </section>
  </main>

  <Tabbar active="home" />
</div>
    </>
  )
}
