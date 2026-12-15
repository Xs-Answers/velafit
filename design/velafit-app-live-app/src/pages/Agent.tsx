import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, History, ImagePlus, X } from 'lucide-react'
import { Statusbar, Tabbar } from '../components'
import { AiOrbMark, VELAFIT_SPRING } from '../components/MotionUI'
import {
  applyAgentPlan,
  compressImageFile,
  fetchAgentSessionMessages,
  fetchAgentSessions,
  streamAgentMessage,
  type AgentActionCard,
  type AgentSessionSummary
} from '../lib/api'
import { triggerHaptic } from '../lib/native'
import { useAuth } from '../lib/auth'
import {
  getLatestLocalAgentSession,
  getLocalAgentSession,
  loadLocalAgentSessions,
  makeAgentSessionTitle,
  saveLocalAgentSession,
  type AgentChatMessage
} from '../lib/agentHistory'
import { setState, useVelaFitStore, type WorkoutPlan } from '../lib/store'
import './agent.css'

type ChatMessage = AgentChatMessage

const QUICK_PROMPTS = [
  '帮我定制7日减脂计划，每天30分钟',
  '久坐肩颈僵硬，想每天练10分钟',
  '帮我制定一周的薄肌训练计划，每天45分钟',
  '中午吃了一碗牛肉面和一个水煮蛋，今天体重67.8kg'
]

export default function Agent() {
  const { user } = useAuth()
  const ownerId = user?.id ?? 'anonymous'
  // 按账号重建组件，避免切换账号时把上一个账号的对话保存到新账号下。
  return <AgentConversation key={ownerId} ownerId={ownerId} />
}

