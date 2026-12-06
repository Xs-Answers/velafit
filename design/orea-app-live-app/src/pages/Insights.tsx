import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SectionHead, Statusbar, Tabbar } from '../components'
import './insights.css'

type Bar = [inH: number, outH: number | null, label: string]
type Dist = [name: string, width: number, color: string, value: string]

type Period = {
  key: 'w' | 'm' | 'y'
  seg: string
  title: string
  delta: string
  path: string
  area: string
  axis: string[]
  foot: string
  kcalHead: string
  bars: Bar[]
  legend: [string, string]
  range: string
  dist: Dist[]
  ai: string
}

const PERIODS: Period[] = [
  {
    key: 'w', seg: '按周', title: '体重 · 本周', delta: '↓ 0.6 kg 对比上周',
    path: 'M6 32 L58 40 L110 34 L162 52 L214 58 L266 50 L314 66',
    area: 'M6 32 L58 40 L110 34 L162 52 L214 58 L266 50 L314 66 L314 116 L6 116 Z',
    axis: ['8/07', '8/14', '8/21', '8/28', '9/04', '9/11', '今天'],
    foot: '初始体重 72.0 kg · 目标体重 65.0 kg · 距离目标还有 3.4 kg',
    kcalHead: '本周日均 1,702 kcal',
    bars: [
      [76, 48, '一'], [88, 62, '二'], [64, 34, '三'], [82, 74, '四'],
      [26, 12, '五'], [22, 14, '六'], [24, 18, '日']
    ],
    legend: ['摄入热量', '消耗热量'],
    range: '本周',
    dist: [
      ['背部', 88, 'i3', '12 组'], ['胸部', 66, 'i2', '9 组'], ['腿部', 100, 'i5', '14 组'],
      ['肩部', 44, 'i1', '6 组'], ['核心', 22, 'i4', '3 组']
    ],
    ai: '本周有 3 天热量缺口超过 500 kcal，蛋白质平均达标 92%。体重下降 0.6 kg 属于健康速度，建议把缺口控制在 300–400 kcal，避免肌肉量流失。'
  },
  {
    key: 'm', seg: '按月', title: '体重 · 本月', delta: '↓ 2.1 kg 对比上月',
    path: 'M6 34 L58 42 L110 36 L162 50 L214 56 L266 58 L314 64',
    area: 'M6 34 L58 42 L110 36 L162 50 L214 56 L266 58 L314 64 L314 116 L6 116 Z',
    axis: ['8/18', '8/25', '9/01', '9/08', '9/15', '今天'],
    foot: '初始体重 72.0 kg · 目标体重 65.0 kg · 本月已减 2.1 kg',
    kcalHead: '本月日均 1,708 kcal',
    bars: [[78, 48, '第1周'], [86, 56, '第2周'], [72, 52, '第3周'], [82, 60, '第4周']],
    legend: ['摄入热量', '消耗热量'],
    range: '本月',
    dist: [
      ['背部', 86, 'i3', '48 组'], ['胸部', 64, 'i2', '36 组'], ['腿部', 100, 'i5', '56 组'],
      ['肩部', 43, 'i1', '24 组'], ['核心', 21, 'i4', '12 组']
    ],
    ai: '本月 22 天有饮食记录，平均热量缺口 320 kcal，蛋白质达标率 88%。腿部训练量最大（56 组），但核心只练了 12 组，建议每周补 2 次核心。'
  },
  {
    key: 'y', seg: '按年', title: '体重 · 本年', delta: '↓ 3.6 kg 对比去年',
    path: 'M6 26 L58 32 L110 40 L162 44 L214 50 L266 56 L314 64',
    area: 'M6 26 L58 32 L110 40 L162 44 L214 50 L266 56 L314 64 L314 116 L6 116 Z',
    axis: ['1月', '3月', '5月', '7月', '9月', '12月'],
    foot: '初始体重 72.0 kg · 目标体重 65.0 kg · 本年已减 3.6 kg',
    kcalHead: '本年月均 1,706 kcal',
    bars: [
      [74, 46, '1'], [70, 44, '2'], [78, 50, '3'], [68, 42, '4'], [76, 54, '5'],
      [82, 58, '6'], [72, 48, '7'], [70, 46, '8'], [84, 60, '9'], [0, null, '10'],
      [0, null, '11'], [0, null, '12']
    ],
    legend: ['月均摄入', '月均消耗'],
    range: '本年',
    dist: [
      ['背部', 86, 'i3', '576 组'], ['胸部', 64, 'i2', '432 组'], ['腿部', 100, 'i5', '672 组'],
      ['肩部', 43, 'i1', '288 组'], ['核心', 21, 'i4', '144 组']
    ],
    ai: '本年累计记录 240 天，体重从 72.0 降到 68.4 kg，速度稳定在每月 0.4 kg 左右。9 月之后摄入明显收敛，缺口更均匀，值得保持。'
  }
]

