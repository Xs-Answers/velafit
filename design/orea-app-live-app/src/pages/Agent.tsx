import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Statusbar } from '../components'
import {
  applyAgentPlan,
  fetchAgentSessionMessages,
  fetchAgentSessions,
  streamAgentMessage,
  type AgentActionCard,
  type AgentSessionSummary
} from '../lib/api'
import { triggerHaptic } from '../lib/native'
import { setState, useOreaStore, type WorkoutPlan } from '../lib/store'
import './agent.css'

type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  actions?: AgentActionCard[]
  toolCalls?: { name: string; ok: boolean }[]
  provider?: string
  model?: string
  latencyMs?: number
}

const QUICK_PROMPTS = [
  '帮我定制7日减脂计划，每天30分钟',
  '久坐肩颈僵硬，想每天练10分钟',
  '帮我制定一周的薄肌训练计划，每天45分钟',
  '中午吃了一碗牛肉面和一个水煮蛋，今天体重67.8kg'
]

export default function Agent() {
  const navigate = useNavigate()
  const store = useOreaStore()
  const [sessionId, setSessionId] = useState<string | undefined>(undefined)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [streamStatus, setStreamStatus] = useState('')
  const [listening, setListening] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [sessions, setSessions] = useState<AgentSessionSummary[]>([])
  const [appliedPlanIds, setAppliedPlanIds] = useState<Record<string, boolean>>({})
  const [toast, setToast] = useState('')
  const [lastPrompt, setLastPrompt] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, busy])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(''), 2500)
    return () => window.clearTimeout(t)
  }, [toast])

  const mergeStatePatch = (patch?: Record<string, unknown>) => {
    if (!patch) return
    setState((prev) => {
      const next = { ...prev }
      if (patch.profile && typeof patch.profile === 'object') {
        next.profile = { ...prev.profile, ...(patch.profile as Partial<typeof prev.profile>) }
      }
      if (patch.mealsByDate && typeof patch.mealsByDate === 'object') {
        next.mealsByDate = { ...prev.mealsByDate, ...(patch.mealsByDate as typeof prev.mealsByDate) }
      }
      if (patch.metricsByDate && typeof patch.metricsByDate === 'object') {
        next.metricsByDate = { ...prev.metricsByDate, ...(patch.metricsByDate as typeof prev.metricsByDate) }
      }
      if (patch.plan && typeof patch.plan === 'object') {
        next.plan = patch.plan as WorkoutPlan
      }
      if (Array.isArray(patch.newWorkoutLogs) && patch.newWorkoutLogs.length > 0) {
        next.workoutLogs = [...(patch.newWorkoutLogs as typeof prev.workoutLogs), ...prev.workoutLogs]
      }
      return next
    })
  }

  const handleStopStream = () => {
    abortRef.current?.abort()
    abortRef.current = null
    setBusy(false)
    setStreamStatus('')
    setToast('已停止生成')
  }

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim()
    if (!text || busy) return
    void triggerHaptic('light')
    setInput('')
    setLastPrompt(text)
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', content: text }
    const assistantId = `a-${Date.now()}`
    setMessages((prev) => [...prev, userMsg, { id: assistantId, role: 'assistant', content: '' }])
    setBusy(true)
    setStreamStatus('正在连接 Orea Coach Agent…')
    const controller = new AbortController()
    abortRef.current = controller

    try {
      const res = await streamAgentMessage(
        {
          message: text,
          sessionId,
          selectedDate: store.selectedDate,
          stateSnapshot: store,
          signal: controller.signal
        },
        {
          onStatus: (st) => setStreamStatus(st),
          onTool: (name) => setStreamStatus(`已执行工具 ${name}…`),
          onDelta: (chunk) => {
            setStreamStatus('')
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m))
            )
          }
        }
      )
      if (res.sessionId) setSessionId(res.sessionId)
      mergeStatePatch(res.statePatch)
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: res.reply,
                actions: res.actions,
                toolCalls: res.toolCalls,
                provider: res.provider,
                model: res.model,
                latencyMs: (res as { latencyMs?: number }).latencyMs
              }
            : m
        )
      )
      if (res.actions && res.actions.length > 0) {
        void triggerHaptic('success')
      }
    } catch (err) {
      const aborted = (err as Error)?.name === 'AbortError'
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: aborted ? (m.content || '已停止本次生成。') : '网络开了个小差，请确认后端服务已启动后重试。' }
            : m
        )
      )
    } finally {
      abortRef.current = null
      setBusy(false)
      setStreamStatus('')
    }
  }

  const handleApplyPlan = async (plan: WorkoutPlan) => {
    void triggerHaptic('medium')
    await applyAgentPlan(plan)
    setState((prev) => ({ ...prev, plan }))
    setAppliedPlanIds((prev) => ({ ...prev, [plan.id]: true }))
    setToast(`已将《${plan.name}》应用到你的训练课表`)
  }

  const openHistory = async () => {
    void triggerHaptic('light')
    setHistoryOpen(true)
    const list = await fetchAgentSessions()
    setSessions(list)
  }

  const loadSession = async (sid: string) => {
    setHistoryOpen(false)
    setSessionId(sid)
    const rows = await fetchAgentSessionMessages(sid)
    setMessages(
      rows.map((m) => ({
        id: String(m.id),
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content,
        actions: m.actions,
        toolCalls: m.toolCalls
      }))
    )
  }

  const toggleVoiceInput = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string
        interimResults: boolean
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
        onend: (() => void) | null
        onerror: (() => void) | null
        start: () => void
        stop: () => void
      }
      webkitSpeechRecognition?: new () => {
        lang: string
        interimResults: boolean
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
        onend: (() => void) | null
        onerror: (() => void) | null
        start: () => void
        stop: () => void
      }
    }
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!SR) {
      setToast('当前浏览器暂不支持语音识别，请直接输入文字')
      return
    }
    if (listening) {
      setListening(false)
      return
    }
    const rec = new SR()
    rec.lang = 'zh-CN'
    rec.interimResults = false
    setListening(true)
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim()
      if (transcript) {
        setInput(transcript)
      }
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    rec.start()
  }

  return (
    <div className="screen p-agent">
      <Statusbar />

      <header className="ag-header">
        <button type="button" className="ag-icon-btn" aria-label="返回" onClick={() => navigate(-1)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <h1>定制计划 · Orea Agent</h1>
        <button type="button" className="ag-icon-btn" aria-label="历史会话" onClick={() => void openHistory()}>
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
        </button>
      </header>

      <main className="ag-body">
        {messages.length === 0 ? (
          <section className="ag-welcome">
            <h2>想练什么？</h2>
            <p>告诉我你的目标、吃了什么或当前身体数据，边聊边记录与生成计划</p>
            <div className="ag-prompts">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="ag-prompt-card"
                  onClick={() => void handleSend(q)}
                >
                  <span>{q}</span>
                  <span className="ag-prompt-chev" aria-hidden="true">›</span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <div className="ag-messages">
            {messages.map((m) => (
              <div key={m.id} className={`ag-msg is-${m.role}`}>
                <div className="ag-bubble">{m.content}</div>
                {m.role === 'assistant' && m.model ? (
                  <div style={{ fontSize: 11, color: 'var(--muted)', paddingLeft: 4 }}>
                    ⚡ {m.model}
                    {m.latencyMs ? ` · ${(m.latencyMs / 1000).toFixed(1)}s` : ''}
                    {m.toolCalls && m.toolCalls.length > 0
                      ? ` · 调用 ${m.toolCalls.map((t) => t.name).join(', ')}`
                      : ''}
                  </div>
                ) : null}
                {m.actions?.map((act, idx) => (
                  <div key={`${m.id}-act-${idx}`} className="ag-action-card">
                    <div className="ag-action-head">
                      <span
                        className={`ag-action-badge${
                          act.type === 'MEAL_LOGGED'
                            ? ' is-meal'
                            : act.type === 'METRIC_UPDATED'
                              ? ' is-metric'
                              : act.type === 'WORKOUT_LOGGED'
                                ? ' is-workout'
                                : ''
                        }`}
                      >
                        {act.type === 'PLAN_GENERATED'
                          ? '✨ AI 定制课表'
                          : act.type === 'MEAL_LOGGED'
                            ? '🍱 饮食已入库'
                            : act.type === 'METRIC_UPDATED'
                              ? '📊 数据已同步'
                              : '🏃 运动已打卡'}
                      </span>
                      <strong style={{ fontSize: 13 }}>{act.title}</strong>
                    </div>

                    {act.type === 'MEAL_LOGGED' && act.addedItems ? (
                      <>
                        <div className="ag-meal-list">
                          {act.addedItems.map((it) => (
                            <span key={it.id} className="ag-meal-pill num">
                              {it.name} {it.portion_g}g · {it.kcal} kcal
                            </span>
                          ))}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                          今日剩余预算：<b className="num">{act.remainingKcal ?? 0} kcal</b>
                        </div>
                      </>
                    ) : null}

                    {act.type === 'METRIC_UPDATED' && act.summary ? (
                      <div style={{ fontSize: 13, color: 'var(--ink-soft)' }}>{act.summary}</div>
                    ) : null}

                    {act.type === 'WORKOUT_LOGGED' ? (
                      <div style={{ fontSize: 13, color: 'var(--ink-soft)' }}>
                        估算消耗 <b className="num">{act.kcal ?? 0} kcal</b>
                        {act.distanceKm ? ` · 距离 ${act.distanceKm} km` : ''}
                      </div>
                    ) : null}

                    {act.type === 'PLAN_GENERATED' && act.plan ? (
                      <>
                        <div className="ag-plan-days">
                          {act.plan.days
                            .filter((d) => d.enabled)
                            .slice(0, 5)
                            .map((d) => (
                              <div key={d.dayIndex} className="ag-plan-day">
                                <span>
                                  <b>周{d.weekday}</b> · {d.title}
                                </span>
                                <span className="num" style={{ color: 'var(--muted)' }}>
                                  {d.exercises.length} 动作 · {d.estimatedMin}min
                                </span>
                              </div>
                            ))}
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary btn-block"
                          disabled={Boolean(appliedPlanIds[act.plan.id] || act.applied)}
                          onClick={() => void handleApplyPlan(act.plan!)}
                        >
                          {appliedPlanIds[act.plan.id] || act.applied ? '✓ 已应用到我的课表' : '一键应用到我的课表'}
                        </button>
                      </>
                    ) : null}
                  </div>
                ))}
              </div>
            ))}
            {busy && streamStatus ? (
              <div className="ag-msg is-assistant">
                <div className="ag-bubble" style={{ color: 'var(--muted)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span>⏳ {streamStatus}</span>
                  <button
                    type="button"
                    onClick={handleStopStream}
                    style={{ border: '1px solid var(--line)', background: 'var(--surface-2)', color: 'var(--ink)', borderRadius: 999, padding: '3px 10px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}
                  >
                    停止生成
                  </button>
                </div>
              </div>
            ) : !busy && lastPrompt && messages.length > 0 ? (
              <div style={{ display: 'flex', justifyContent: 'flex-start', paddingLeft: 4 }}>
                <button
                  type="button"
                  onClick={() => void handleSend(lastPrompt)}
                  style={{ border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--muted)', borderRadius: 999, padding: '5px 12px', fontSize: 12, cursor: 'pointer' }}
                >
                  ↻ 重新生成上一条
                </button>
              </div>
            ) : null}
            <div ref={endRef} />
          </div>
        )}
      </main>

      {toast ? (
        <div
          role="status"
          style={{
            position: 'fixed',
            left: '50%',
            bottom: '84px',
            transform: 'translateX(-50%)',
            zIndex: 45,
            padding: '8px 16px',
            borderRadius: '999px',
            background: '#0b1a33',
            color: '#fff',
            fontSize: '12.5px',
            fontWeight: 600,
            whiteSpace: 'nowrap'
          }}
        >
          {toast}
        </div>
      ) : null}

      <div className="ag-input-dock">
        <div className="ag-input-bar">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="你想定制什么计划，或刚吃了什么？"
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSend()
            }}
          />
          {input.trim() ? (
            <button type="button" className="ag-send-btn" disabled={busy} onClick={() => void handleSend()}>
              发送
            </button>
          ) : (
            <button
              type="button"
              className={`ag-mic-btn${listening ? ' is-listening' : ''}`}
              aria-label="语音输入"
              onClick={toggleVoiceInput}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="9" y="2" width="6" height="12" rx="3" />
                <path d="M5 10a7 7 0 0 0 14 0" />
                <line x1="12" y1="17" x2="12" y2="22" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {historyOpen ? (
        <div className="ag-drawer-bg" onClick={() => setHistoryOpen(false)}>
          <div className="ag-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>历史对话记录</strong>
              <button
                type="button"
                className="btn btn-soft"
                style={{ padding: '6px 12px', fontSize: 12 }}
                onClick={() => {
                  setSessionId(undefined)
                  setMessages([])
                  setHistoryOpen(false)
                }}
              >
                + 新对话
              </button>
            </div>
            {sessions.length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--muted)' }}>暂无历史会话，开始和 Orea Coach 聊一句吧。</p>
            ) : (
              sessions.map((s) => (
                <button key={s.id} type="button" className="ag-session-item" onClick={() => void loadSession(s.id)}>
                  <b style={{ fontSize: 13.5 }}>{s.title}</b>
                  <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{s.updatedAt.slice(0, 16).replace('T', ' ')}</span>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