function AgentConversation({ ownerId }: { ownerId: string }) {
  const navigate = useNavigate()
  const store = useVelaFitStore()
  const [initialSession] = useState(() => getLatestLocalAgentSession(ownerId))
  const [sessionId, setSessionId] = useState<string | undefined>(initialSession?.id)
  const [messages, setMessages] = useState<ChatMessage[]>(initialSession?.messages ?? [])
  const [input, setInput] = useState('')
  const [attachedImage, setAttachedImage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [streamStatus, setStreamStatus] = useState('')
  const [listening, setListening] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [sessions, setSessions] = useState<AgentSessionSummary[]>([])
  const [appliedPlanIds, setAppliedPlanIds] = useState<Record<string, boolean>>({})
  const [toast, setToast] = useState('')
  const [lastPrompt, setLastPrompt] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement | null>(null)
  const skipPersistRef = useRef<string | null>(initialSession?.messages.length ? initialSession.id : null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, busy])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(''), 2500)
    return () => window.clearTimeout(t)
  }, [toast])

  // 每次成功一轮（busy=false）后把当前会话写入手机 localStorage。
  // 切历史会话时用 skipPersistRef 避免仅“查看”就把旧会话的时间戳刷新。
  useEffect(() => {
    if (!sessionId || busy || messages.length === 0) return
    if (skipPersistRef.current === sessionId) {
      skipPersistRef.current = null
      return
    }
    const existing = getLocalAgentSession(ownerId, sessionId)
    const firstUser = messages.find((m) => m.role === 'user')
    const now = new Date().toISOString()
    saveLocalAgentSession(ownerId, {
      id: sessionId,
      title: existing?.title ?? makeAgentSessionTitle(firstUser?.content ?? '新对话'),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      messages
    })
  }, [ownerId, sessionId, messages, busy])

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

  const handlePickImage = async (file?: File) => {
    if (!file) return
    try {
      const { dataUrl } = await compressImageFile(file)
      setAttachedImage(dataUrl)
      void triggerHaptic('light')
    } catch {
      setToast('图片读取失败，请重试')
    }
  }

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim()
    const imgPayload = attachedImage ?? undefined
    if ((!text && !imgPayload) || busy) return
    void triggerHaptic('light')
    setInput('')
    setAttachedImage(null)
    const displayText = text || '帮我识别这张餐食图片并记入饮食'
    setLastPrompt(displayText)
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: imgPayload ? `📷 ${displayText}` : displayText,
      image: imgPayload
    }
    const assistantId = `a-${Date.now()}`
    setMessages((prev) => [...prev, userMsg, { id: assistantId, role: 'assistant', content: '' }])
    setBusy(true)
    setStreamStatus(imgPayload ? '正在视觉识别餐食并查库算热量…' : '正在连接 VelaFit Coach Agent…')
    const controller = new AbortController()
    abortRef.current = controller

    try {
      const res = await streamAgentMessage(
        {
          message: displayText,
          image: imgPayload,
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
      const message = String((err as Error)?.message || '')
      const authFailed = message.includes('401') || message.includes('403')
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: aborted
                  ? m.content || '已停止本次生成。'
                  : authFailed
                    ? '登录状态已失效，请到「设置」重新登录或使用游客登录后重试。'
                    : '网络开了个小差，请确认后端服务已启动后重试。'
              }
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
    const localSessions = loadLocalAgentSessions(ownerId)
    const localSummaries: AgentSessionSummary[] = localSessions.map((s) => ({
      id: s.id,
      title: s.title,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt
    }))
    // 先把本机记录画出来：断网时历史对话仍然能立即看到。
    setSessions(localSummaries)
    setHistoryOpen(true)
    const remote = await fetchAgentSessions()
    if (remote.length === 0) return
    const localIds = new Set(localSummaries.map((s) => s.id))
    const merged = [...localSummaries, ...remote.filter((s) => !localIds.has(s.id))]
    merged.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    setSessions(merged)
  }

  const loadSession = async (sid: string) => {
    setHistoryOpen(false)
    setLastPrompt('')
    const localSession = getLocalAgentSession(ownerId, sid)
    if (localSession && localSession.messages.length > 0) {
      skipPersistRef.current = sid
      setSessionId(sid)
      setMessages(localSession.messages)
      return
    }
    const summary = sessions.find((s) => s.id === sid)
    setSessionId(sid)
    setMessages([])
    const rows = await fetchAgentSessionMessages(sid)
    const mapped: ChatMessage[] = rows.map((m) => ({
      id: String(m.id),
      role: m.role === 'user' ? 'user' : 'assistant',
      content: m.content,
      actions: m.actions,
      toolCalls: m.toolCalls
    }))
    if (mapped.length > 0) {
      const now = new Date().toISOString()
      saveLocalAgentSession(ownerId, {
        id: sid,
        title: summary?.title ?? makeAgentSessionTitle(mapped.find((m) => m.role === 'user')?.content ?? '新对话'),
        createdAt: summary?.createdAt ?? now,
        updatedAt: summary?.updatedAt ?? now,
        messages: mapped
      })
      skipPersistRef.current = sid
    }
    setMessages(mapped)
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
          <ChevronLeft size={22} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <h1>定制计划 · VelaFit Agent</h1>
        <button type="button" className="ag-icon-btn" aria-label="历史会话" onClick={() => void openHistory()}>
          <History size={20} strokeWidth={2} aria-hidden="true" />
        </button>
      </header>

      <main className="ag-body">
        {messages.length === 0 ? (
          <motion.section
            className="ag-welcome"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={VELAFIT_SPRING.gentle}
          >
            <div style={{ marginBottom: 14 }}>
              <AiOrbMark size={46} />
            </div>
            <h2>想练什么？</h2>
            <p>发餐食图片我会识别并记入饮食；识别错了直接说「这是牛肉」，我会用记忆更正刚才那一餐。</p>
            <div className="ag-prompts">
              {QUICK_PROMPTS.map((q, idx) => (
                <motion.button
                  key={q}
                  type="button"
                  className="ag-prompt-card"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...VELAFIT_SPRING.gentle, delay: 0.04 * idx }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => void handleSend(q)}
                >
                  <span>{q}</span>
                  <ChevronRight size={16} strokeWidth={2.2} className="ag-prompt-chev" aria-hidden="true" />
                </motion.button>
              ))}
            </div>
          </motion.section>
        ) : (
          <div className="ag-messages">
            {messages.map((m) => (
              <motion.div
                key={m.id}
                className={`ag-msg is-${m.role}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={VELAFIT_SPRING.snappy}
              >
                {m.role === 'user' && m.image ? (
                  <img
                    src={m.image}
                    alt="已发送的餐食图片"
                    style={{
                      maxWidth: 190,
                      maxHeight: 190,
                      borderRadius: 14,
                      objectFit: 'cover',
                      marginBottom: 6,
                      border: '1px solid var(--line)'
                    }}
                  />
                ) : null}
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
                          act.type === 'MEAL_LOGGED' || act.type === 'MEAL_UPDATED'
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
                            : act.type === 'MEAL_UPDATED'
                              ? '✏️ 饮食已更正'
                            : act.type === 'METRIC_UPDATED'
                              ? '📊 数据已同步'
                              : '🏃 运动已打卡'}
                      </span>
                      <strong style={{ fontSize: 13 }}>{act.title}</strong>
                    </div>

                    {(act.type === 'MEAL_LOGGED' || act.type === 'MEAL_UPDATED') && act.addedItems ? (
                      <>
                        {act.type === 'MEAL_UPDATED' && act.previousItems?.length ? (
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>
                            原记录：
                            {act.previousItems
                              .map((it) => `${it.name} ${it.portion_g}g · ${it.kcal} kcal`)
                              .join('、')}
                          </div>
                        ) : null}
                        {act.dish ? (
                          <div style={{ fontSize: 12.5, color: 'var(--ink-soft)', marginBottom: 6 }}>
                            识别菜品：<b>{act.dish}</b>
                          </div>
                        ) : null}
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
              </motion.div>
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

      <div className="ag-input-dock" style={{ bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))' }}>
        {attachedImage ? (
          <div style={{ maxWidth: 402, margin: '0 auto 8px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ position: 'relative', display: 'inline-block' }}>
              <img
                src={attachedImage}
                alt="待识别餐食"
                style={{ width: 52, height: 52, borderRadius: 12, objectFit: 'cover', border: '1px solid var(--line-strong)' }}
              />
              <button
                type="button"
                aria-label="移除图片"
                onClick={() => setAttachedImage(null)}
                style={{
                  position: 'absolute',
                  top: -6,
                  right: -6,
                  width: 20,
                  height: 20,
                  borderRadius: '50%',
                  background: 'var(--ink)',
                  color: 'var(--surface-solid)',
                  display: 'grid',
                  placeItems: 'center'
                }}
              >
                <X size={12} strokeWidth={2.4} />
              </button>
            </div>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>已附加餐食图片，发送即自动识别入库</span>
          </div>
        ) : null}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0]
            void handlePickImage(f)
            e.target.value = ''
          }}
        />
        <div className="ag-input-bar">
          <button
            type="button"
            aria-label="上传餐食图片"
            onClick={() => fileInputRef.current?.click()}
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              color: 'var(--muted)',
              flexShrink: 0
            }}
          >
            <ImagePlus size={19} strokeWidth={2} />
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="发餐食图、记饮食、或让 AI 复盘趋势…"
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSend()
            }}
          />
          {input.trim() || attachedImage ? (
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
              <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>自动保存在本机</span>
              <button
                type="button"
                className="btn btn-soft"
                style={{ padding: '6px 12px', fontSize: 12 }}
                onClick={() => {
                  skipPersistRef.current = null
                  setSessionId(undefined)
                  setMessages([])
                  setLastPrompt('')
                  setAppliedPlanIds({})
                  setHistoryOpen(false)
                }}
              >
                + 新对话
              </button>
            </div>
            {sessions.length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--muted)' }}>本机暂无历史会话，开始和 VelaFit Coach 聊一句吧。对话会自动保存在这台设备上。</p>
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

      <Tabbar active="agent" />
    </div>
  )
}
