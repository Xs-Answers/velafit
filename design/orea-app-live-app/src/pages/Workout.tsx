import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SectionHead, Statusbar, Tabbar } from '../components'
import './workout.css'

type Ex = [name: string, img: string, sets: string, muscle: string]
type Day = {
  key: string
  w: string
  d: string
  title: string
  tag: string
  desc: string
  stats: [string, string, string][] | null
  group: Ex[] | null
}

const EX: Record<string, Ex[]> = {
  胸: [
    ['杠铃卧推', 'ex-barbell', '4 组 × 10 次', '胸大肌'],
    ['哑铃飞鸟', 'ex-dumbbell', '4 组 × 12 次', '胸大肌'],
    ['上斜哑铃推举', 'ex-pushup', '4 组 × 10 次', '上胸'],
    ['俯卧撑', 'ex-pushup', '3 组 × 15 次', '胸大肌']
  ],
  腿: [
    ['杠铃深蹲', 'ex-barbell', '4 组 × 8 次', '股四头肌'],
    ['罗马尼亚硬拉', 'ex-barbell', '4 组 × 10 次', '腘绳肌'],
    ['腿举', 'ex-stretch', '4 组 × 12 次', '股四头肌'],
    ['站姿提踵', 'ex-rope', '4 组 × 15 次', '小腿']
  ],
  背: [
    ['杠铃划船', 'ex-barbell', '4 组 × 10 次', '背部'],
    ['高位下拉', 'ex-stretch', '4 组 × 12 次', '背阔肌'],
    ['单臂哑铃划船', 'ex-dumbbell', '4 组 × 10 次', '背阔肌'],
    ['面拉', 'ex-rope', '4 组 × 15 次', '三角肌后束']
  ],
  肩: [
    ['哑铃肩上推举', 'ex-dumbbell', '4 组 × 10 次', '三角肌'],
    ['侧平举', 'ex-dumbbell', '4 组 × 15 次', '中束'],
    ['绳索下压', 'ex-rope', '3 组 × 15 次', '肱三头肌']
  ]
}

const DAYS: Day[] = [
  { key: 'd14', w: '一', d: '14', title: '胸部训练日', tag: '已完成', desc: '4 个动作 · 16 组 · 约 60 分钟',
    stats: [['4', '动作', '完成动作'], ['3.18', 't', '总容量'], ['48', 'min', '训练时长']], group: EX['胸'] },
  { key: 'd15', w: '二', d: '15', title: '休息日', tag: '休息', desc: '今天不赶进度，留点时间给自己', stats: null, group: null },
  { key: 'd16', w: '三', d: '16', title: '腿部训练日', tag: '已完成', desc: '4 个动作 · 16 组 · 约 70 分钟',
    stats: [['4', '动作', '完成动作'], ['4.26', 't', '总容量'], ['56', 'min', '训练时长']], group: EX['腿'] },
  { key: 'd17', w: '四', d: '17', title: '休息日', tag: '休息', desc: '给肌肉一点恢复的时间，下次接着练', stats: null, group: null },
  { key: 'd18', w: '五', d: '18', title: '背部训练日', tag: '今天', desc: '4 个动作 · 16 组 · 约 65 分钟',
    stats: [['4', '动作', '计划动作'], ['16', '组', '计划组数'], ['65', 'min', '预计时长']], group: EX['背'] },
  { key: 'd19', w: '六', d: '19', title: '肩臂训练日', tag: '未开始', desc: '3 个动作 · 10 组 · 约 45 分钟',
    stats: [['3', '动作', '计划动作'], ['10', '组', '计划组数'], ['45', 'min', '预计时长']], group: EX['肩'] },
  { key: 'd20', w: '日', d: '20', title: '休息日', tag: '休息', desc: '休息也是计划的一部分', stats: null, group: null }
]

const TODAY = 4

