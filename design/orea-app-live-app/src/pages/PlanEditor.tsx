import { Link } from 'react-router-dom'
import { Statusbar } from '../components'
import './plan-editor.css'

export default function PlanEditor() {
  return (
    <>
<div className="screen p-plan-editor">
  <Statusbar />

  <div className="topbar">
    <div className="nav">
      <Link to="/workout" className="nav-act mute" >取消</Link>
      <span className="nav-title">创建训练计划</span>
      <Link to="/workout" className="nav-act" >保存</Link>
    </div>
  </div>

  <main className="content has-footer">
    <section className="card field">
      <span className="field-k">计划名称</span>
      <input className="field-in" type="text" defaultValue="三分化训练" aria-label="计划名称" />
    </section>

    <section className="card mode">
      <div className="mode-top"><b>训练模式</b></div>
      <div className="segmented" role="tablist" aria-label="训练模式">
        <Link to="/plan-editor"  aria-current="true">固定周期</Link>
        <Link to="/plan-editor" >循环训练</Link>
      </div>
      <p>为周一至周日分别安排训练或休息，每周按相同安排重复。</p>
    </section>

    <section className="card sched">
      <div className="sched-head">
        <b>每周安排</b>
        <span>4 个训练日 · 3 个休息日</span>
      </div>
      <div className="srow on">
        <span className="sday">周一</span>
        <span className="sbody"><b>背部训练日</b><span>4 个动作 · 约 65 分钟</span></span>
        <span className="sw" role="switch" aria-checked="true" aria-label="周一训练"></span>
      </div>
      <div className="srow">
        <span className="sday">周二</span>
        <span className="sbody"><b>休息日</b><span>好好休息，给肌肉恢复的时间</span></span>
        <span className="sw" role="switch" aria-checked="false" aria-label="周二训练"></span>
      </div>
      <div className="srow on">
        <span className="sday">周三</span>
        <span className="sbody"><b>腿部训练日</b><span>4 个动作 · 约 70 分钟</span></span>
        <span className="sw" role="switch" aria-checked="true" aria-label="周三训练"></span>
      </div>
      <div className="srow">
        <span className="sday">周四</span>
        <span className="sbody"><b>休息日</b><span>今天不赶进度，留点时间给自己</span></span>
        <span className="sw" role="switch" aria-checked="false" aria-label="周四训练"></span>
      </div>
      <div className="srow on">
        <span className="sday">周五</span>
        <span className="sbody"><b>胸部训练日</b><span>4 个动作 · 约 60 分钟</span></span>
        <span className="sw" role="switch" aria-checked="true" aria-label="周五训练"></span>
      </div>
      <div className="srow on">
        <span className="sday">周六</span>
        <span className="sbody"><b>肩臂训练日</b><span>3 个动作 · 约 50 分钟</span></span>
        <span className="sw" role="switch" aria-checked="true" aria-label="周六训练"></span>
      </div>
      <div className="srow">
        <span className="sday">周日</span>
        <span className="sbody"><b>休息日</b><span>休息也是计划的一部分</span></span>
        <span className="sw" role="switch" aria-checked="false" aria-label="周日训练"></span>
      </div>
    </section>

    <section className="card picked">
      <div className="picked-top">
        <b>动作安排</b>
        <Link to="/workout" >选择动作<svg width="13" height="13" aria-hidden="true"><use href="/icons.svg#chev"></use></svg></Link>
      </div>
      <div className="chips">
        <span className="chip">杠铃划船 4×10</span>
        <span className="chip">高位下拉 4×12</span>
        <span className="chip">单臂哑铃划船 4×10</span>
        <span className="chip">面拉 4×15</span>
      </div>
    </section>

    <section className="card rest-row">
      <b>默认休息时间</b>
      <div className="stepper">
        <span className="st-btn" aria-hidden="true">−</span>
        <span>90 秒</span>
        <span className="st-btn" aria-hidden="true">+</span>
      </div>
    </section>

    <section className="card">
      <textarea className="note-in" placeholder="可以在这里写下你的训练目标、计划说明或需要记住的事项（选填）…"></textarea>
    </section>

    <p className="ob-note">
      <svg aria-hidden="true"><use href="/icons.svg#info"></use></svg>
      每个训练计划最多可添加 7 天，训练日和休息日可以随意安排。
    </p>
  </main>

  <div className="screen-footer">
    <Link to="/workout" className="btn btn-primary btn-block" >保存计划</Link>
  </div>
</div>
    </>
  )
}
