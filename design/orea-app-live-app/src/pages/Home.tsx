import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SectionHead, Statusbar, Tabbar } from '../components'
import './home.css'

const RING = 2 * Math.PI * 66
const LIMIT = 1950
const BURN_GOAL = 1380

type Day = {
  key: string
  w: string
  d: string
  label: string
  intake: number
  burn: number
  carb: number
  protein: number
  fat: number
  steps: string
  water: string
  sleep: [string, string]
  weight: string
  p: { intake: number; burn: number; carb: number; protein: number; fat: number; steps: number; water: number; sleep: number; weight: number }
  acts: boolean
}

const DAYS: Day[] = [
  {
    key: 'd14', w: '一', d: '14', label: '周一', intake: 1842, burn: 640, carb: 198, protein: 102, fat: 58,
    steps: '9,120', water: '1.8', sleep: ['7', '05'], weight: '68.6', acts: false,
    p: { intake: 94, burn: 46, carb: 90, protein: 85, fat: 97, steps: 100, water: 90, sleep: 89, weight: 63 }
  },
  {
    key: 'd15', w: '二', d: '15', label: '周二', intake: 1760, burn: 705, carb: 188, protein: 110, fat: 54,
    steps: '7,430', water: '1.6', sleep: ['7', '22'], weight: '68.6', acts: false,
    p: { intake: 90, burn: 51, carb: 85, protein: 92, fat: 90, steps: 93, water: 80, sleep: 92, weight: 64 }
  },
  {
    key: 'd16', w: '三', d: '16', label: '周三', intake: 1742, burn: 610, carb: 196, protein: 104, fat: 52,
    steps: '8,760', water: '2.0', sleep: ['6', '58'], weight: '68.5', acts: true,
    p: { intake: 89, burn: 44, carb: 89, protein: 87, fat: 87, steps: 100, water: 100, sleep: 87, weight: 64 }
  },
  {
    key: 'd17', w: '四', d: '17', label: '昨天', intake: 1896, burn: 585, carb: 210, protein: 96, fat: 62,
    steps: '11,204', water: '2.1', sleep: ['6', '48'], weight: '68.4', acts: true,
    p: { intake: 97, burn: 42, carb: 95, protein: 80, fat: 100, steps: 100, water: 100, sleep: 85, weight: 64 }
  },
  {
    key: 'd18', w: '五', d: '18', label: '今天', intake: 1680, burn: 720, carb: 186, protein: 108, fat: 56,
    steps: '6,842', water: '1.4', sleep: ['7', '12'], weight: '68.4', acts: true,
    p: { intake: 86, burn: 52, carb: 85, protein: 90, fat: 93, steps: 86, water: 70, sleep: 90, weight: 64 }
  },
  {
    key: 'd19', w: '六', d: '19', label: '周六', intake: 0, burn: 0, carb: 0, protein: 0, fat: 0,
    steps: '0', water: '0.0', sleep: ['0', '00'], weight: '68.4', acts: false,
    p: { intake: 0, burn: 0, carb: 0, protein: 0, fat: 0, steps: 0, water: 0, sleep: 0, weight: 64 }
  },
  {
    key: 'd20', w: '日', d: '20', label: '周日', intake: 0, burn: 0, carb: 0, protein: 0, fat: 0,
    steps: '0', water: '0.0', sleep: ['0', '00'], weight: '68.4', acts: false,
    p: { intake: 0, burn: 0, carb: 0, protein: 0, fat: 0, steps: 0, water: 0, sleep: 0, weight: 64 }
  }
]

const TODAY = 4

type Metric = { ic: string; icon: string; name: string; value: string; unit: string; pct: number; bar: string }
type ActRow = { nm: string; meta: string; kcal: string; ic: string; icon: string }

