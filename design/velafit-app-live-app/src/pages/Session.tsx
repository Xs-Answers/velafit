import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { SectionHead, Statusbar } from '../components'
import { AmbientBackdrop, SharePosterModal } from '../components/LiquidVisuals'
import { fireMilestoneConfetti } from '../components/MotionUI'
import { resolveMediaUrl } from '../lib/api'
import { cancelNativeRestTimer, startNativeRestTimer, triggerHaptic } from '../lib/native'
import { getState, velafitActions, setState, useVelaFitStore } from '../lib/store'
import './session.css'

type S = 'default' | 'rest' | 'done'

const INTENSITY_OPTIONS: { level: 1 | 2 | 3 | 4 | 5; label: string; desc: string }[] = [
  { level: 1, label: '轻松完成', desc: '呼吸平稳，动作游刃有余，适合恢复或热身周' },
  { level: 2, label: '稍有强度', desc: '肌肉有轻微泵感，余力充足，可考虑下次小幅加重量' },
  { level: 3, label: '强度适中', desc: '有一定挑战，但能够稳定且标准地完成每一组' },
  { level: 4, label: '比较吃力', desc: '最后 2 次接近力竭，目标肌群充血明显，刺激到位' },
  { level: 5, label: '竭尽全力', desc: '突破极限的高强度训练，请注意补充蛋白质与充分睡眠' }
]

const RELATED_EXERCISES = [
  { id: '0150', name: '高位下拉', en: 'Cable lateral pulldown', meta: '4 组 × 12 次 · 背阔肌', img: '/assets/ex-stretch.png' },
  { id: '0198', name: '坐姿绳索划船', en: 'Seated cable row', meta: '4 组 × 12 次 · 中背', img: '/assets/ex-barbell.png' },
  { id: '0292', name: '单臂哑铃划船', en: 'One-arm dumbbell row', meta: '4 组 × 10 次 · 背阔肌', img: '/assets/ex-dumbbell.png' },
  { id: '0203', name: '面拉', en: 'Cable rear delt row', meta: '3 组 × 15 次 · 三角肌后束', img: '/assets/ex-rope.png' }
]

