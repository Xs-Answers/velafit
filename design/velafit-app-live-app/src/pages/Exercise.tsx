import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { SectionHead, Statusbar } from '../components'
import { AmbientBackdrop, SharePosterModal } from '../components/LiquidVisuals'
import { resolveMediaUrl } from '../lib/api'
import { zhName } from '../lib/exerciseNames'
import {
  bodyLabel,
  equipLabel,
  exerciseToPlanItem,
  loadExercises,
  muscleLabel,
  type Exercise as ExerciseItem
} from '../lib/exercises'
import { triggerHaptic } from '../lib/native'
import { velafitActions, useVelaFitStore } from '../lib/store'
import './exercise.css'

const FALLBACK_0027: ExerciseItem = {
  id: '0027',
  name: 'barbell bent over row',
  body: 'back',
  equip: 'barbell',
  target: 'lats',
  group: 'upper back',
  secondary: ['biceps', 'rear delt', 'spine'],
  image: resolveMediaUrl('/assets/ex-barbell.png'),
  gif: resolveMediaUrl('/media/videos/0027-eZyBC3j.gif'),
  zh: '双脚与髋同宽站立，屈髋前倾约 45°，双手正握杠铃，握距略宽于肩，背部保持中立不要塌腰。呼气，先收紧肩胛骨再启动，把杠铃沿大腿方向拉向下腹，肘部贴近身体。在顶端停 1 秒感受背部收缩；吸气用 2 秒缓慢下放，回到手臂自然下垂的位置。',
  en: 'Stand with your feet hip-width apart, hinge forward at the hips to roughly a 45-degree torso angle, and grasp the barbell with an overhand grip slightly wider than shoulder-width. Keep your spine neutral and core braced. Exhale, retract your shoulder blades first, and row the barbell along your thighs toward your lower abdomen. Pause for 1 second at peak contraction, then inhale and lower the bar under control over 2 seconds.',
  attr: 'hasaneyldrm/exercises-dataset · © Gym visual'
}

function parseSteps(zh: string): string[] {
  return zh
    .split(/(?<=[。！？；])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 5)
    .slice(0, 6)
}