export default function Workout() {
  const [params] = useSearchParams()
  const qDay = params.get('day')
  const [idx, setIdx] = useState(() => {
    const i = DAYS.findIndex((d) => d.d === qDay)
    return i >= 0 ? i : TODAY
  })
  const day = DAYS[idx]
  const isTraining = !!day.group

  const pick = (i: number) => (e: React.MouseEvent) => {
    e.preventDefault()
    setIdx(i)
  }

  return (
    <>
      <div className="screen p-workout">
        <Statusbar />

        <div className="topbar">
          <div className="topbar-row">
            <h1 className="page-title">运动</h1>
            <div className="top-actions">
              <Link className="dot-btn" to="/insights" aria-label="训练分布">
                <svg width="19" height="19" aria-hidden="true">
                  <use href="/icons.svg#chart"></use>
                </svg>
              </Link>
              <Link className="dot-btn" to="/workout" aria-label="分享计划">
                <svg width="18" height="18" aria-hidden="true">
                  <use href="/icons.svg#share"></use>
                </svg>
              </Link>
            </div>
          </div>
          <nav className="tabs" aria-label="训练分栏">
            <Link to="/workout">健身记录</Link>
            <Link to="/workout" aria-current="page">
              训练计划
            </Link>
            <Link to="/library">全部动作</Link>
          </nav>
          <div className="week" aria-label="本周">
            {DAYS.map((d, i) => (
              <a
                key={d.key}
                className={i === idx ? 'day on' : 'day'}
                data-day={d.d}
                href="#"
                aria-current={i === idx ? 'date' : undefined}
                onClick={pick(i)}
              >
                <span className="day-w">{d.w}</span>
                <span className="day-n">{d.d}</span>
                <i className="day-d"></i>
              </a>
            ))}
          </div>
        </div>

        <main className="content">
          <section className="card plan">
            <div className="plan-top">
              <div className="plan-name">
                <b>三分化训练</b>
                <span>第 3 周 · 每周 4 练 · 共 8 周</span>
              </div>
              <div className="plan-progress">
                <b>9</b>
                <span>/ 32 次</span>
              </div>
            </div>
            <div className="bar">
              <i style={{ width: '28%' }}></i>
            </div>
          </section>

          <section className={isTraining ? 'card today' : 'card today rest-day'}>
            <div className="hero-main">
              <img
                className="hero-img"
                src={isTraining ? '/assets/ex-barbell.png' : '/assets/ex-flag.png'}
                alt=""
              />
              <div className="hero-body">
                <h3>{day.title}</h3>
                <span className="hero-meta">{day.desc}</span>
                <div className="hero-tags">
                  <span className="chip">{day.tag}</span>
                  <span className="chip">{isTraining ? '中级' : '恢复'}</span>
                </div>
              </div>
            </div>
            {isTraining ? (
              <Link className="btn btn-primary btn-block" to="/session">
                <svg width="17" height="17" aria-hidden="true">
                  <use href="/icons.svg#play"></use>
                </svg>
                开始训练
              </Link>
            ) : (
              <Link className="btn btn-ghost btn-block" to="/plan-editor">
                调整训练计划
              </Link>
            )}
          </section>

          <section className="card stats">
            {(day.stats ?? [['0', '动作', '完成动作'], ['0.0', 't', '总容量'], ['0', 'min', '训练时长']]).map(
              ([v, u, label]) => (
                <div className="stat" key={label}>
                  <b>
                    {v}
                    <span style={{ fontSize: 'var(--fs-12)' }}>{u}</span>
                  </b>
                  <span>{label}</span>
                </div>
              )
            )}
          </section>

          <SectionHead
            title="当天动作"
            href="/library"
            more={isTraining ? '换一个动作' : '去动作库看看'}
          />
          {isTraining ? (
            <section className="card ex-list">
              {day.group!.map(([nm, img, sets, mus], i) => (
                <Link className="ex" to="/exercise" key={nm}>
                  <span className="ex-no">{String(i + 1).padStart(2, '0')}</span>
                  <span className="ex-thumb">
                    <img src={`/assets/${img}.png`} alt="" />
                  </span>
                  <span className="ex-body">
                    <span className="ex-name">{nm}</span>
                    <span className="ex-meta">
                      {sets}
                      <i></i>
                      {mus}
                    </span>
                  </span>
                  <svg aria-hidden="true">
                    <use href="/icons.svg#chev"></use>
                  </svg>
                </Link>
              ))}
            </section>
          ) : (
            <section className="card ex-list">
              <p className="ex-empty-text">
                今天是休息日，没有安排动作。想动一动的话，可以去动作库挑几个轻的。
              </p>
            </section>
          )}

          <section className="card next">
            <span className="next-ic">
              <svg aria-hidden="true">
                <use href="/icons.svg#calendar"></use>
              </svg>
            </span>
            <div className="next-body">
              <b>下个训练日：19 日 周六</b>
              <span>肩臂训练日 · 3 个动作 · 约 45 分钟</span>
            </div>
            <svg width="15" height="15" style={{ color: 'var(--muted-2)' }} aria-hidden="true">
              <use href="/icons.svg#chev"></use>
            </svg>
          </section>

          <section className="card links">
            <Link className="link-row" to="/plan-editor">
              创建训练计划<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
            </Link>
            <Link className="link-row" to="/workout">
              生成智能训练计划<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
            </Link>
            <Link className="link-row" to="/workout">
              通过分享码导入计划<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
            </Link>
          </section>
        </main>

        <Tabbar active="workout" />
      </div>
    </>
  )
}