const AGG: Record<'w' | 'm', {
  intake: number; intakePct: number; burn: number; burnPct: number
  carb: [number, number]; pro: [number, number]; fat: [number, number]
  train: { title: string; meta: string; next: string }
  label: string
  metrics: Metric[]
  actsTitle: string
  acts: ActRow[]
}> = {
  w: {
    intake: 1784, intakePct: 91, burn: 652, burnPct: 47,
    carb: [196, 89], pro: [104, 87], fat: [56, 93],
    train: { title: '本周训练', meta: '4 个训练日 · 已完成 3 次 · 还剩 1 次', next: '下次：19 日 肩臂训练日' },
    label: '本周',
    metrics: [
      { ic: 'ic-run', icon: 'steps', name: '日均步数', value: '8,671', unit: '/ 8,000 步', pct: 100, bar: 'run' },
      { ic: 'ic-water', icon: 'water', name: '日均饮水', value: '1.8', unit: '/ 2.0 L', pct: 90, bar: 'water' },
      { ic: 'ic-sleep', icon: 'sleep', name: '日均睡眠', value: '7h05m', unit: '/ 8 小时', pct: 88, bar: 'sleep' },
      { ic: 'ic-weight', icon: 'weight', name: '体重变化', value: '-0.2', unit: '/ 本周 kg', pct: 63, bar: 'weight' }
    ],
    actsTitle: '本周运动',
    acts: [
      { nm: '腿部训练', meta: '周三 · 56 分钟 · 4,260 kg 总容量', kcal: '512', ic: 'strength', icon: 'dumbbell' },
      { nm: '室外步行', meta: '周四 · 24 分钟 · 2.73 km', kcal: '136', ic: 'walk', icon: 'steps' },
      { nm: '背部训练', meta: '周五 · 52 分钟 · 3,240 kg 总容量', kcal: '486', ic: 'strength', icon: 'dumbbell' }
    ]
  },
  m: {
    intake: 1708, intakePct: 88, burn: 642, burnPct: 47,
    carb: [196, 89], pro: [106, 88], fat: [57, 95],
    train: { title: '本月训练', meta: '9 次训练 · 42.6 t 总容量 · 11h', next: '本月还剩 4 个训练日' },
    label: '本月',
    metrics: [
      { ic: 'ic-run', icon: 'steps', name: '日均步数', value: '8,940', unit: '/ 8,000 步', pct: 100, bar: 'run' },
      { ic: 'ic-water', icon: 'water', name: '日均饮水', value: '1.8', unit: '/ 2.0 L', pct: 90, bar: 'water' },
      { ic: 'ic-sleep', icon: 'sleep', name: '日均睡眠', value: '7h02m', unit: '/ 8 小时', pct: 88, bar: 'sleep' },
      { ic: 'ic-weight', icon: 'weight', name: '体重变化', value: '-2.1', unit: '/ 本月 kg', pct: 63, bar: 'weight' }
    ],
    actsTitle: '本月运动',
    acts: [
      { nm: '腿部训练', meta: '本月 14 次 · 56 组', kcal: '6,240', ic: 'strength', icon: 'dumbbell' },
      { nm: '有氧运动', meta: '本月 8 次 · 3 小时 20 分', kcal: '1,860', ic: 'walk', icon: 'steps' },
      { nm: '背部训练', meta: '本月 12 次 · 48 组', kcal: '5,180', ic: 'strength', icon: 'dumbbell' }
    ]
  }
}