export default function Session({ forceState }: { forceState?: S } = {}) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const raw = params.get('state') ?? 'default'
  const viewState: S = forceState ?? (raw === 'rest' || raw === 'done' ? raw : 'default')

  const store = useVelaFitStore()
  const leavingRef = useRef(false)
  const confettiFiredRef = useRef(false)

  useEffect(() => {
    if (viewState === 'done' && !confettiFiredRef.current) {
      confettiFiredRef.current = true
      void fireMilestoneConfetti()
    } else if (viewState !== 'done') {
      confettiFiredRef.current = false
    }
  }, [viewState])

  const [quitModalOpen, setQuitModalOpen] = useState(false)
  const [moreSheetOpen, setMoreSheetOpen] = useState(false)
  const [posterOpen, setPosterOpen] = useState(false)

  // 自动初始化：任何 URL 入口直入 /session 绝不白屏
  useEffect(() => {
    if (!store.activeSession && !leavingRef.current) {
      velafitActions.startSession()
    }
  }, [store.activeSession])

  const sess = store.activeSession

  // 训练中走表（每秒 +1）
  useEffect(() => {
    if (viewState !== 'default') return
    const id = window.setInterval(() => {
      velafitActions.tickSessionTimer()
    }, 1000)
    return () => window.clearInterval(id)
  }, [viewState])

  // 组间休息真实倒计时
  useEffect(() => {
    if (viewState !== 'rest') return
    const id = window.setInterval(() => {
      const finished = velafitActions.tickRestTimer()
      if (finished) {
        void triggerHaptic('heavy')
        void cancelNativeRestTimer()
        if (getState().activeSession?.followAlong) {
          navigate('/session')
        }
      }
    }, 1000)
    return () => window.clearInterval(id)
  }, [viewState, navigate])

  const fmt = (v: number) =>
    `${String(Math.floor(Math.max(0, v) / 60)).padStart(2, '0')}:${String(Math.max(0, v) % 60).padStart(2, '0')}`

  const fallbackExercises = store.plan.days[4]?.exercises ?? store.plan.days[0]?.exercises ?? []
  const exercises = sess?.exercises?.length
    ? sess.exercises
    : fallbackExercises.map((e) => ({ ...e, completedSets: [] }))
  const exerciseIdx = Math.min(sess?.exerciseIdx ?? 0, Math.max(0, exercises.length - 1))
  const curEx = exercises[exerciseIdx] ?? {
    exerciseId: '0027',
    name: '杠铃划船',
    img: '/assets/ex-barbell.png',
    sets: 4,
    reps: 10,
    weightKg: 20,
    muscle: '背部',
    completedSets: []
  }

  const completedCount = curEx.completedSets.length
  const currentSetNumber = Math.min(curEx.sets, completedCount + 1)
  const nextEx = exercises[exerciseIdx + 1] ?? null

  const restLeft = sess?.restSecLeft ?? store.plan.defaultRestSec
  const restTotal = Math.max(1, sess?.restTotalSec ?? store.plan.defaultRestSec)
  const restPct = Math.min(100, Math.max(0, (restLeft / restTotal) * 100))

  // 训练完成页真实统计
  const doneSummary = useMemo(() => {
    const allSets = exercises.flatMap((e) => e.completedSets)
    const hasCompletedAny = allSets.length > 0
    const completedSets = hasCompletedAny
      ? allSets.length
      : exercises.reduce((s, e) => s + e.sets, 0) || 16
    const totalVolumeKg = hasCompletedAny
      ? Math.round(allSets.reduce((sum, st) => sum + (st.weightKg > 0 ? st.weightKg : 25) * st.reps, 0))
      : Math.round(exercises.reduce((sum, e) => sum + (e.weightKg > 0 ? e.weightKg : 25) * e.reps * e.sets, 0))
    const rawSec = sess?.elapsedSec && sess.elapsedSec > 0 ? sess.elapsedSec : 52 * 60 + 18
    const min = Math.floor(rawSec / 60)
    const sec = rawSec % 60
    const calcDurationMin = Math.max(1, Math.round(Math.max(120, sess?.elapsedSec ?? rawSec) / 60))
    const intensity = sess?.intensity ?? 3
    const kcal = Math.max(60, Math.round(calcDurationMin * (6.5 + intensity * 1.1)))
    return { min, sec, completedSets, totalVolumeKg, kcal, intensity }
  }, [exercises, sess?.elapsedSec, sess?.intensity])

  const selectedIntensityMeta =
    INTENSITY_OPTIONS.find((x) => x.level === doneSummary.intensity) ?? INTENSITY_OPTIONS[2]

  const switchToExercise = (targetIdx: number) => {
    if (!sess || targetIdx < 0 || targetIdx >= sess.exercises.length) return
    void triggerHaptic('tick')
    setState((s) => {
      if (!s.activeSession) return s
      const target = s.activeSession.exercises[targetIdx]
      if (!target) return s
      return {
        ...s,
        activeSession: {
          ...s.activeSession,
          exerciseIdx: targetIdx,
          currentWeightKg: target.weightKg,
          currentReps: target.reps,
          setElapsedSec: 0
        }
      }
    })
  }

  const handleCompleteSet = () => {
    const { allDone } = velafitActions.completeCurrentSet()
    void triggerHaptic('medium')
    if (allDone) {
      void cancelNativeRestTimer()
      navigate('/session-done')
    } else {
      const restSec = store.plan.defaultRestSec
      void startNativeRestTimer(restSec, 'VelaFit 组间休息倒计时', `休息 ${restSec} 秒后开始下一组`)
      navigate('/session-rest')
    }
  }

  const handleManualRest = () => {
    void triggerHaptic('light')
    setState((s) =>
      s.activeSession
        ? {
            ...s,
            activeSession: {
              ...s.activeSession,
              restSecLeft: s.plan.defaultRestSec,
              restTotalSec: s.plan.defaultRestSec
            }
          }
        : s
    )
    void startNativeRestTimer(store.plan.defaultRestSec, 'VelaFit 组间休息', `下一组：${curEx.name}`)
    navigate('/session-rest')
  }

  const handleEndRest = () => {
    void triggerHaptic('light')
    void cancelNativeRestTimer()
    navigate('/session')
  }

  const handleAbandonConfirm = () => {
    leavingRef.current = true
    void triggerHaptic('warning')
    void cancelNativeRestTimer()
    velafitActions.abandonSession()
    setQuitModalOpen(false)
    navigate('/workout')
  }

  const handleSaveFinished = () => {
    leavingRef.current = true
    void cancelNativeRestTimer()
    velafitActions.saveFinishedSession()
    void triggerHaptic('success')
    navigate('/')
  }

  const handleReplaceInLibrary = () => {
    void triggerHaptic('light')
    setMoreSheetOpen(false)
    velafitActions.setPickerContext({ source: 'session' })
    navigate('/library?mode=pick')
  }

  const formattedDate = useMemo(() => {
    const d = sess?.date ?? store.selectedDate
    const [y, m, day] = d.split('-')
    return y && m && day ? `${y} 年 ${Number(m)} 月 ${Number(day)} 日` : d
  }, [sess?.date, store.selectedDate])

  const posterArgs = useMemo(
    () => ({
      badge: 'VelaFit · 训练完成打卡',
      title: sess?.title ?? '力量训练打卡',
      subtitle: `${formattedDate} · ${selectedIntensityMeta.label}`,
      primaryStat: `${doneSummary.kcal}`,
      primaryUnit: '训练消耗 kcal',
      stats: [
        { label: '训练时长', value: `${doneSummary.min}m ${doneSummary.sec}s` },
        { label: '完成组数', value: `${doneSummary.completedSets} 组` },
        { label: '累计容量', value: `${doneSummary.totalVolumeKg.toLocaleString()} kg` },
        { label: '健康同步', value: 'Health Connect' }
      ],
      accent: '#2fd167'
    }),
    [sess?.title, formattedDate, selectedIntensityMeta.label, doneSummary]
  )

  return (
    <>
      <div className="screen p-session" data-state={viewState}>
        <AmbientBackdrop mood={viewState === 'done' ? 'mint' : 'coral'} />
        <Statusbar />

        <div className="topbar">
          <div className="nav">
            <button
              type="button"
              className="dot-btn"
              aria-label="放弃训练"
              onClick={() => {
                void triggerHaptic('light')
                if (viewState === 'done') {
                  handleSaveFinished()
                } else {
                  setQuitModalOpen(true)
                }
              }}
            >
              <svg width="18" height="18" aria-hidden="true">
                <use href="/icons.svg#close"></use>
              </svg>
            </button>
            <div className="nav-mid">
              <span className="nav-title-sm">{sess?.title ?? '力量训练'}</span>
              <span className="nav-sub">
                {viewState === 'done'
                  ? '训练结算'
                  : `动作 ${exerciseIdx + 1} / ${Math.max(1, exercises.length)}${sess?.paused ? ' · 已暂停' : ''}`}
              </span>
            </div>
            <button
              type="button"
              className="dot-btn"
              aria-label="更多设置"
              onClick={() => {
                void triggerHaptic('light')
                if (viewState === 'done') setPosterOpen(true)
                else setMoreSheetOpen(true)
              }}
            >
              <svg width="19" height="19" aria-hidden="true">
                <use href={viewState === 'done' ? '/icons.svg#share' : '/icons.svg#more'}></use>
              </svg>
            </button>
          </div>
          <div className="steps" role="tablist" aria-label="动作进度">
            {exercises.map((ex, i) => {
              const isDoneOrCurrent = i <= exerciseIdx || ex.completedSets.length >= ex.sets
              return (
                <i
                  key={`${ex.exerciseId}-${i}`}
                  className={isDoneOrCurrent ? 'on' : ''}
                  title={`${i + 1}. ${ex.name}`}
                  style={{ cursor: 'pointer', height: i === exerciseIdx ? 5 : 3 }}
                  onClick={() => switchToExercise(i)}
                ></i>
              )
            })}
          </div>
        </div>

        <main className="content has-footer">
          {/* ===== 训练中视图 ===== */}
          <div className="p-work">
            <section className="card work">
              <div className="work-top">
                <div className="work-name">
                  <b>{curEx.name}</b>
                  <span>{curEx.sets} 组</span>
                </div>
                <div className="work-total">
                  <b>{fmt(sess?.elapsedSec ?? 0)}</b>
                  <span>累计时间</span>
                </div>
              </div>

              <div className="timer">
                <div>
                  <div className="timer-num num">{fmt(sess?.setElapsedSec ?? 0)}</div>
                  <div className="timer-cap">{sess?.paused ? '已暂停计时' : '本组计时'}</div>
                </div>
                <div className="work-actions">
                  <button
                    type="button"
                    className="wa"
                    aria-label={sess?.paused ? '继续训练' : '暂停训练'}
                    onClick={() => {
                      void triggerHaptic('light')
                      velafitActions.toggleSessionPause()
                    }}
                  >
                    <svg aria-hidden="true">
                      <use href={sess?.paused ? '/icons.svg#play' : '/icons.svg#pause'}></use>
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="wa done"
                    aria-label="提前完成结算"
                    onClick={() => {
                      void triggerHaptic('medium')
                      navigate('/session-done')
                    }}
                  >
                    <svg aria-hidden="true">
                      <use href="/icons.svg#check"></use>
                    </svg>
                  </button>
                </div>
              </div>

              <div className="sets" style={{ flexWrap: 'wrap' }}>
                {Array.from({ length: curEx.sets }).map((_, i) => {
                  if (i < completedCount) {
                    return (
                      <span className="set done" key={i}>
                        <svg aria-hidden="true">
                          <use href="/icons.svg#check"></use>
                        </svg>
                      </span>
                    )
                  }
                  if (i === completedCount) {
                    return (
                      <span className="set now" key={i}>
                        {i + 1}
                      </span>
                    )
                  }
                  return (
                    <span className="set" key={i}>
                      {i + 1}
                    </span>
                  )
                })}
                <button
                  type="button"
                  onClick={() => {
                    void triggerHaptic('tick')
                    setState((s) => {
                      if (!s.activeSession) return s
                      const nextExs = s.activeSession.exercises.map((ex, idx) =>
                        idx === exerciseIdx ? { ...ex, sets: Math.min(12, ex.sets + 1) } : ex
                      )
                      return { ...s, activeSession: { ...s.activeSession, exercises: nextExs } }
                    })
                  }}
                  style={{
                    height: '28px',
                    padding: '0 10px',
                    borderRadius: '999px',
                    background: 'var(--primary-soft)',
                    color: 'var(--primary-deep)',
                    fontSize: '12px',
                    fontWeight: 700
                  }}
                >
                  ＋ 添加一组
                </button>
                <span className="sets-hint">
                  已完成 {completedCount} / {curEx.sets} 组
                </span>
              </div>

              {/* 跟练模式内联动作示范图（对标笔记 02-05） */}
              {sess?.followAlong ? (
                <div
                  style={{
                    marginTop: '12px',
                    borderRadius: '18px',
                    overflow: 'hidden',
                    background: 'var(--surface-2)',
                    border: '1px solid var(--line)',
                    position: 'relative',
                    display: 'grid',
                    placeItems: 'center',
                    padding: '10px'
                  }}
                >
                  <img
                    src={resolveMediaUrl(curEx.img)}
                    alt={curEx.name}
                    style={{ width: '100%', maxHeight: '164px', objectFit: 'contain', borderRadius: '12px' }}
                  />
                  <span
                    style={{
                      position: 'absolute',
                      left: '10px',
                      top: '10px',
                      padding: '3px 9px',
                      borderRadius: '999px',
                      background: 'rgba(11, 26, 51, 0.72)',
                      color: '#fff',
                      fontSize: '11px',
                      fontWeight: 700
                    }}
                  >
                    跟练示范 · {curEx.muscle}
                  </span>
                </div>
              ) : null}

              {/* 全组明细同屏一览表（对标笔记 02-04） */}
              <div
                style={{
                  marginTop: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: '42px 1fr 1fr 56px', fontSize: '11px', color: 'var(--muted)', padding: '0 8px' }}>
                  <span>组次</span>
                  <span>重量</span>
                  <span>次数</span>
                  <span style={{ textAlign: 'right' }}>状态</span>
                </div>
                {Array.from({ length: curEx.sets }).map((_, i) => {
                  const doneSet = curEx.completedSets[i]
                  const isNow = i === completedCount
                  return (
                    <div
                      key={i}
                      className="num"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '42px 1fr 1fr 56px',
                        alignItems: 'center',
                        padding: '8px 10px',
                        borderRadius: '12px',
                        background: doneSet
                          ? 'rgba(47, 209, 103, 0.12)'
                          : isNow
                            ? 'var(--primary-soft)'
                            : 'var(--surface-2)',
                        fontSize: '13px',
                        fontWeight: 600
                      }}
                    >
                      <span>#{i + 1}</span>
                      <span>{doneSet ? `${doneSet.weightKg} kg` : `${sess?.currentWeightKg ?? curEx.weightKg} kg`}</span>
                      <span>{doneSet ? `${doneSet.reps} 次` : `${sess?.currentReps ?? curEx.reps} 次`}</span>
                      <span style={{ textAlign: 'right', color: doneSet ? '#146c36' : isNow ? 'var(--primary-deep)' : 'var(--muted)' }}>
                        {doneSet ? '✓ 完成' : isNow ? '进行中' : '待练'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </section>

            <div className="params">
              <div className="param">
                <span className="param-k">重量（步进 2.5kg）</span>
                <div className="stepper">
                  <button
                    type="button"
                    className="st-btn"
                    aria-label="减少重量"
                    onClick={() => {
                      void triggerHaptic('tick')
                      velafitActions.adjustSessionParams(-2.5, 0)
                    }}
                  >
                    −
                  </button>
                  <b>
                    {sess?.currentWeightKg ?? curEx.weightKg}
                    <span>kg</span>
                  </b>
                  <button
                    type="button"
                    className="st-btn"
                    aria-label="增加重量"
                    onClick={() => {
                      void triggerHaptic('tick')
                      velafitActions.adjustSessionParams(2.5, 0)
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
              <div className="param">
                <span className="param-k">次数（步进 1 次）</span>
                <div className="stepper">
                  <button
                    type="button"
                    className="st-btn"
                    aria-label="减少次数"
                    onClick={() => {
                      void triggerHaptic('tick')
                      velafitActions.adjustSessionParams(0, -1)
                    }}
                  >
                    −
                  </button>
                  <b>
                    {sess?.currentReps ?? curEx.reps}
                    <span>次</span>
                  </b>
                  <button
                    type="button"
                    className="st-btn"
                    aria-label="增加次数"
                    onClick={() => {
                      void triggerHaptic('tick')
                      velafitActions.adjustSessionParams(0, 1)
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <section
              className="card"
              style={{ padding: 'var(--s4)', display: 'flex', alignItems: 'center', gap: 'var(--s3)' }}
            >
              <img
                src={resolveMediaUrl((nextEx ?? curEx).img, '/assets/ex-stretch.png')}
                alt=""
                style={{ width: '52px', height: '52px', objectFit: 'contain', flex: '0 0 52px' }}
              />
              <div style={{ flex: '1', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <b style={{ fontSize: 'var(--fs-15)', fontWeight: '600' }}>
                  {nextEx
                    ? `下一个：${nextEx.name}`
                    : completedCount + 1 < curEx.sets
                      ? `下一组：${curEx.name}（第 ${completedCount + 2} 组）`
                      : `当前动作：${curEx.name}（最后一组）`}
                </b>
                <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                  {(nextEx ?? curEx).sets} 组 × {(nextEx ?? curEx).reps} 次 · {(nextEx ?? curEx).muscle}
                </span>
              </div>
              <Link
                to={`/exercise?id=${(nextEx ?? curEx).exerciseId}`}
                className="btn btn-ghost"
                style={{
                  height: '44px',
                  padding: '0 14px',
                  fontSize: 'var(--fs-12)',
                  borderRadius: 'var(--r-sm)',
                  flex: '0 0 auto'
                }}
              >
                动作详情
              </Link>
            </section>

            <section
              className="card"
              style={{ padding: 'var(--s4)', display: 'flex', alignItems: 'flex-start', gap: 'var(--s3)' }}
            >
              <span
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '10px',
                  background: sess?.followAlong ? 'var(--primary-soft)' : 'var(--surface-3)',
                  display: 'grid',
                  placeItems: 'center',
                  flex: '0 0 30px',
                  color: sess?.followAlong ? 'var(--primary-deep)' : 'var(--muted)'
                }}
              >
                <svg width="16" height="16" aria-hidden="true">
                  <use href="/icons.svg#spark"></use>
                </svg>
              </span>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <b style={{ fontSize: 'var(--fs-15)', fontWeight: '600' }}>跟练模式</b>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(sess?.followAlong)}
                    className="chip"
                    onClick={() => {
                      void triggerHaptic('light')
                      velafitActions.toggleFollowAlong()
                    }}
                    style={{
                      height: 28,
                      padding: '0 10px',
                      fontSize: 'var(--fs-12)',
                      fontWeight: 600,
                      background: sess?.followAlong ? 'var(--ink)' : 'var(--surface-3)',
                      color: sess?.followAlong ? '#fff' : 'var(--muted)'
                    }}
                  >
                    {sess?.followAlong ? '已开启 · 自动下一组' : '已关闭 · 手动控制'}
                  </button>
                </div>
                <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)', lineHeight: '1.6' }}>
                  开启跟练模式后，「完成本组」自动进入组间倒计时，休息归零时震动提醒并自动回到下一组训练。
                </span>
              </div>
            </section>
          </div>

          {/* ===== 组间休息视图 ===== */}
          <div className="p-rest card rest">
            <span className="rest-label">
              {restLeft > 0
                ? `组间休息${sess?.followAlong ? ' · 结束后自动进入下一组' : ''}`
                : '休息完成 · 准备开始下一组'}
            </span>
            <span className="rest-num num">{fmt(restLeft)}</span>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ height: 36, padding: '0 14px', fontSize: 'var(--fs-13)', borderRadius: 'var(--r-pill)' }}
                onClick={() => {
                  void triggerHaptic('tick')
                  velafitActions.adjustRestSec(-15)
                }}
              >
                − 15s
              </button>
              <button
                type="button"
                className="btn btn-soft"
                style={{ height: 36, padding: '0 14px', fontSize: 'var(--fs-13)', borderRadius: 'var(--r-pill)' }}
                onClick={() => {
                  void triggerHaptic('tick')
                  velafitActions.adjustRestSec(15)
                }}
              >
                + 15s
              </button>
            </div>

            <div className="bar" style={{ width: '100%' }}>
              <i style={{ width: `${restPct}%`, background: 'var(--c-food)' }}></i>
            </div>

            <div className="rest-next">
              <img src={resolveMediaUrl(curEx.img, '/assets/ex-barbell.png')} alt={curEx.name} />
              <div className="rn-body" style={{ flex: 1 }}>
                <b>
                  接下来：第 {currentSetNumber} 组 · {curEx.name}
                </b>
                <span>
                  {sess?.currentWeightKg ?? curEx.weightKg} kg × {sess?.currentReps ?? curEx.reps} 次 · {curEx.muscle}
                </span>
              </div>
              <Link
                to={`/exercise?id=${curEx.exerciseId}`}
                style={{ fontSize: 'var(--fs-12)', color: 'var(--primary-deep)', fontWeight: 600 }}
              >
                要领
              </Link>
            </div>

            <p
              style={{
                margin: '0',
                fontSize: 'var(--fs-12)',
                color: 'var(--muted)',
                textAlign: 'center',
                lineHeight: '1.6'
              }}
            >
              深呼吸放松斜方肌与核心，把注意力放回目标肌群。恢复好即可开始下一组。
            </p>
          </div>

          <section className="rest-related">
            <SectionHead title="其它推荐动作" href="/library" more="动作库" />
            <div className="card rel-list">
              {RELATED_EXERCISES.map((rel) => (
                <Link className="rel-item" to={`/exercise?id=${rel.id}`} key={rel.id}>
                  <span className="rel-thumb">
                    <img src={rel.img} alt={rel.name} />
                  </span>
                  <span className="rel-body">
                    <b>{rel.name}</b>
                    <em>{rel.en}</em>
                    <span>{rel.meta}</span>
                  </span>
                  <svg aria-hidden="true">
                    <use href="/icons.svg#chev"></use>
                  </svg>
                </Link>
              ))}
            </div>
          </section>

          {/* ===== 训练完成视图 ===== */}
          <div className="p-done finish">
            <section className="card done-hero">
              <h2>训练完成</h2>
              <p>
                {sess?.title ?? '背部训练日'} · {formattedDate}
              </p>
            </section>

            <div className="done-grid">
              <div className="dg">
                <b>
                  {doneSummary.min}
                  <span style={{ fontSize: 'var(--fs-12)' }}>min</span>
                  {String(doneSummary.sec).padStart(2, '0')}
                  <span style={{ fontSize: 'var(--fs-12)' }}>s</span>
                </b>
                <span>总时长</span>
              </div>
              <div className="dg">
                <b>{doneSummary.completedSets}</b>
                <span>完成组数</span>
              </div>
              <div className="dg">
                <b>
                  {doneSummary.totalVolumeKg.toLocaleString()}
                  <span style={{ fontSize: 'var(--fs-12)' }}> kg</span>
                </b>
                <span>总容量</span>
              </div>
              <div className="dg">
                <b>
                  {doneSummary.kcal}
                  <span style={{ fontSize: 'var(--fs-12)' }}> kcal</span>
                </b>
                <span>训练消耗</span>
              </div>
            </div>

            <section className="card intensity">
              <div className="int-row" role="radiogroup" aria-label="训练强度评估">
                {INTENSITY_OPTIONS.map((opt) => {
                  const active = doneSummary.intensity === opt.level
                  return (
                    <button
                      type="button"
                      key={opt.level}
                      role="radio"
                      aria-checked={active}
                      className={active ? 'int-c on' : 'int-c'}
                      onClick={() => {
                        void triggerHaptic('light')
                        velafitActions.setSessionIntensity(opt.level)
                      }}
                    >
                      <img src={`/assets/int-${opt.level}.png`} alt={opt.label} />
                      <span>{opt.label}</span>
                    </button>
                  )
                })}
              </div>
              <p className="int-pick">
                {selectedIntensityMeta.label} · {selectedIntensityMeta.desc}
              </p>
            </section>

            <section className="card links" style={{ padding: '2px var(--s4)' }}>
              <div
                className="link-row"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '14px 0',
                  fontSize: 'var(--fs-15)',
                  fontWeight: '500'
                }}
              >
                <span>已同步到 Health Connect</span>
                <span style={{ fontSize: 'var(--fs-12)', color: 'var(--c-ok-deep)', fontWeight: '600' }}>
                  {store.profile.healthConnectSynced ? '刚刚 · Android 原生' : '本地就绪'}
                </span>
              </div>
              <div
                className="link-row"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '14px 0',
                  borderTop: '1px solid var(--line)',
                  fontSize: 'var(--fs-15)',
                  fontWeight: '500'
                }}
              >
                <span>待写入训练与热量账本</span>
                <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)', fontWeight: '500' }}>
                  {sess?.title ?? '传统力量训练'}
                </span>
              </div>
            </section>

            <button
              type="button"
              className="btn btn-soft btn-block"
              onClick={() => {
                void triggerHaptic('light')
                setPosterOpen(true)
              }}
            >
              <svg width="17" height="17" aria-hidden="true">
                <use href="/icons.svg#share"></use>
              </svg>
              生成训练打卡海报
            </button>
          </div>
        </main>

        <div className="screen-footer foot-work">
          <button
            type="button"
            className="btn btn-ghost"
            style={{ flex: '0 0 auto', width: '112px' }}
            onClick={handleManualRest}
          >
            休息
          </button>
          <button type="button" className="btn btn-primary" onClick={handleCompleteSet}>
            完成本组
          </button>
        </div>

        <div className="screen-footer foot-rest">
          <button
            type="button"
            className="btn btn-ghost"
            style={{ flex: '0 0 auto', width: '112px' }}
            onClick={handleEndRest}
          >
            跳过休息
          </button>
          <button type="button" className="btn btn-primary" onClick={handleEndRest}>
            结束休息 · 下一组
          </button>
        </div>

        <div className="screen-footer foot-done">
          <button type="button" className="btn btn-primary btn-block" onClick={handleSaveFinished}>
            保存训练记录
          </button>
        </div>
      </div>

      <SharePosterModal open={posterOpen} onClose={() => setPosterOpen(false)} posterArgs={posterArgs} />

      {/* 左上角退出保护弹窗 */}
      {quitModalOpen ? (
        <div
          className="lg-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setQuitModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(11, 26, 51, 0.44)',
            backdropFilter: 'blur(8px)',
            zIndex: 85,
            display: 'grid',
            alignItems: 'end',
            justifyItems: 'center'
          }}
        >
          <section
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 390,
              borderRadius: '24px 24px 0 0',
              padding: '20px 20px 32px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10
            }}
          >
            <b style={{ fontSize: 'var(--fs-17)' }}>结束本次训练？</b>
            <p style={{ margin: '0 0 6px', fontSize: 'var(--fs-13)', color: 'var(--muted)', lineHeight: 1.6 }}>
              你可以直接结算已完成的组数并计入今日消耗，或放弃本次训练记录。
            </p>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => {
                setQuitModalOpen(false)
                void cancelNativeRestTimer()
                navigate('/session-done')
              }}
            >
              结束并直接结算
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-block"
              style={{ color: 'var(--c-alert-deep)' }}
              onClick={handleAbandonConfirm}
            >
              放弃本次训练
            </button>
            <button type="button" className="btn btn-soft btn-block" onClick={() => setQuitModalOpen(false)}>
              继续练
            </button>
          </section>
        </div>
      ) : null}

      {/* 顶栏右侧「更多」动作与设置抽屉 */}
      {moreSheetOpen ? (
        <div
          className="lg-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setMoreSheetOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(11, 26, 51, 0.44)',
            backdropFilter: 'blur(8px)',
            zIndex: 85,
            display: 'grid',
            alignItems: 'end',
            justifyItems: 'center'
          }}
        >
          <section
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 390,
              borderRadius: '24px 24px 0 0',
              padding: '20px 20px 32px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <b style={{ fontSize: 'var(--fs-17)' }}>训练控制与动作切换</b>
              <button type="button" className="dot-btn" onClick={() => setMoreSheetOpen(false)} aria-label="关闭">
                ✕
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 12px',
                borderRadius: 'var(--r-md)',
                background: 'var(--surface-3)'
              }}
            >
              <div>
                <b style={{ fontSize: 'var(--fs-15)' }}>跟练自动推进</b>
                <div style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                  休息倒计时结束后自动跳回下一组
                </div>
              </div>
              <button
                type="button"
                className={sess?.followAlong ? 'btn btn-primary' : 'btn btn-ghost'}
                style={{ height: 36, padding: '0 14px', fontSize: 'var(--fs-12)' }}
                onClick={() => {
                  void triggerHaptic('light')
                  velafitActions.toggleFollowAlong()
                }}
              >
                {sess?.followAlong ? '已开启' : '已关闭'}
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>点击切换本次课表动作：</span>
              {exercises.map((ex, i) => (
                <button
                  key={`${ex.exerciseId}-${i}`}
                  type="button"
                  onClick={() => {
                    switchToExercise(i)
                    setMoreSheetOpen(false)
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    borderRadius: 'var(--r-sm)',
                    background: i === exerciseIdx ? 'var(--primary-soft)' : 'var(--surface)',
                    boxShadow: 'inset 0 0 0 1px var(--line)',
                    textAlign: 'left'
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: 'var(--fs-13)' }}>
                    {i + 1}. {ex.name}
                  </span>
                  <span className="num" style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                    {ex.completedSets.length}/{ex.sets} 组
                  </span>
                </button>
              ))}
            </div>

            <button type="button" className="btn btn-soft btn-block" onClick={handleReplaceInLibrary}>
              去动作库替换当前动作
            </button>
          </section>
        </div>
      ) : null}
    </>
  )
}