export default function Exercise() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const activeId = params.get('id') || '0027'

  const store = useVelaFitStore()
  const [ex, setEx] = useState<ExerciseItem | null>(() => (activeId === '0027' ? FALLBACK_0027 : null))
  const [err, setErr] = useState<string | null>(null)
  const [playing, setPlaying] = useState(true)
  const [zoomOpen, setZoomOpen] = useState(false)
  const [expandEn, setExpandEn] = useState(false)
  const [posterOpen, setPosterOpen] = useState(false)
  const [addPlanOpen, setAddPlanOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const showToast = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast((c) => (c === msg ? null : c)), 2400)
  }

  useEffect(() => {
    setErr(null)
    setPlaying(true)
    setExpandEn(false)
    loadExercises()
      .then((list) => {
        const hit = list.find((x) => x.id === activeId)
        if (hit) {
          setEx(hit)
        } else if (activeId === '0027') {
          setEx(FALLBACK_0027)
        } else {
          setErr('动作库中暂未找到该编号动作')
        }
      })
      .catch(() => {
        if (activeId === '0027') {
          setEx(FALLBACK_0027)
        } else {
          setErr('离线动作库暂未就绪，已切换至内置动作数据')
          setEx(FALLBACK_0027)
        }
      })
  }, [activeId])

  const currentEx = ex ?? FALLBACK_0027
  const cnTitle = zhName(currentEx.name)
  const stepList = useMemo(() => parseSteps(currentEx.zh ?? ''), [currentEx.zh])
  const isFav = store.favoriteExercises.includes(currentEx.id)
  const pr = store.personalRecords[currentEx.id]
  const pickerCtx = store.pickerContext

  const mediaSrc = useMemo(() => {
    if (playing && currentEx.gif) return currentEx.gif
    return currentEx.image ?? currentEx.gif ?? '/assets/ex-dumbbell.png'
  }, [playing, currentEx.gif, currentEx.image])

  const primaryMuscles = useMemo(() => {
    const arr = [muscleLabel(currentEx.target), muscleLabel(currentEx.group)].filter(Boolean)
    return Array.from(new Set(arr.length ? arr : [bodyLabel(currentEx.body) || '核心肌群']))
  }, [currentEx.target, currentEx.group, currentEx.body])

  const secondaryMuscles = useMemo(() => {
    const arr = (currentEx.secondary ?? []).map((m) => muscleLabel(m)).filter(Boolean)
    return Array.from(new Set(arr)).slice(0, 5)
  }, [currentEx.secondary])

  const handleBack = () => {
    void triggerHaptic('tick')
    if (window.history.length > 1) navigate(-1)
    else navigate('/library')
  }

  const handleToggleFav = () => {
    void triggerHaptic('light')
    velafitActions.toggleFavoriteExercise(currentEx.id)
    showToast(isFav ? '已从收藏动作移除' : `已收藏「${cnTitle}」`)
  }

  const handlePickForContext = () => {
    if (!pickerCtx) return
    const dest =
      pickerCtx.source === 'plan-editor'
        ? '/plan-editor'
        : pickerCtx.source === 'session'
          ? '/session'
          : '/workout'
    velafitActions.pickExerciseForContext(exerciseToPlanItem(currentEx))
    void triggerHaptic('success')
    navigate(dest)
  }

  const handleAddToPlanDay = (dayIndex: number) => {
    const item = exerciseToPlanItem(currentEx)
    const nextPlan = {
      ...store.plan,
      days: store.plan.days.map((d) => {
        if (d.dayIndex !== dayIndex) return d
        const nextList = [...d.exercises, item]
        return {
          ...d,
          enabled: true,
          title: d.enabled && d.title !== '休息日' ? d.title : `${item.muscle}训练日`,
          estimatedMin: Math.max(30, nextList.length * 15),
          exercises: nextList
        }
      })
    }
    velafitActions.savePlan(nextPlan)
    void triggerHaptic('success')
    setAddPlanOpen(false)
    showToast(`已将「${cnTitle}」加入周${store.plan.days[dayIndex]?.weekday ?? ''}课表`)
  }

  const handleStartSingle = () => {
    void triggerHaptic('medium')
    velafitActions.startSession({ singleExercise: exerciseToPlanItem(currentEx) })
    navigate('/session')
  }

  const posterArgs = useMemo(
    () => ({
      badge: `VelaFit · 动作图鉴 #${currentEx.id}`,
      title: cnTitle,
      subtitle: currentEx.name,
      primaryStat: pr ? `${pr.weightKg > 0 ? pr.weightKg : pr.reps}` : '4×10',
      primaryUnit: pr
        ? pr.weightKg > 0
          ? `个人最佳 PR (kg × ${pr.reps}次)`
          : `个人最佳 ${pr.reps} 次`
        : '推荐训练组数 × 次数',
      stats: [
        { label: '目标肌群', value: primaryMuscles[0] ?? '综合' },
        { label: '所需器械', value: equipLabel(currentEx.equip) || '自由器械' },
        { label: '训练部位', value: bodyLabel(currentEx.body) || '全身' },
        { label: '步骤详解', value: `${Math.max(1, stepList.length)} 步标准要领` }
      ],
      accent: '#6b85f8'
    }),
    [currentEx, cnTitle, pr, primaryMuscles, stepList.length]
  )

  const enText = currentEx.en ?? ''
  const isLongEn = enText.length > 120

  return (
    <>
      <div className="screen p-exercise">
        <AmbientBackdrop mood="day" />
        <Statusbar />

        {toast ? (
          <div
            role="status"
            style={{
              position: 'fixed',
              top: 60,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 90,
              background: 'rgba(11, 26, 51, 0.92)',
              color: '#fff',
              padding: '9px 16px',
              borderRadius: '999px',
              fontSize: 'var(--fs-12)',
              fontWeight: 600,
              boxShadow: 'var(--shadow-md)',
              whiteSpace: 'nowrap'
            }}
          >
            {toast}
          </div>
        ) : null}

        <div className="topbar">
          <div className="nav">
            <button type="button" className="dot-btn" onClick={handleBack} aria-label="返回">
              <svg width="19" height="19" aria-hidden="true">
                <use href="/icons.svg#back"></use>
              </svg>
            </button>
            <span className="nav-title">动作详情</span>
            <div className="top-actions">
              <button
                type="button"
                className="dot-btn"
                onClick={handleToggleFav}
                aria-label={isFav ? '取消收藏' : '收藏动作'}
                style={isFav ? { color: '#f59e0b', background: '#fffbeb' } : undefined}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill={isFav ? 'currentColor' : 'none'}
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 4.2l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8z" />
                </svg>
              </button>
              <button
                type="button"
                className="dot-btn"
                onClick={() => {
                  void triggerHaptic('light')
                  setPosterOpen(true)
                }}
                aria-label="分享动作卡"
              >
                <svg width="18" height="18" aria-hidden="true">
                  <use href="/icons.svg#share"></use>
                </svg>
              </button>
            </div>
          </div>
        </div>

        <main className="content has-footer">
          {err ? <p className="ob-note">{err}</p> : null}

          <div
            className="demo"
            role="button"
            tabIndex={0}
            aria-label="点击全屏放大查看动作演示"
            style={{ cursor: 'zoom-in' }}
            onClick={() => {
              void triggerHaptic('light')
              setZoomOpen(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setZoomOpen(true)
            }}
          >
            <img
              className="demo-gif"
              src={mediaSrc}
              alt={`${cnTitle} 动作演示`}
              onError={(e) => {
                ;(e.currentTarget as HTMLImageElement).src = '/assets/ex-barbell.png'
              }}
            />
            <span className="demo-tag">
              {cnTitle} · 动作库 #{currentEx.id}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                void triggerHaptic('tick')
                setZoomOpen(true)
              }}
              style={{
                position: 'absolute',
                right: 12,
                bottom: 14,
                height: 34,
                padding: '0 11px',
                borderRadius: 'var(--r-pill)',
                background: 'rgba(11, 26, 51, 0.62)',
                color: '#fff',
                fontSize: 'var(--fs-12)',
                fontWeight: 600
              }}
            >
              全屏放大
            </button>
            <button
              type="button"
              className="play"
              style={{ cursor: 'pointer' }}
              onClick={(e) => {
                e.stopPropagation()
                void triggerHaptic('tick')
                setPlaying((p) => !p)
              }}
            >
              <svg aria-hidden="true">
                <use href={playing ? '/icons.svg#pause' : '/icons.svg#play'}></use>
              </svg>
              {currentEx.gif ? (playing ? '暂停演示' : '播放演示') : '静态图示'}
            </button>
          </div>

          <div className="head">
            <h2>{cnTitle}</h2>
            <span className="ex-en-name">{currentEx.name}</span>
            <div className="head-meta">
              {equipLabel(currentEx.equip) || '自由器械'}
              <i></i>
              {bodyLabel(currentEx.body) || '综合部位'}
              <i></i>
              {muscleLabel(currentEx.target) || '核心肌群'}
            </div>
          </div>

          <section className="card muscles">
            <div className="mrow">
              <span className="mrow-k">主要训练肌群</span>
              <div className="mrow-v">
                {primaryMuscles.map((m) => (
                  <span className="chip on" key={m}>
                    {m}
                  </span>
                ))}
              </div>
            </div>
            {secondaryMuscles.length > 0 ? (
              <div className="mrow">
                <span className="mrow-k">辅助训练肌群</span>
                <div className="mrow-v">
                  {secondaryMuscles.map((m) => (
                    <span className="chip" key={m}>
                      {m}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          <SectionHead title="训练步骤" />
          <section className="card steps">
            {stepList.length === 0 ? (
              <div className="step">
                <span className="step-n num">01</span>
                <p>保持核心稳定与关节中立位，循序渐进控制离心与向心节奏。</p>
              </div>
            ) : (
              stepList.map((p, i) => (
                <div className="step" key={i}>
                  <span className="step-n num">{String(i + 1).padStart(2, '0')}</span>
                  <p>{p}</p>
                </div>
              ))
            )}
          </section>

          <SectionHead title="注意事项与原文说明" />
          <section className="warn">
            <svg aria-hidden="true">
              <use href="/icons.svg#info"></use>
            </svg>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <ul>
                <li>全程保持核心收紧，避免借力甩动重量，新手建议从轻重量熟悉轨迹。</li>
                <li>若关节出现刺痛或异常弹响请立即停止，降低负重或切换替代动作。</li>
                {enText ? (
                  <li>
                    English: {expandEn || !isLongEn ? enText : `${enText.slice(0, 120)}…`}
                  </li>
                ) : null}
              </ul>
              {isLongEn ? (
                <button
                  type="button"
                  onClick={() => setExpandEn((v) => !v)}
                  style={{
                    alignSelf: 'flex-start',
                    padding: '4px 10px',
                    borderRadius: 'var(--r-pill)',
                    background: 'rgba(185, 114, 42, 0.14)',
                    color: '#7a4a12',
                    fontSize: 'var(--fs-12)',
                    fontWeight: 600
                  }}
                >
                  {expandEn ? '收起英文说明' : '展开完整英文说明'}
                </button>
              ) : null}
            </div>
          </section>

          <section className="card last">
            <b>个人最佳 PR / 最近记录</b>
            <span>
              {pr
                ? `${pr.weightKg > 0 ? `${pr.weightKg} kg × ` : ''}${pr.reps} 次 · ${pr.date.slice(5)}`
                : '尚无打卡 · 建议 4×10'}
            </span>
          </section>

          <section className="card last" style={{ paddingTop: 12, paddingBottom: 12 }}>
            <b style={{ fontSize: 'var(--fs-13)', color: 'var(--muted)' }}>数据来源</b>
            <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)', fontWeight: 500 }}>
              {currentEx.attr || 'hasaneyldrm/exercises-dataset · © Gym visual'}
            </span>
          </section>
        </main>

        <div className="screen-footer">
          {pickerCtx ? (
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => navigate('/library?mode=pick')}
              >
                返回列表
              </button>
              <button type="button" className="btn btn-primary" onClick={handlePickForContext}>
                选入当前计划
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  void triggerHaptic('light')
                  setAddPlanOpen(true)
                }}
              >
                添加到计划
              </button>
              <button type="button" className="btn btn-primary" onClick={handleStartSingle}>
                开始训练
              </button>
            </>
          )}
        </div>
      </div>

      <SharePosterModal open={posterOpen} onClose={() => setPosterOpen(false)} posterArgs={posterArgs} />

      {/* 全屏放大动作细节查看器 */}
      {zoomOpen ? (
        <div
          className="lg-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(11, 26, 51, 0.86)',
            backdropFilter: 'blur(14px)',
            zIndex: 95,
            display: 'grid',
            placeItems: 'center',
            padding: 20
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 360,
              background: '#fff',
              borderRadius: 'var(--r-xl)',
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 14
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <b style={{ fontSize: 'var(--fs-17)', color: 'var(--ink)' }}>{cnTitle}</b>
                <div style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                  #{currentEx.id} · {equipLabel(currentEx.equip)} · {muscleLabel(currentEx.target)}
                </div>
              </div>
              <button type="button" className="dot-btn" onClick={() => setZoomOpen(false)} aria-label="关闭全屏">
                ✕
              </button>
            </div>
            <div
              style={{
                width: '100%',
                aspectRatio: '1 / 1',
                borderRadius: 'var(--r-lg)',
                background: '#f8fafc',
                display: 'grid',
                placeItems: 'center',
                overflow: 'hidden'
              }}
            >
              <img
                src={mediaSrc}
                alt={cnTitle}
                style={{ width: '92%', height: '92%', objectFit: 'contain' }}
              />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              {currentEx.gif ? (
                <button
                  type="button"
                  className="btn btn-soft"
                  style={{ flex: 1, height: 44 }}
                  onClick={() => setPlaying((p) => !p)}
                >
                  {playing ? '暂停动图' : '播放动图'}
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1, height: 44 }}
                onClick={() => setZoomOpen(false)}
              >
                完成查看
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* 添加到训练计划周几抽屉 */}
      {addPlanOpen ? (
        <div
          className="lg-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setAddPlanOpen(false)}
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
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <b style={{ fontSize: 'var(--fs-17)' }}>将「{cnTitle}」加入哪一天？</b>
              <button type="button" className="dot-btn" onClick={() => setAddPlanOpen(false)} aria-label="关闭">
                ✕
              </button>
            </div>
            <div style={{ display: 'grid', gap: 6, maxHeight: 310, overflow: 'auto' }}>
              {store.plan.days.map((d) => (
                <button
                  key={d.dayIndex}
                  type="button"
                  onClick={() => handleAddToPlanDay(d.dayIndex)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '11px 14px',
                    borderRadius: 'var(--r-md)',
                    background: d.enabled ? 'var(--surface)' : 'var(--surface-3)',
                    boxShadow: 'inset 0 0 0 1px var(--line)',
                    textAlign: 'left'
                  }}
                >
                  <div>
                    <b style={{ fontSize: 'var(--fs-15)' }}>
                      周{d.weekday} · {d.title}
                    </b>
                    <div style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                      当前 {d.exercises.length} 个动作
                    </div>
                  </div>
                  <span style={{ fontSize: 'var(--fs-13)', fontWeight: 600, color: 'var(--primary-deep)' }}>
                    + 加入
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-soft btn-block"
              onClick={() => {
                setAddPlanOpen(false)
                navigate('/plan-editor')
              }}
            >
              前往计划编辑器完整编排
            </button>
          </section>
        </div>
      ) : null}
    </>
  )
}
