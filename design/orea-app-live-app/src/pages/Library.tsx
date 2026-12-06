import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Statusbar, Tabbar } from '../components'
import { zhName } from '../lib/exerciseNames'
import {
  BODY_PARTS,
  bodyLabel,
  equipLabel,
  filterExercises,
  loadExercises,
  muscleLabel,
  type Exercise
} from '../lib/exercises'
import './library.css'

const PAGE = 24

export default function Library() {
  const [all, setAll] = useState<Exercise[]>([])
  const [q, setQ] = useState('')
  const [body, setBody] = useState('all')
  const [limit, setLimit] = useState(PAGE)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    loadExercises()
      .then(setAll)
      .catch((e) => setErr(String(e.message ?? e)))
  }, [])

  const list = useMemo(() => filterExercises(all, { q, body }), [all, q, body])
  const shown = list.slice(0, limit)

  return (
    <div className="screen p-library">
      <Statusbar />

      <div className="topbar">
        <div className="nav">
          <Link className="dot-btn" to="/workout" aria-label="返回">
            <svg width="19" height="19" aria-hidden="true">
              <use href="/icons.svg#back"></use>
            </svg>
          </Link>
          <span className="nav-title">动作库</span>
          <Link className="dot-btn" to="/library" aria-label="更多">
            <svg width="19" height="19" aria-hidden="true">
              <use href="/icons.svg#more"></use>
            </svg>
          </Link>
        </div>
      </div>

      <main className="content">
        <label className="search">
          <svg aria-hidden="true">
            <use href="/icons.svg#search"></use>
          </svg>
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setLimit(PAGE)
            }}
            placeholder="搜索动作名称，如 press / 腿"
            aria-label="搜索动作"
            style={{
              border: 0,
              background: 'transparent',
              outline: 'none',
              flex: 1,
              minWidth: 0,
              minHeight: 44,
              font: 'inherit',
              color: 'var(--ink)'
            }}
          />
        </label>

        <div className="chips-row" aria-label="部位筛选">
          <button
            className={body === 'all' ? 'chip-f on' : 'chip-f'}
            onClick={() => {
              setBody('all')
              setLimit(PAGE)
            }}
          >
            全部
          </button>
          {BODY_PARTS.slice(0, 4).map((b) => (
            <button
              key={b.key}
              className={body === b.key ? 'chip-f on' : 'chip-f'}
              onClick={() => {
                setBody(b.key)
                setLimit(PAGE)
              }}
            >
              {b.label}
            </button>
          ))}
        </div>

        <div className="lib-head">
          <b>{body === 'all' ? '全部动作' : bodyLabel(body)}</b>
          <span>
            {list.length} 个 · 全部免费
          </span>
        </div>

        {err ? (
          <p className="src">{err}</p>
        ) : (
          <div className="grid">
            {shown.map((ex) => (
              <Link className="ex-card" key={ex.id} to={`/exercise?id=${ex.id}`}>
                <span className="ex-thumb">
                  <img
                    src={ex.image ?? '/assets/ex-dumbbell.png'}
                    alt={ex.name}
                    loading="lazy"
                    onError={(e) => {
                      ;(e.currentTarget as HTMLImageElement).src = '/assets/ex-dumbbell.png'
                    }}
                  />
                </span>
                <span className="ex-body">
                  <span className="ex-name">{zhName(ex.name)}</span>
                  <span className="ex-en">{ex.name}</span>
                  <span className="ex-meta">
                    {equipLabel(ex.equip)} · {bodyLabel(ex.body)}
                  </span>
                  <span className="ex-tags">
                    {ex.target ? <span>{muscleLabel(ex.target)}</span> : null}
                    {ex.secondary.slice(0, 1).map((m) => (
                      <span key={m}>{muscleLabel(m)}</span>
                    ))}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        )}

        {!err && shown.length < list.length ? (
          <div className="more">
            <button className="more-btn" onClick={() => setLimit((n) => n + PAGE * 2)}>
              加载更多
              <svg aria-hidden="true" style={{ transform: 'rotate(90deg)', width: 14, height: 14 }}>
                <use href="/icons.svg#chev"></use>
              </svg>
            </button>
          </div>
        ) : null}

        <p className="src">
          动作数据与图示来自 hasaneyldrm/exercises-dataset（MIT 数据，素材 © Gym visual），共 1324 个动作，全部免费使用。
        </p>
      </main>

      <Tabbar active="workout" />
    </div>
  )
}