export default function Home() {
  const [params] = useSearchParams()
  const qDay = params.get('day')
  const qPeriod = params.get('period')
  const [period, setPeriod] = useState<'d' | 'w' | 'm'>(qPeriod === 'w' || qPeriod === 'm' ? qPeriod : 'd')
  const [idx, setIdx] = useState(() => {
    const i = DAYS.findIndex((d) => d.d === qDay)
    return i >= 0 ? i : TODAY
  })
  const day = DAYS[idx]
  const left = LIMIT - day.intake

  const pickDay = (i: number) => (e: React.MouseEvent) => {
    e.preventDefault()
    setIdx(i)
  }

  const agg = period === 'w' ? AGG.w : AGG.m
  const aggOffset = period === 'd' ? RING * (1 - Math.min(day.intake / LIMIT, 1)) : RING * (1 - agg.intake / LIMIT)
  const centerVal = period === 'd' ? left : LIMIT - agg.intake
  const centerLbl = period === 'd' ? '还可以吃' : '日均还可以吃'

  return (
    <>
      <div className="screen p-home">
        <Statusbar />

        <div className="topbar">
          <div className="topbar-row">
            <div className="greet">
              <span className="date">{period === 'd' ? `9 月 ${day.d} 日 周${day.w}` : `9 月 18 日 · ${agg.label}`}</span>
              <h1 className="page-title">{period === 'd' ? day.label : agg.label}</h1>
            </div>
            <div className="top-actions">
              <Link to="/insights" className="dot-btn" aria-label="数据趋势">
                <svg width="18" height="18" aria-hidden="true">
                  <use href="/icons.svg#trend"></use>
                </svg>
              </Link>
              <Link to="/me" className="avatar" aria-label="我的">
                YS
              </Link>
            </div>
          </div>
          <div className="segmented" role="tablist" aria-label="周期">
            {([['d', '按天'], ['w', '按周'], ['m', '按月']] as const).map(([k, label]) => (
              <a
                key={k}
                href="#"
                aria-current={period === k ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  setPeriod(k)
                }}
              >
                {label}
              </a>
            ))}
          </div>
        </div>

        <main className="content">
          {period === 'd' ? (
            <>
              <div className="wk" aria-label="本周">
                {DAYS.map((d, i) => (
                  <a
                    key={d.key}
                    className={i === idx ? 'wk-d today' : 'wk-d'}
                    data-day={d.d}
                    href="#"
                    aria-current={i === idx ? 'date' : undefined}
                    onClick={pickDay(i)}
                  >
                    <b>{d.w}</b>
                    <span>{d.d}</span>
                  </a>
                ))}
              </div>
            </>
          ) : null}

          <section className="card hero">
            <div className="hero-top">
              <div className="ring-wrap">
                <svg viewBox="0 0 160 160" aria-hidden="true">
                  <defs>
                    <linearGradient id="ringgrad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#8fa5ff"></stop>
                      <stop offset="60%" stopColor="#6b85f8"></stop>
                      <stop offset="100%" stopColor="#4a63d8"></stop>
                    </linearGradient>
                  </defs>
                  <circle className="ring-track" cx="80" cy="80" r="66"></circle>
                  <circle
                    className="ring-val"
                    cx="80"
                    cy="80"
                    r="66"
                    strokeDasharray="414.7"
                    strokeDashoffset={aggOffset}
                  ></circle>
                </svg>
                <div className="ring-center">
                  <span className="lbl">{centerLbl}</span>
                  <span className="val num">{centerVal.toLocaleString('en-US')}</span>
                  <span className="unit">kcal</span>
                </div>
              </div>
              <div className="hero-stats">
                <div className="hs">
                  <span className="hs-lbl">{period === 'd' ? '摄入热量' : '日均摄入'}</span>
                  <span className="hs-line">
                    <span className="hs-val num">
                      {(period === 'd' ? day.intake : agg.intake).toLocaleString('en-US')}
                    </span>
                    <span className="hs-unit">kcal</span>
                  </span>
                  <div className="bar">
                    <i style={{ width: `${period === 'd' ? day.p.intake : agg.intakePct}%` }}></i>
                  </div>
                </div>
                <div className="hs">
                  <span className="hs-lbl">{period === 'd' ? '热量消耗' : '日均消耗'}</span>
                  <span className="hs-line">
                    <span className="hs-val num">
                      {(period === 'd' ? day.burn : agg.burn).toLocaleString('en-US')}
                    </span>
                    <span className="hs-unit">kcal</span>
                  </span>
                  <div className="bar">
                    <i className="burn" style={{ width: `${period === 'd' ? day.p.burn : agg.burnPct}%` }}></i>
                  </div>
                </div>
              </div>
            </div>
            <div className="hero-foot">
              <span>
                {period === 'd' ? '热量摄入' : `${agg.label}摄入`}（{period === 'd' ? '上限' : '日均'}{' '}
                <b>{(period === 'd' ? LIMIT : agg.intake).toLocaleString('en-US')}</b> kcal）
              </span>
              <span>
                {period === 'd' ? '今日目标' : '日均目标'} <b>{BURN_GOAL.toLocaleString('en-US')}</b> kcal
              </span>
            </div>
          </section>

          <section className="card macros" aria-label="每日营养预算">
            <div className="m">
              <span className="m-name">碳水</span>
              <div className="m-top">
                <span className="m-val num">{period === 'd' ? day.carb : agg.carb[0]}</span>
                <span className="m-max">/ 220 g</span>
              </div>
              <div className="bar">
                <i className="carb" style={{ width: `${period === 'd' ? day.p.carb : agg.carb[1]}%` }}></i>
              </div>
            </div>
            <div className="m">
              <span className="m-name">蛋白质</span>
              <div className="m-top">
                <span className="m-val num">{period === 'd' ? day.protein : agg.pro[0]}</span>
                <span className="m-max">/ 120 g</span>
              </div>
              <div className="bar">
                <i className="pro" style={{ width: `${period === 'd' ? day.p.protein : agg.pro[1]}%` }}></i>
              </div>
            </div>
            <div className="m">
              <span className="m-name">脂肪</span>
              <div className="m-top">
                <span className="m-val num">{period === 'd' ? day.fat : agg.fat[0]}</span>
                <span className="m-max">/ 60 g</span>
              </div>
              <div className="bar">
                <i className="fat" style={{ width: `${period === 'd' ? day.p.fat : agg.fat[1]}%` }}></i>
              </div>
            </div>
          </section>

          <SectionHead
            title={period === 'd' ? '今日训练' : agg.train.title}
            href="/workout"
            more="查看计划"
          />
          <section className="card train">
            <div className="train-main">
              <img className="train-img" src="/assets/ex-barbell.png" alt="杠铃" />
              <div className="train-body">
                <h3>{period === 'd' ? '背部训练日' : '三分化训练'}</h3>
                <span className="train-meta">
                  {period === 'd' ? '4 个动作 · 16 组 · 约 65 分钟' : agg.train.meta}
                </span>
                <span className="train-next">
                  {period === 'd' ? '下个训练日：明天 · 肩臂训练日' : agg.train.next}
                </span>
              </div>
            </div>
            <Link className="btn btn-primary btn-block" to="/workout">
              <svg width="17" height="17" aria-hidden="true">
                <use href="/icons.svg#play"></use>
              </svg>
              开始训练
            </Link>
          </section>

          <SectionHead title={period === 'd' ? '今日进度' : `${agg.label}进度`} href="/insights" more="全部数据" />
          <section className="metrics">
            {period === 'd' ? (
              <>
                <Link className="metric" to="/insights">
                  <div className="metric-head">
                    <span className="metric-ic ic-run">
                      <svg aria-hidden="true"><use href="/icons.svg#steps"></use></svg>
                    </span>
                    <span className="metric-name">步数</span>
                  </div>
                  <div className="metric-val">
                    <b>{day.steps}</b>
                    <span>/ 8,000 步</span>
                  </div>
                  <div className="bar">
                    <i className="run" style={{ width: `${day.p.steps}%` }}></i>
                  </div>
                </Link>
                <Link className="metric" to="/insights">
                  <div className="metric-head">
                    <span className="metric-ic ic-water">
                      <svg aria-hidden="true"><use href="/icons.svg#water"></use></svg>
                    </span>
                    <span className="metric-name">饮水</span>
                  </div>
                  <div className="metric-val">
                    <b>{day.water}</b>
                    <span>/ 2.0 L</span>
                  </div>
                  <div className="bar">
                    <i className="water" style={{ width: `${day.p.water}%` }}></i>
                  </div>
                </Link>
                <Link className="metric" to="/insights">
                  <div className="metric-head">
                    <span className="metric-ic ic-sleep">
                      <svg aria-hidden="true"><use href="/icons.svg#sleep"></use></svg>
                    </span>
                    <span className="metric-name">睡眠</span>
                  </div>
                  <div className="metric-val">
                    <b>
                      {day.sleep[0]}
                      <small style={{ fontSize: 'var(--fs-12)' }}>h</small>
                      {day.sleep[1]}
                      <small style={{ fontSize: 'var(--fs-12)' }}>m</small>
                    </b>
                    <span>/ 8 小时</span>
                  </div>
                  <div className="bar">
                    <i className="sleep" style={{ width: `${day.p.sleep}%` }}></i>
                  </div>
                </Link>
                <Link className="metric" to="/insights">
                  <div className="metric-head">
                    <span className="metric-ic ic-weight">
                      <svg aria-hidden="true"><use href="/icons.svg#weight"></use></svg>
                    </span>
                    <span className="metric-name">体重</span>
                  </div>
                  <div className="metric-val">
                    <b>{day.weight}</b>
                    <span>/ 目标 65.0 kg</span>
                  </div>
                  <div className="bar">
                    <i className="weight" style={{ width: `${day.p.weight}%` }}></i>
                  </div>
                </Link>
              </>
            ) : (
              agg.metrics.map((m) => (
                <Link className="metric" to="/insights" key={m.name}>
                  <div className="metric-head">
                    <span className={`metric-ic ${m.ic}`}>
                      <svg aria-hidden="true"><use href={`/icons.svg#${m.icon}`}></use></svg>
                    </span>
                    <span className="metric-name">{m.name}</span>
                  </div>
                  <div className="metric-val">
                    <b>{m.value}</b>
                    <span>{m.unit}</span>
                  </div>
                  <div className="bar">
                    <i className={m.bar} style={{ width: `${m.pct}%` }}></i>
                  </div>
                </Link>
              ))
            )}
          </section>

          <SectionHead title={period === 'd' ? '运动记录' : agg.actsTitle} href="/workout" more="全部" />
          {period === 'd' ? (
            day.acts ? (
              <section className="card acts">
                <div className="act">
                  <span className="act-ic walk">
                    <svg aria-hidden="true"><use href="/icons.svg#steps"></use></svg>
                  </span>
                  <div className="act-body">
                    <span className="act-name">室外步行</span>
                    <span className="act-meta">
                      周四<i></i>24 分钟<i></i>2.73 km
                    </span>
                  </div>
                  <div className="act-kcal">
                    136<span>kcal</span>
                  </div>
                </div>
                <div className="act">
                  <span className="act-ic strength">
                    <svg aria-hidden="true"><use href="/icons.svg#dumbbell"></use></svg>
                  </span>
                  <div className="act-body">
                    <span className="act-name">传统力量训练</span>
                    <span className="act-meta">
                      周三<i></i>52 分钟<i></i>3,240 kg 总容量
                    </span>
                  </div>
                  <div className="act-kcal">
                    486<span>kcal</span>
                  </div>
                </div>
              </section>
            ) : (
              <section className="card acts">
                <p className="acts-empty">这一天还没有运动记录。走了几步、练了什么，都会自动同步到这里。</p>
              </section>
            )
          ) : (
            <section className="card acts">
              {agg.acts.map((a) => (
                <div className="act" key={a.nm}>
                  <span className={`act-ic ${a.ic}`}>
                    <svg aria-hidden="true"><use href={`/icons.svg#${a.icon}`}></use></svg>
                  </span>
                  <div className="act-body">
                    <span className="act-name">{a.nm}</span>
                    <span className="act-meta">
                      {a.meta.split(' · ').map((t, i) => (
                        <span key={t}>
                          {i ? <i></i> : null}
                          {t}
                        </span>
                      ))}
                    </span>
                  </div>
                  <div className="act-kcal">
                    {a.kcal}
                    <span>kcal</span>
                  </div>
                </div>
              ))}
            </section>
          )}
        </main>

        <Tabbar active="home" />
      </div>
    </>
  )
}
