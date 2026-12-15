import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Statusbar, Tabbar } from '../components'
import { AmbientBackdrop } from '../components/LiquidVisuals'
import { zhName } from '../lib/exerciseNames'
import {
  BODY_PARTS,
  EQUIP_FILTERS,
  bodyLabel,
  equipLabel,
  exerciseToPlanItem,
  filterExercises,
  loadExercises,
  muscleLabel,
  type Exercise
} from '../lib/exercises'
import { triggerHaptic } from '../lib/native'
import { velafitActions, useVelaFitStore } from '../lib/store'
import './library.css'

const PAGE = 24

export default function Library() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const favoriteExercises = useVelaFitStore((s) => s.favoriteExercises)
  const pickerContext = useVelaFitStore((s) => s.pickerContext)
  const plan = useVelaFitStore((s) => s.plan)

  const isPickMode = searchParams.get('mode') === 'pick' || Boolean(pickerContext)

  const [all, setAll] = useState<Exercise[]>([])
  const [q, setQ] = useState('')
  const [body, setBody] = useState('all')
  const [equip, setEquip] = useState('all')
  const [favOnly, setFavOnly] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [err, setErr] = useState<string | null>(null)
  const [batchSelected, setBatchSelected] = useState<Exercise[]>([])

  useEffect(() => {
    loadExercises()
      .then(setAll)
      .catch((e) => setErr(String(e.message ?? e)))
  }, [])

  const list = useMemo(
    () =>
      filterExercises(all, {
        q,
        body,
        equip,
        idsOnly: favOnly ? favoriteExercises : undefined
      }),
    [all, q, body, equip, favOnly, favoriteExercises]
  )
  const shown = list.slice(0, limit)

  const backTarget =
    pickerContext?.source === 'plan-editor'
      ? '/plan-editor'
      : pickerContext?.source === 'session'
        ? '/session'
        : '/workout'

  const pickingDayLabel =
    typeof pickerContext?.dayIndex === 'number' && plan.days[pickerContext.dayIndex]
      ? `周${plan.days[pickerContext.dayIndex].weekday}`
      : null

  const handleCancelPick = () => {
    void triggerHaptic('light')
    velafitActions.setPickerContext(null)
    navigate(backTarget)
  }

  const handlePickExercise = (ex: Exercise) => {
    void triggerHaptic('medium')
    const target = pickerContext ? backTarget : '/plan-editor'
    if (!pickerContext) {
      velafitActions.setPickerContext({ source: 'plan-editor', dayIndex: 4 })
    }
    velafitActions.pickExerciseForContext(exerciseToPlanItem(ex))
    navigate(target)
  }

  const toggleBatchSelect = (ex: Exercise) => {
    void triggerHaptic('tick')
    setBatchSelected((prev) => {
      const exists = prev.some((item) => item.id === ex.id)
      return exists ? prev.filter((item) => item.id !== ex.id) : [...prev, ex]
    })
  }

  const handleConfirmBatchPick = () => {
    if (batchSelected.length === 0) return
    void triggerHaptic('success')
    const target = pickerContext ? backTarget : '/plan-editor'
    if (!pickerContext) {
      velafitActions.setPickerContext({ source: 'plan-editor', dayIndex: 4 })
    }
    velafitActions.pickExercisesBatchForContext(batchSelected.map((ex) => exerciseToPlanItem(ex)))
    setBatchSelected([])
    navigate(target)
  }

  const handleResetFilters = () => {
    void triggerHaptic('light')
    setQ('')
    setBody('all')
    setEquip('all')
    setFavOnly(false)
    setLimit(PAGE)
    setMenuOpen(false)
  }

  const hasActiveFilters = Boolean(q.trim()) || body !== 'all' || equip !== 'all' || favOnly

  return (
    <div className="screen p-library">
      <AmbientBackdrop mood="day" />
      <Statusbar />

      <div className="topbar">
        <div className="nav">
          <Link
            className="dot-btn"
            to={isPickMode ? backTarget : '/workout'}
            onClick={(e) => {
              if (isPickMode) {
                e.preventDefault()
                handleCancelPick()
              }
            }}
            aria-label="返回"
          >
            <svg width="19" height="19" aria-hidden="true">
              <use href="/icons.svg#back"></use>
            </svg>
          </Link>
          <span className="nav-title">{isPickMode ? '选择动作' : '动作库'}</span>
          <button
            type="button"
            className="dot-btn"
            aria-label="更多"
            aria-expanded={menuOpen}
            onClick={() => {
              void triggerHaptic('light')
              setMenuOpen((v) => !v)
            }}
          >
            <svg width="19" height="19" aria-hidden="true">
              <use href="/icons.svg#more"></use>
            </svg>
          </button>
        </div>
      </div>

      <main className="content">
        {isPickMode ? (
          <div
            className="card"
            style={{
              padding: '12px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              background: 'var(--surface-ai)',
              boxShadow: 'inset 0 0 0 1px rgba(107, 133, 248, .28)'
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <b style={{ fontSize: 'var(--fs-13)', color: 'var(--primary-deep)' }}>
                正在为训练计划{pickingDayLabel ? `（${pickingDayLabel}）` : ''}选择动作
              </b>
              <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                点击动作卡片右侧「＋ 选入」即可直接添加并返回
              </span>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ height: 34, padding: '0 12px', fontSize: 'var(--fs-12)', flex: '0 0 auto' }}
              onClick={handleCancelPick}
            >
              取消
            </button>
          </div>
        ) : null}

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
            placeholder="搜索动作名称、肌群或器械，如 划船 / dumbbell"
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
          {q ? (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => {
                setQ('')
                setLimit(PAGE)
              }}
              style={{
                width: 24,
                height: 24,
                borderRadius: 'var(--r-pill)',
                background: 'var(--surface-3)',
                color: 'var(--muted)',
                fontSize: 12,
                display: 'grid',
                placeItems: 'center'
              }}
            >
              ✕
            </button>
          ) : null}
        </label>

        {/* 第一排：全部 + 收藏 + 全部 10 个部位（横向可滚动） */}
        <div
          className="chips-row"
          aria-label="部位筛选"
          style={{
            display: 'flex',
            flexWrap: 'nowrap',
            overflowX: 'auto',
            gap: 8,
            paddingBottom: 2,
            scrollbarWidth: 'none'
          }}
        >
          <button
            type="button"
            className={body === 'all' && !favOnly ? 'chip-f on' : 'chip-f'}
            style={{ padding: '0 14px', height: 40 }}
            onClick={() => {
              void triggerHaptic('tick')
              setBody('all')
              setFavOnly(false)
              setLimit(PAGE)
            }}
          >
            全部
          </button>
          <button
            type="button"
            className={favOnly ? 'chip-f on' : 'chip-f'}
            style={{ padding: '0 14px', height: 40 }}
            onClick={() => {
              void triggerHaptic('tick')
              setFavOnly((v) => !v)
              setLimit(PAGE)
            }}
          >
            ★ 收藏 ({favoriteExercises.length})
          </button>
          {BODY_PARTS.map((b) => (
            <button
              type="button"
              key={b.key}
              className={body === b.key ? 'chip-f on' : 'chip-f'}
              style={{ padding: '0 14px', height: 40 }}
              onClick={() => {
                void triggerHaptic('tick')
                setBody(b.key)
                setLimit(PAGE)
              }}
            >
              {b.label}
            </button>
          ))}
        </div>

        {/* 第二排：器械筛选栏（横向可滚动） */}
        <div
          aria-label="器械筛选"
          style={{
            display: 'flex',
            flexWrap: 'nowrap',
            overflowX: 'auto',
            gap: 8,
            marginTop: -6,
            paddingBottom: 2,
            scrollbarWidth: 'none'
          }}
        >
          {EQUIP_FILTERS.map((eq) => (
            <button
              type="button"
              key={eq.key}
              className={equip === eq.key ? 'chip-f on' : 'chip-f'}
              style={{ padding: '0 13px', height: 34, fontSize: 'var(--fs-12)' }}
              onClick={() => {
                void triggerHaptic('tick')
                setEquip(eq.key)
                setLimit(PAGE)
              }}
            >
              {eq.label}
            </button>
          ))}
        </div>

        <div className="lib-head">
          <b>
            {favOnly ? '收藏动作' : body === 'all' ? '全部动作' : bodyLabel(body)}
            {equip !== 'all' ? ` · ${EQUIP_FILTERS.find((e) => e.key === equip)?.label ?? equip}` : ''}
          </b>
          <span className="num">
            {list.length} 个 · 全部免费
          </span>
        </div>

        {err ? (
          <p className="src">{err}</p>
        ) : shown.length === 0 ? (
          <div
            className="card"
            style={{
              padding: '28px 16px',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10
            }}
          >
            <b style={{ fontSize: 'var(--fs-15)' }}>没有匹配的动作</b>
            <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
              {favOnly ? '你还没有收藏符合当前条件的动作' : '试试切换部位、器械或清空搜索关键词'}
            </span>
            {hasActiveFilters ? (
              <button
                type="button"
                className="btn btn-soft"
                style={{ height: 38, padding: '0 16px', fontSize: 'var(--fs-13)' }}
                onClick={handleResetFilters}
              >
                清空全部筛选
              </button>
            ) : null}
          </div>
        ) : (
          <div className="grid">
            {shown.map((ex) => {
              const isFav = favoriteExercises.includes(ex.id)
              const batchIndex = batchSelected.findIndex((item) => item.id === ex.id)
              const isBatchPicked = batchIndex >= 0
              return (
                <div
                  className="ex-card"
                  key={ex.id}
                  style={{
                    position: 'relative',
                    outline: isBatchPicked ? '2px solid var(--primary)' : undefined,
                    boxShadow: isBatchPicked ? '0 8px 22px rgba(248, 112, 80, .18)' : undefined
                  }}
                >
                  <Link
                    to={`/exercise?id=${ex.id}`}
                    style={{ display: 'flex', flexDirection: 'column', flex: 1 }}
                  >
                    <span className="ex-thumb" style={{ position: 'relative' }}>
                      <img
                        src={ex.image ?? '/assets/ex-dumbbell.png'}
                        alt={ex.name}
                        loading="lazy"
                        onError={(e) => {
                          ;(e.currentTarget as HTMLImageElement).src = '/assets/ex-dumbbell.png'
                        }}
                      />
                      {isBatchPicked ? (
                        <span
                          aria-label={`已勾选第 ${batchIndex + 1} 个`}
                          style={{
                            position: 'absolute',
                            top: 6,
                            left: 6,
                            minWidth: 24,
                            height: 24,
                            padding: '0 6px',
                            borderRadius: 'var(--r-pill)',
                            background: 'var(--primary)',
                            color: '#fff',
                            fontSize: 12,
                            fontWeight: 800,
                            display: 'grid',
                            placeItems: 'center',
                            boxShadow: '0 2px 8px rgba(248, 112, 80, .35)'
                          }}
                        >
                          ✓ {batchIndex + 1}
                        </span>
                      ) : null}
                      {isFav ? (
                        <span
                          aria-label="已收藏"
                          style={{
                            position: 'absolute',
                            top: 6,
                            right: 6,
                            width: 24,
                            height: 24,
                            borderRadius: 'var(--r-pill)',
                            background: 'rgba(11, 26, 51, .68)',
                            color: '#ffd166',
                            fontSize: 12,
                            display: 'grid',
                            placeItems: 'center'
                          }}
                        >
                          ★
                        </span>
                      ) : null}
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

                  {isPickMode ? (
                    <div
                      style={{
                        display: 'flex',
                        gap: 6,
                        padding: '8px 4px 0'
                      }}
                    >
                      <button
                        type="button"
                        className={isBatchPicked ? 'btn btn-primary' : 'btn btn-soft'}
                        style={{
                          height: 34,
                          padding: '0 10px',
                          borderRadius: 'var(--r-pill)',
                          fontSize: 'var(--fs-12)',
                          flex: 1
                        }}
                        onClick={() => toggleBatchSelect(ex)}
                      >
                        {isBatchPicked ? `✓ 已选 #${batchIndex + 1}` : '☐ 多选'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{
                          height: 34,
                          padding: '0 10px',
                          borderRadius: 'var(--r-pill)',
                          fontSize: 'var(--fs-12)',
                          flex: '0 0 auto'
                        }}
                        onClick={() => handlePickExercise(ex)}
                      >
                        单选
                      </button>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}

        {!err && shown.length < list.length ? (
          <div className="more">
            <button
              type="button"
              className="more-btn"
              onClick={() => setLimit((n) => n + PAGE * 2)}
            >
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

      {menuOpen ? (
        <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label="动作库选项">
          <div className="sheet-dim" onClick={() => setMenuOpen(false)} />
          <div className="sheet">
            <div className="sheet-grip" aria-hidden="true" />
            <div className="lg-modal-head">
              <b>动作库快捷操作</b>
              <button
                type="button"
                className="dot-btn"
                onClick={() => setMenuOpen(false)}
                aria-label="关闭"
              >
                ✕
              </button>
            </div>
            <div className="card links">
              <button
                type="button"
                className="link-row"
                onClick={() => {
                  void triggerHaptic('light')
                  setFavOnly((v) => !v)
                  setLimit(PAGE)
                  setMenuOpen(false)
                }}
              >
                <span>{favOnly ? '显示全部动作' : `仅看收藏动作 (${favoriteExercises.length})`}</span>
                <span className="lr-v">{favOnly ? '已开启' : '未开启'}</span>
              </button>
              <button
                type="button"
                className="link-row"
                disabled={!hasActiveFilters}
                style={{ opacity: hasActiveFilters ? 1 : 0.45 }}
                onClick={handleResetFilters}
              >
                <span>清空全部筛选</span>
                <span className="lr-v">{hasActiveFilters ? '重置' : '已是默认'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {isPickMode && batchSelected.length > 0 ? (
        <div
          style={{
            position: 'fixed',
            left: '50%',
            transform: 'translateX(-50%)',
            bottom: 86,
            width: 'calc(100% - 28px)',
            maxWidth: 366,
            zIndex: 75,
            background: 'rgba(11, 26, 51, 0.94)',
            backdropFilter: 'blur(14px)',
            borderRadius: 999,
            padding: '8px 10px 8px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            boxShadow: '0 14px 36px rgba(11, 26, 51, .28)'
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
            <b style={{ fontSize: 'var(--fs-13)', color: '#fff' }}>
              已选 {batchSelected.length} 个动作{pickingDayLabel ? ` → ${pickingDayLabel}` : ''}
            </b>
            <span
              style={{
                fontSize: 11,
                color: 'rgba(255,255,255,.72)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {batchSelected.map((e) => zhName(e.name)).join(' · ')}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => {
                void triggerHaptic('light')
                setBatchSelected([])
              }}
              style={{
                height: 34,
                padding: '0 10px',
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,.22)',
                background: 'transparent',
                color: '#fff',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              清空
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ height: 34, padding: '0 14px', borderRadius: 999, fontSize: 12, fontWeight: 700 }}
              onClick={handleConfirmBatchPick}
            >
              一键添加 ({batchSelected.length})
            </button>
          </div>
        </div>
      ) : null}

      <Tabbar active="workout" />
    </div>
  )
}
