import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Statusbar } from '../components'
import { AmbientBackdrop } from '../components/LiquidVisuals'
import { triggerHaptic } from '../lib/native'
import { velafitActions, useVelaFitStore, type WorkoutPlan } from '../lib/store'
import './plan-editor.css'

const DAY_SESSION_KEY = 'velafit_plan_editor_day'

const REST_HINTS = [
  '好好休息，给肌肉恢复的时间',
  '今天不赶进度，留点时间给自己',
  '休息也是计划的一部分',
  '适度拉伸与散步有助于超量恢复'
]

function clonePlan(plan: WorkoutPlan): WorkoutPlan {
  return {
    ...plan,
    days: plan.days.map((d) => ({
      ...d,
      exercises: d.exercises.map((ex) => ({ ...ex }))
    }))
  }
}

export default function PlanEditor() {
  const navigate = useNavigate()
  const storePlan = useVelaFitStore((s) => s.plan)

  const [draft, setDraft] = useState<WorkoutPlan>(() => clonePlan(storePlan))
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(() => {
    try {
      const saved = window.sessionStorage.getItem(DAY_SESSION_KEY)
      if (saved !== null) {
        const parsed = Number(saved)
        if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 6) {
          return parsed
        }
      }
    } catch {
      // ignore
    }
    if (storePlan.days[4]?.enabled) return 4
    const firstOn = storePlan.days.find((d) => d.enabled)
    return firstOn ? firstOn.dayIndex : 0
  })

  useEffect(() => {
    setDraft(clonePlan(storePlan))
  }, [storePlan])

  const selectDay = (idx: number) => {
    setSelectedDayIdx(idx)
    try {
      window.sessionStorage.setItem(DAY_SESSION_KEY, String(idx))
    } catch {
      // ignore
    }
  }

  const trainCount = draft.days.filter((d) => d.enabled).length
  const selectedDay = draft.days[selectedDayIdx] ?? draft.days[0]

  const toggleDay = (dayIndex: number) => {
    void triggerHaptic('light')
    setDraft((prev) => {
      const days = prev.days.map((d) => {
        if (d.dayIndex !== dayIndex) return d
        const nextEnabled = !d.enabled
        return {
          ...d,
          enabled: nextEnabled,
          title: nextEnabled ? (d.title === '休息日' || !d.title.trim() ? `周${d.weekday}训练日` : d.title) : d.title,
          estimatedMin: nextEnabled ? Math.max(30, d.exercises.length * 15) : 0
        }
      })
      return { ...prev, days }
    })
    const target = draft.days[dayIndex]
    if (target && !target.enabled) {
      selectDay(dayIndex)
    }
  }

  const updateSelectedDayTitle = (title: string) => {
    setDraft((prev) => ({
      ...prev,
      days: prev.days.map((d) => (d.dayIndex === selectedDayIdx ? { ...d, title } : d))
    }))
  }

  const adjustExerciseSets = (exIdx: number, delta: number) => {
    void triggerHaptic('tick')
    setDraft((prev) => ({
      ...prev,
      days: prev.days.map((d) => {
        if (d.dayIndex !== selectedDayIdx) return d
        const exercises = d.exercises.map((ex, i) =>
          i === exIdx ? { ...ex, sets: Math.max(1, Math.min(10, ex.sets + delta)) } : ex
        )
        return { ...d, exercises }
      })
    }))
  }

  const removeExercise = (exIdx: number) => {
    void triggerHaptic('light')
    setDraft((prev) => ({
      ...prev,
      days: prev.days.map((d) => {
        if (d.dayIndex !== selectedDayIdx) return d
        const exercises = d.exercises.filter((_, i) => i !== exIdx)
        return {
          ...d,
          exercises,
          estimatedMin: d.enabled ? Math.max(15, exercises.length * 15) : 0
        }
      })
    }))
  }

  const adjustRestSec = (delta: number) => {
    void triggerHaptic('tick')
    setDraft((prev) => ({
      ...prev,
      defaultRestSec: Math.max(15, Math.min(300, prev.defaultRestSec + delta))
    }))
  }

  const handleOpenPicker = () => {
    void triggerHaptic('light')
    const prepared: WorkoutPlan = {
      ...draft,
      name: draft.name.trim() || '自定义训练计划'
    }
    velafitActions.savePlan(prepared)
    velafitActions.setPickerContext({ source: 'plan-editor', dayIndex: selectedDayIdx })
    try {
      window.sessionStorage.setItem(DAY_SESSION_KEY, String(selectedDayIdx))
    } catch {
      // ignore
    }
    navigate('/library?mode=pick')
  }

  const handleSave = () => {
    const clean: WorkoutPlan = {
      ...draft,
      name: draft.name.trim() || '自定义训练计划',
      days: draft.days.map((d) => ({
        ...d,
        title: d.enabled ? d.title.trim() || `周${d.weekday}训练日` : '休息日',
        estimatedMin: d.enabled ? Math.max(20, d.exercises.length * 15) : 0
      }))
    }
    velafitActions.savePlan(clean)
    void triggerHaptic('success')
    navigate('/workout')
  }

  return (
    <div className="screen p-plan-editor">
      <AmbientBackdrop mood="day" />
      <Statusbar />

      <div className="topbar">
        <div className="nav">
          <Link to="/workout" className="nav-act mute">
            取消
          </Link>
          <span className="nav-title">编辑训练计划</span>
          <button type="button" className="nav-act" onClick={handleSave}>
            保存
          </button>
        </div>
      </div>

      <main className="content has-footer">
        <section className="card field">
          <span className="field-k">计划名称</span>
          <input
            className="field-in"
            type="text"
            value={draft.name}
            onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="例如：三分化训练"
            aria-label="计划名称"
          />
        </section>

        <section className="card mode">
          <div className="mode-top">
            <b>训练模式</b>
          </div>
          <div className="segmented" role="tablist" aria-label="训练模式">
            <button
              type="button"
              role="tab"
              style={{ flex: 1 }}
              aria-selected={draft.mode === 'fixed'}
              aria-current={draft.mode === 'fixed' ? 'true' : undefined}
              onClick={() => {
                void triggerHaptic('tick')
                setDraft((prev) => ({ ...prev, mode: 'fixed' }))
              }}
            >
              固定周期
            </button>
            <button
              type="button"
              role="tab"
              style={{ flex: 1 }}
              aria-selected={draft.mode === 'cycle'}
              aria-current={draft.mode === 'cycle' ? 'true' : undefined}
              onClick={() => {
                void triggerHaptic('tick')
                setDraft((prev) => ({ ...prev, mode: 'cycle' }))
              }}
            >
              循环训练
            </button>
          </div>
          <p>
            {draft.mode === 'fixed'
              ? '为周一至周日分别安排训练或休息，每周按相同安排重复。'
              : '按顺序循环推进每个训练日，跳过某天时顺延执行，不受固定星期限制。'}
          </p>
        </section>

        <section className="card sched">
          <div className="sched-head">
            <b>每周安排</b>
            <span className="num">
              {trainCount} 个训练日 · {7 - trainCount} 个休息日
            </span>
          </div>
          {draft.days.map((day, idx) => {
            const isSelected = day.dayIndex === selectedDayIdx
            return (
              <div
                key={day.dayIndex}
                className={day.enabled ? 'srow on' : 'srow'}
                onClick={() => {
                  if (day.enabled) {
                    void triggerHaptic('tick')
                    selectDay(day.dayIndex)
                  }
                }}
                style={{
                  cursor: day.enabled ? 'pointer' : 'default',
                  ...(isSelected && day.enabled
                    ? {
                        background: 'var(--primary-soft)',
                        boxShadow: 'inset 0 0 0 1.5px var(--primary)',
                        borderRadius: 'var(--r-md)',
                        padding: '10px 10px',
                        margin: '2px -10px',
                        borderTop: '0'
                      }
                    : {})
                }}
              >
                <span className="sday">周{day.weekday}</span>
                <span className="sbody">
                  <b>
                    {day.enabled ? day.title || `周${day.weekday}训练日` : '休息日'}
                    {isSelected && day.enabled ? (
                      <span
                        style={{
                          marginLeft: 6,
                          fontSize: 'var(--fs-11)',
                          color: 'var(--primary-deep)',
                          fontWeight: 600
                        }}
                      >
                        编辑中
                      </span>
                    ) : null}
                  </b>
                  <span>
                    {day.enabled
                      ? `${day.exercises.length} 个动作 · 约 ${Math.max(20, day.exercises.length * 15)} 分钟`
                      : REST_HINTS[idx % REST_HINTS.length]}
                  </span>
                </span>
                <button
                  type="button"
                  className="sw"
                  role="switch"
                  aria-checked={day.enabled}
                  aria-label={`周${day.weekday}训练开关`}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleDay(day.dayIndex)
                  }}
                />
              </div>
            )
          })}
        </section>

        <section className="card picked">
          <div className="picked-top">
            <b>动作安排 · 周{selectedDay.weekday}</b>
            <button
              type="button"
              onClick={handleOpenPicker}
              style={{
                fontSize: 'var(--fs-12)',
                fontWeight: 600,
                color: 'var(--primary-deep)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                minHeight: 44,
                paddingLeft: 12
              }}
            >
              选择动作
              <svg width="13" height="13" aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </button>
          </div>

          {selectedDay.enabled ? (
            <>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                  周{selectedDay.weekday}训练日标题
                </span>
                <input
                  type="text"
                  className="lg-input"
                  value={selectedDay.title}
                  onChange={(e) => updateSelectedDayTitle(e.target.value)}
                  placeholder="例如：背部训练日"
                  aria-label="当前训练日标题"
                />
              </label>

              {selectedDay.exercises.length === 0 ? (
                <div
                  style={{
                    padding: '16px 12px',
                    borderRadius: 'var(--r-md)',
                    background: 'var(--surface-3)',
                    textAlign: 'center',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 8
                  }}
                >
                  <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                    周{selectedDay.weekday}还没有安排动作，从 1,324 个动作库中挑选吧
                  </span>
                  <button
                    type="button"
                    className="btn btn-soft"
                    style={{ height: 36, padding: '0 14px', fontSize: 'var(--fs-12)' }}
                    onClick={handleOpenPicker}
                  >
                    ＋ 去动作库选入
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {selectedDay.exercises.map((ex, exIdx) => (
                    <div
                      key={`${ex.exerciseId}-${exIdx}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '10px 12px',
                        borderRadius: 'var(--r-md)',
                        background: 'var(--surface-3)'
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1 }}>
                        <b
                          style={{
                            fontSize: 'var(--fs-13)',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}
                        >
                          {ex.name}
                        </b>
                        <span className="num" style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
                          {ex.sets} 组 × {ex.reps} 次 · {ex.muscle}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '0 0 auto' }}>
                        <button
                          type="button"
                          className="st-btn"
                          aria-label={`减少${ex.name}组数`}
                          onClick={() => adjustExerciseSets(exIdx, -1)}
                        >
                          −
                        </button>
                        <span className="num" style={{ minWidth: 28, textAlign: 'center', fontSize: 'var(--fs-13)', fontWeight: 700 }}>
                          {ex.sets}组
                        </span>
                        <button
                          type="button"
                          className="st-btn"
                          aria-label={`增加${ex.name}组数`}
                          onClick={() => adjustExerciseSets(exIdx, 1)}
                        >
                          +
                        </button>
                        <button
                          type="button"
                          className="st-btn"
                          aria-label={`删除${ex.name}`}
                          style={{ color: 'var(--c-alert-deep)' }}
                          onClick={() => removeExercise(exIdx)}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p style={{ margin: 0, fontSize: 'var(--fs-12)', color: 'var(--muted)', lineHeight: 1.6 }}>
              周{selectedDay.weekday}当前为休息日。开启上方开关即可将该天设为训练日并安排动作。
            </p>
          )}
        </section>

        <section className="card rest-row">
          <b>默认休息时间</b>
          <div className="stepper">
            <button
              type="button"
              className="st-btn"
              aria-label="减少默认休息时间"
              disabled={draft.defaultRestSec <= 15}
              onClick={() => adjustRestSec(-15)}
            >
              −
            </button>
            <span className="num">{draft.defaultRestSec} 秒</span>
            <button
              type="button"
              className="st-btn"
              aria-label="增加默认休息时间"
              disabled={draft.defaultRestSec >= 300}
              onClick={() => adjustRestSec(15)}
            >
              +
            </button>
          </div>
        </section>

        <section className="card">
          <textarea
            className="note-in"
            value={draft.note}
            onChange={(e) => setDraft((prev) => ({ ...prev, note: e.target.value }))}
            placeholder="可以在这里写下你的训练目标、计划说明或需要记住的事项（选填）…"
            aria-label="训练计划备注"
          />
        </section>

        <p className="ob-note">
          <svg aria-hidden="true">
            <use href="/icons.svg#info"></use>
          </svg>
          每个训练计划最多可添加 7 天，训练日和休息日可以随意安排。
        </p>
      </main>

      <div className="screen-footer">
        <button type="button" className="btn btn-primary btn-block" onClick={handleSave}>
          保存计划
        </button>
      </div>
    </div>
  )
}