export default function Insights() {
  const [params] = useSearchParams()
  const q = params.get('period')
  const [idx, setIdx] = useState(() => {
    const i = PERIODS.findIndex((p) => p.key === q)
    return i >= 0 ? i : 0
  })
  const p = PERIODS[idx]

  return (
    <>
      <div className="screen p-insights">
        <Statusbar />

        <div className="topbar">
          <div className="topbar-row">
            <Link className="dot-btn" to="/" aria-label="返回">
              <svg width="19" height="19" aria-hidden="true">
                <use href="/icons.svg#back"></use>
              </svg>
            </Link>
            <span className="nav-title">数据洞察</span>
            <Link className="dot-btn" to="/insights" aria-label="导出数据">
              <svg width="18" height="18" aria-hidden="true">
                <use href="/icons.svg#share"></use>
              </svg>
            </Link>
          </div>
          <div className="segmented" role="tablist" aria-label="周期">
            {PERIODS.map((x, i) => (
              <a
                key={x.key}
                href="#"
                aria-current={i === idx ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  setIdx(i)
                }}
              >
                {x.seg}
              </a>
            ))}
          </div>
        </div>

        <main className="content">
          <section className="card trend">
            <div className="trend-top">
              <div className="trend-k">
                <span>{p.title}</span>
                <div className="trend-v">
                  <b>68.4</b>
                  <i>kg</i>
                </div>
              </div>
              <span className="delta">{p.delta}</span>
            </div>
            <svg className="chart" viewBox="0 0 320 116" preserveAspectRatio="none" aria-label={p.title}>
              <defs>
                <linearGradient id={`wg-${p.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6b85f8" stopOpacity=".22"></stop>
                  <stop offset="100%" stopColor="#6b85f8" stopOpacity="0"></stop>
                </linearGradient>
              </defs>
              <line x1="0" y1="30" x2="320" y2="30" stroke="rgba(11,26,51,.10)" strokeDasharray="4 4"></line>
              <path d={p.area} fill={`url(#wg-${p.key})`}></path>
              <path
                d={p.path}
                fill="none"
                stroke="#6b85f8"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              ></path>
              <circle cx="314" cy={p.path.split(' ').slice(-2)[1]} r="4.5" fill="#fff" stroke="#6b85f8" strokeWidth="2.6"></circle>
            </svg>
            <div className="axis">
              {p.axis.map((a) => (
                <span key={a}>{a}</span>
              ))}
            </div>
            <div className="axis" style={{ color: 'var(--muted)' }}>
              <span>{p.foot}</span>
            </div>
          </section>

          <section className="card kcal">
            <div className="kcal-head">
              <b>摄入与消耗</b>
              <span>{p.kcalHead}</span>
            </div>
            <div className="bars">
              {p.bars.map(([inH, outH, label]) => (
                <div className="bg" key={label}>
                  <div className="pair">
                    <i className="in" style={{ height: `${inH}%` }}></i>
                    {outH === null ? null : <i className="out" style={{ height: `${outH}%` }}></i>}
                  </div>
                  <em>{label}</em>
                </div>
              ))}
            </div>
            <div className="kcal-legend">
              <span>
                <em style={{ background: 'var(--c-food)' }}></em>
                {p.legend[0]}
              </span>
              <span>
                <em style={{ background: 'var(--primary)' }}></em>
                {p.legend[1]}
              </span>
            </div>
          </section>

          <SectionHead title="训练分布" href="/workout" more={p.range} />
          <section className="card dist">
            {p.dist.map(([name, w, color, value]) => (
              <div className="drow" key={name}>
                <span className="drow-k">{name}</span>
                <div className="bar">
                  <i style={{ width: `${w}%`, background: `var(--${color})` }}></i>
                </div>
                <span className="drow-n">{value}</span>
              </div>
            ))}
          </section>

          <section className="ai">
            <span className="ai-ic">
              <svg aria-hidden="true">
                <use href="/icons.svg#spark"></use>
              </svg>
            </span>
            <div className="ai-body">
              <h4>AI 饮食洞察</h4>
              <p>{p.ai}</p>
            </div>
          </section>
        </main>

        <Tabbar active="home" />
      </div>
    </>
  )
}
