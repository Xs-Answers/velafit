import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SectionHead, Statusbar } from '../components'
import './session.css'

type S = 'default' | 'rest' | 'done'

export default function Session({ forceState }: { forceState?: S } = {}) {
  const [params] = useSearchParams()
  const raw = params.get('state') ?? 'default'
  const state: S = forceState ?? (raw === 'rest' || raw === 'done' ? raw : 'default')
  const [left, setLeft] = useState(90)
  useEffect(() => {
    if (state !== 'rest') return
    const id = setInterval(() => setLeft((v) => (v > 0 ? v - 1 : 90)), 1000)
    return () => clearInterval(id)
  }, [state])
  const fmt = (v: number) => `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`
  return (
    <>
<div className="screen p-session" data-state={state}>
  <Statusbar />

  <div className="topbar">
    <div className="nav">
      <Link to="/workout" className="dot-btn"  aria-label="放弃训练" data-back="">
        <svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#close"></use></svg>
      </Link>
      <div className="nav-mid">
        <span className="nav-title-sm">背部训练日</span>
        <span className="nav-sub">动作 1 / 4</span>
      </div>
      <Link to="/workout" className="dot-btn"  aria-label="更多">
        <svg width="19" height="19" aria-hidden="true"><use href="/icons.svg#more"></use></svg>
      </Link>
    </div>
    <div className="steps" aria-hidden="true">
      <i className="on"></i><i></i><i></i><i></i>
    </div>
  </div>

  <main className="content has-footer">
    
    <div className="p-work">
      <section className="card work">
        <div className="work-top">
          <div className="work-name"><b>杠铃划船</b><span>4 组</span></div>
          <div className="work-total"><b>05:32</b><span>累计时间</span></div>
        </div>
        <div className="timer">
          <div>
            <div className="timer-num num">02:55</div>
            <div className="timer-cap">本组计时</div>
          </div>
          <div className="work-actions">
            <Link to="/session-rest" className="wa"  aria-label="暂停">
              <svg aria-hidden="true"><use href="/icons.svg#pause"></use></svg>
            </Link>
            <Link to="/session-done" className="wa done"  aria-label="完成训练">
              <svg aria-hidden="true"><use href="/icons.svg#check"></use></svg>
            </Link>
          </div>
        </div>
        <div className="sets">
          <span className="set done"><svg aria-hidden="true"><use href="/icons.svg#check"></use></svg></span>
          <span className="set now">2</span>
          <span className="set">3</span>
          <span className="set">4</span>
          <span className="sets-hint">已完成 1 / 4 组</span>
        </div>
      </section>

      <div className="params">
        <div className="param">
          <span className="param-k">重量</span>
          <div className="stepper">
            <span className="st-btn" aria-hidden="true">−</span>
            <b>20<span>kg</span></b>
            <span className="st-btn" aria-hidden="true">+</span>
          </div>
        </div>
        <div className="param">
          <span className="param-k">次数</span>
          <div className="stepper">
            <span className="st-btn" aria-hidden="true">−</span>
            <b>10<span>次</span></b>
            <span className="st-btn" aria-hidden="true">+</span>
          </div>
        </div>
      </div>

      <section className="card" style={{ padding: 'var(--s4)', display: 'flex', alignItems: 'center', gap: 'var(--s3)' }}>
        <img src="/assets/ex-stretch.png" alt="" style={{ width: '52px', height: '52px', objectFit: 'contain', flex: '0 0 52px' }} />
        <div style={{ flex: '1', display: 'flex', flexDirection: 'column', gap: '3px' }}>
          <b style={{ fontSize: 'var(--fs-15)', fontWeight: '600' }}>下一个：高位下拉</b>
          <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>4 组 × 12 次 · 背阔肌</span>
        </div>
        <Link to="/exercise"  className="btn btn-ghost" style={{ height: '44px', padding: '0 14px', fontSize: 'var(--fs-12)', borderRadius: 'var(--r-sm)', flex: '0 0 auto' }}>动作详情</Link>
      </section>
      <section className="card" style={{ padding: 'var(--s4)', display: 'flex', alignItems: 'flex-start', gap: 'var(--s3)' }}>
        <span style={{ width: '30px', height: '30px', borderRadius: '10px', background: 'var(--surface-3)', display: 'grid', placeItems: 'center', flex: '0 0 30px', color: 'var(--muted)' }}>
          <svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#info"></use></svg>
        </span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <b style={{ fontSize: 'var(--fs-15)', fontWeight: '600' }}>试试跟练模式</b>
          <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)', lineHeight: '1.6' }}>在这里可以开启跟练模式，并调整训练相关的设置。「完成本组」后自动进入组间休息，休息结束后直接开始下一组。</span>
        </div>
      </section>
    </div>
    <div className="p-rest card rest">
      <span className="rest-label">组间休息</span>
      <span className="rest-num num">{fmt(left)}</span>
      <div className="bar" style={{ width: '100%' }}><i style={{ width: `${(left / 90) * 100}%`, background: 'var(--c-food)' }}></i></div>
      <div className="rest-next">
        <img src="/assets/ex-barbell.png" alt="" />
        <div className="rn-body">
          <b>接下来：第 3 组 · 杠铃划船</b>
          <span>20 kg × 10 次</span>
        </div>
      </div>
      <p style={{ margin: '0', fontSize: 'var(--fs-12)', color: 'var(--muted)', textAlign: 'center', lineHeight: '1.6' }}>休息时间可以调整呼吸，把注意力放回目标肌群。恢复好再开始下一组。</p>
    </div>

    
          <section className="rest-related">
            <SectionHead title="练背的其它动作" href="/library" more="动作库" />
            <div className="card rel-list">
              <Link className="rel-item" to="/library">
                <span className="rel-thumb"><img src="/assets/ex-stretch.png" alt="" /></span>
                <span className="rel-body">
                  <b>高位下拉</b>
                  <em>Lat pulldown</em>
                  <span>4 组 × 12 次 · 背阔肌</span>
                </span>
                <svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
              </Link>
              <Link className="rel-item" to="/library">
                <span className="rel-thumb"><img src="/assets/ex-barbell.png" alt="" /></span>
                <span className="rel-body">
                  <b>坐姿绳索划船</b>
                  <em>Seated cable row</em>
                  <span>4 组 × 12 次 · 中背</span>
                </span>
                <svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
              </Link>
              <Link className="rel-item" to="/library">
                <span className="rel-thumb"><img src="/assets/ex-dumbbell.png" alt="" /></span>
                <span className="rel-body">
                  <b>单臂哑铃划船</b>
                  <em>One-arm dumbbell row</em>
                  <span>4 组 × 10 次 · 背阔肌</span>
                </span>
                <svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
              </Link>
              <Link className="rel-item" to="/library">
                <span className="rel-thumb"><img src="/assets/ex-rope.png" alt="" /></span>
                <span className="rel-body">
                  <b>面拉</b>
                  <em>Face pull</em>
                  <span>3 组 × 15 次 · 三角肌后束</span>
                </span>
                <svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
              </Link>
            </div>
          </section>
    <div className="p-done finish">
      <section className="card done-hero">
        <h2>训练完成</h2>
        <p>背部训练日 · 2026 年 9 月 18 日</p>
      </section>
      <div className="done-grid">
        <div className="dg"><b>52<span style={{ fontSize: 'var(--fs-12)' }}>min</span>18<span style={{ fontSize: 'var(--fs-12)' }}>s</span></b><span>总时长</span></div>
        <div className="dg"><b>16</b><span>完成组数</span></div>
        <div className="dg"><b>3,240<span style={{ fontSize: 'var(--fs-12)' }}> kg</span></b><span>总容量</span></div>
        <div className="dg"><b>486<span style={{ fontSize: 'var(--fs-12)' }}> kcal</span></b><span>训练消耗</span></div>
      </div>
      <section className="card intensity">
        <div className="int-row">
          <div className="int-c"><img src="/assets/int-1.png" alt="" /><span>轻松完成</span></div>
          <div className="int-c"><img src="/assets/int-2.png" alt="" /><span>稍有强度</span></div>
          <div className="int-c on"><img src="/assets/int-3.png" alt="" /><span>强度适中</span></div>
          <div className="int-c"><img src="/assets/int-4.png" alt="" /><span>比较吃力</span></div>
          <div className="int-c"><img src="/assets/int-5.png" alt="" /><span>竭尽全力</span></div>
        </div>
        <p className="int-pick">选择本次训练强度 · 有一定挑战，但能够稳定完成</p>
      </section>
      <section className="card links" style={{ padding: '2px var(--s4)' }}>
        <div className="link-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 0', fontSize: 'var(--fs-15)', fontWeight: '500' }}>
          已同步到 Apple 健康<span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)', fontWeight: '500' }}>刚刚</span>
        </div>
        <div className="link-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 0', borderTop: '1px solid var(--line)', fontSize: 'var(--fs-15)', fontWeight: '500' }}>
          已写入训练记录<span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)', fontWeight: '500' }}>传统力量训练</span>
        </div>
      </section>
    </div>
  </main>

  <div className="screen-footer foot-work">
    <Link to="/session-rest" className="btn btn-ghost"  style={{ flex: '0 0 auto', width: '112px' }}>休息</Link>
    <Link to="/session-rest" className="btn btn-primary" >完成本组</Link>
  </div>
  <div className="screen-footer foot-rest">
    <Link to="/session" className="btn btn-ghost"  style={{ flex: '0 0 auto', width: '112px' }}>跳过休息</Link>
    <Link to="/session" className="btn btn-primary" >结束休息</Link>
  </div>
  <div className="screen-footer foot-done">
    <Link to="/" className="btn btn-primary btn-block" >保存训练记录</Link>
  </div>
</div>
    </>
  )
}
