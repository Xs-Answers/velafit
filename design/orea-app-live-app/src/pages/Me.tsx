import { Link } from 'react-router-dom'
import { Statusbar, Tabbar } from '../components'
import './me.css'

export default function Me() {
  return (
    <>
<div className="screen p-me">
  <Statusbar />

  <div className="topbar">
    <div className="topbar-row">
      <h1 className="page-title">设置</h1>
      <div className="top-actions">
        <Link to="/me" className="dot-btn"  aria-label="意见反馈">
          <svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#edit"></use></svg>
        </Link>
      </div>
    </div>
  </div>

  <main className="content">
    <section className="card profile">
      <span className="avatar-lg">YS</span>
      <div className="profile-body">
        <span className="profile-name">YS</span>
        <span className="badge">已解锁全部功能</span>
      </div>
      <Link to="/me" className="dot-btn"  aria-label="编辑资料">
        <svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
      </Link>
    </section>

    <section className="card goal">
      <div className="goal-top">
        <b>减重目标</b>
        <span>已加入 12 天</span>
      </div>
      <div className="goal-line">
        <div className="gl"><span className="gl-k">初始体重</span><span className="gl-v">72.0 kg</span></div>
        <div className="gl mid"><span className="gl-k">当前体重</span><span className="gl-v">68.4 kg</span></div>
        <div className="gl" style={{ alignItems: 'flex-end' }}><span className="gl-k">目标体重</span><span className="gl-v">65.0 kg</span></div>
      </div>
      <div className="goal-track" aria-hidden="true"><i></i><em></em></div>
      <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>距离目标还有 3.4 kg · 你正朝着目标体重稳步前进，预计将于 10 月 24 日达成</span>
    </section>

    <Link to="/library" className="vip" >
      <span className="vip-ic"><svg aria-hidden="true"><use href="/icons.svg#dumbbell"></use></svg></span>
      <span className="vip-body">
        <b>动作库</b>
        <span>1324 个动作 · 图示、肌群与分步说明</span>
      </span>
      <svg width="15" height="15" style={{ color: 'var(--muted-2)' }} aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
    </Link>

    <section className="card links">
      <Link to="/me" className="link-row" >
        <span>Apple Health</span>
        <span className="lr-v">已同步<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></span>
      </Link>
      <Link to="/me" className="link-row" >
        <span>iCloud 同步</span>
        <span className="lr-v">已开启<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></span>
      </Link>
      <Link to="/me" className="link-row" >
        <span>通知与提醒</span>
        <span className="lr-v">4 项<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></span>
      </Link>
      <Link to="/me" className="link-row" >
        <span>单位</span>
        <span className="lr-v">公斤 · 厘米<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></span>
      </Link>
      <Link to="/me" className="link-row" >
        <span>主题模式</span>
        <span className="lr-v">跟随系统<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></span>
      </Link>
    </section>

    <section className="card" style={{ padding: 'var(--s4)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '10px' }}>
        <span style={{ fontSize: 'var(--fs-15)', fontWeight: '500' }}>桌面应用图标</span>
        <Link to="/me"  className="lr-v" style={{ padding: '12px 0 12px 10px' }}>默认<svg width="15" height="15" aria-hidden="true"><use href="/icons.svg#chev"></use></svg></Link>
      </div>
      <div className="icons-row">
        <span className="ico on" style={{ background: '#0b1a33' }} aria-label="Orea"></span>
        <span className="ico" style={{ background: '#efeaf6' }} aria-label="棉花糖"></span>
        <span className="ico" style={{ background: '#f8a848' }} aria-label="橘色"></span>
        <span className="ico" style={{ background: '#dfe9f7' }} aria-label="玻璃"></span>
        <span className="ico" style={{ background: '#c8342c' }} aria-label="新春送福"></span>
        <span className="ico" style={{ background: '#c9a227' }} aria-label="新年快乐"></span>
        <span className="ico" style={{ background: '#e9edf5' }} aria-label="扁平-白"></span>
      </div>
      <p style={{ margin: '0', fontSize: 'var(--fs-12)', color: 'var(--muted)', lineHeight: '1.6' }}>共 10 种图标可选，切换后会在桌面「设置 › 主屏幕」中生效。</p>
    </section>

    <section className="card links">
      <Link to="/library" className="link-row" ><span>动作库</span><span className="lr-v">1324 个动作<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></span></Link>
      <Link to="/me" className="link-row" ><span>意见反馈</span><svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></Link>
      <Link to="/me" className="link-row" ><span>给我们好评</span><svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></Link>
      <Link to="/me" className="link-row" ><span>关于 Orea</span><span className="lr-v">1.3.1<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></span></Link>
      <Link to="/me" className="link-row" ><span>用户协议</span><svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></Link>
      <Link to="/me" className="link-row" ><span>隐私政策</span><svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></Link>
    </section>

    <section className="card links">
      <Link to="/me" className="link-row" ><span>导出数据库</span><svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></Link>
      <Link to="/me" className="link-row danger" ><span>清空全部数据</span><svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></Link>
      <Link to="/onboarding-gender" className="link-row" ><span>重新走一遍引导</span><svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></Link>
    </section>

    <div className="ver">Orea 1.3.1 (173) · Made by magictouch</div>
  </main>

  <Tabbar active="me" />
</div>
    </>
  )
}
