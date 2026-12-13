import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { isNativeAndroid, triggerHaptic } from '../lib/native'
import { oreaActions, useOreaStore } from '../lib/store'
import { AiCoachSheet } from './LiquidVisuals'

function formatClock(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function Statusbar() {
  const native = isNativeAndroid()
  const [clock, setClock] = useState(() => formatClock(new Date()))

  useEffect(() => {
    if (native) return
    const tick = () => setClock(formatClock(new Date()))
    tick()
    const timer = window.setInterval(tick, 15000)
    return () => window.clearInterval(timer)
  }, [native])

  if (native) {
    return (
      <div
        className="statusbar is-native"
        role="presentation"
        style={{
          height: 'env(safe-area-inset-top, 0px)',
          minHeight: 'env(safe-area-inset-top, 0px)',
          padding: 0
        }}
      />
    )
  }

  return (
    <div className="statusbar" role="presentation">
      <span className="num sb-time">{clock}</span>
      <span className="sb-right" aria-hidden="true">
        <svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor">
          <rect x="0" y="7" width="3" height="4" rx="1" />
          <rect x="4.5" y="5" width="3" height="6" rx="1" />
          <rect x="9" y="2.5" width="3" height="8.5" rx="1" />
          <rect x="13.5" y="0" width="3" height="11" rx="1" />
        </svg>
        <svg width="16" height="11" viewBox="0 0 16 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M2 4.2a9 9 0 0 1 12 0" />
          <path d="M4.6 6.7a5.6 5.6 0 0 1 6.8 0" />
          <circle cx="8" cy="9.4" r=".9" fill="currentColor" stroke="none" />
        </svg>
        <svg width="25" height="12" viewBox="0 0 25 12" fill="none">
          <rect x=".6" y=".6" width="20.5" height="10.8" rx="3.2" stroke="currentColor" strokeOpacity=".38" />
          <rect x="2.2" y="2.2" width="15.6" height="7.6" rx="2" fill="currentColor" />
          <path d="M22.8 4.2v3.6a2 2 0 0 0 0-3.6Z" fill="currentColor" fillOpacity=".5" />
        </svg>
      </span>
    </div>
  )
}

type TbKey = 'home' | 'nutrition' | 'workout' | 'me'

export function Tabbar({ active }: { active: TbKey }) {
  const navigate = useNavigate()
  const selectedDate = useOreaStore((s) => s.selectedDate)
  const currentWaterMl = useOreaStore((s) => s.metricsByDate[s.selectedDate]?.waterMl ?? 0)
  const [navExpanded, setNavExpanded] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [coachOpen, setCoachOpen] = useState(false)
  const [toast, setToast] = useState('')

  useEffect(() => {
    setNavExpanded(false)
  }, [active])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(''), 2200)
    return () => window.clearTimeout(t)
  }, [toast])

  const items: { key: TbKey; to: string; icon: string; label: string }[] = [
    { key: 'home', to: '/', icon: 'home', label: '首页' },
    { key: 'nutrition', to: '/nutrition', icon: 'meal', label: '饮食' },
    { key: 'workout', to: '/workout', icon: 'figure', label: '运动' },
    { key: 'me', to: '/me', icon: 'gear', label: '设置' }
  ]

  const currentItem = items.find((i) => i.key === active) ?? items[0]

  const toggleNav = () => {
    void triggerHaptic('light')
    setMenuOpen(false)
    setNavExpanded((v) => !v)
  }

  const toggleMenu = () => {
    void triggerHaptic('light')
    setNavExpanded(false)
    setMenuOpen((v) => !v)
  }

  const handleQuickWater = () => {
    const nextMl = currentWaterMl + 250
    oreaActions.addWater(selectedDate, 250)
    void triggerHaptic('success')
    setMenuOpen(false)
    setToast(`💧 饮水 +250 ml · 今日 ${(nextMl / 1000).toFixed(2).replace(/0$/, '')} L`)
  }

  return (
    <>
      {toast ? (
        <div
          role="status"
          style={{
            position: 'fixed',
            left: '50%',
            bottom: '118px',
            transform: 'translateX(-50%)',
            zIndex: 75,
            padding: '9px 16px',
            borderRadius: 'var(--r-pill)',
            background: 'var(--ink)',
            color: 'var(--surface)',
            fontSize: 'var(--fs-12)',
            fontWeight: 600,
            boxShadow: 'var(--shadow-md)',
            whiteSpace: 'nowrap',
            pointerEvents: 'none'
          }}
        >
          {toast}
        </div>
      ) : null}

      {navExpanded ? (
        <div
          className="tb-nav-backdrop"
          aria-hidden="true"
          onClick={() => {
            void triggerHaptic('tick')
            setNavExpanded(false)
          }}
        />
      ) : null}

      {menuOpen ? (
        <div
          className="tb-quick-backdrop"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="tb-quick-anchor"
            role="menu"
            aria-label="快捷记录菜单"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="tb-grouped-menu">
              {(() => {
                type QuickAction = {
                  label: string
                  icon: string
                  bg: string
                  color: string
                  act: () => void
                }
                const menuByTab: Record<TbKey, { title: string; items: QuickAction[] }> = {
                  home: {
                    title: '首页快捷记录',
                    items: [
                      {
                        label: `喝水 +250ml（${(currentWaterMl / 1000).toFixed(1)}L）`,
                        icon: '💧',
                        bg: 'rgba(56, 189, 248, 0.16)',
                        color: '#0284c7',
                        act: handleQuickWater
                      },
                      {
                        label: '记录体重',
                        icon: '⚖️',
                        bg: 'rgba(251, 146, 60, 0.16)',
                        color: '#ea580c',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/insights?quick=weight')
                        }
                      },
                      {
                        label: '查看步数统计',
                        icon: '👟',
                        bg: 'rgba(47, 209, 103, 0.16)',
                        color: '#16a34a',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/insights?metric=steps')
                        }
                      },
                      {
                        label: 'AI 教练 · 一句话计划/记录',
                        icon: '✨',
                        bg: 'rgba(107, 133, 248, 0.16)',
                        color: '#4f46e5',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/agent')
                        }
                      }
                    ]
                  },
                  nutrition: {
                    title: '饮食记录',
                    items: [
                      {
                        label: '拍照识别',
                        icon: '📷',
                        bg: 'rgba(248, 168, 72, 0.16)',
                        color: '#d97706',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/scan?source=camera')
                        }
                      },
                      {
                        label: '文字识别',
                        icon: '✍️',
                        bg: 'rgba(84, 168, 248, 0.16)',
                        color: '#2563eb',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/nutrition?quick=text')
                        }
                      },
                      {
                        label: '上传图片识别',
                        icon: '🖼️',
                        bg: 'rgba(244, 114, 182, 0.16)',
                        color: '#db2777',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/scan?source=album')
                        }
                      },
                      {
                        label: '饮食模板',
                        icon: '🍱',
                        bg: 'rgba(16, 185, 129, 0.15)',
                        color: '#059669',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/nutrition?sheet=templates')
                        }
                      },
                      {
                        label: '生成饮食 Plog',
                        icon: '🧾',
                        bg: 'rgba(139, 92, 246, 0.15)',
                        color: '#7c3aed',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/nutrition?plog=1')
                        }
                      }
                    ]
                  },
                  workout: {
                    title: '运动与健身',
                    items: [
                      {
                        label: 'AI 一句话定制计划',
                        icon: '✨',
                        bg: 'rgba(107, 133, 248, 0.16)',
                        color: '#4f46e5',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/agent')
                        }
                      },
                      {
                        label: '记录自由运动',
                        icon: '🏃',
                        bg: 'rgba(47, 209, 103, 0.16)',
                        color: '#16a34a',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/workout?quick=log')
                        }
                      },
                      {
                        label: '开始今日力量跟练',
                        icon: '🏋️',
                        bg: 'rgba(248, 112, 80, 0.16)',
                        color: '#ea580c',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/session')
                        }
                      },
                      {
                        label: '编辑训练计划',
                        icon: '📋',
                        bg: 'rgba(107, 133, 248, 0.16)',
                        color: '#4f46e5',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/plan-editor')
                        }
                      },
                      {
                        label: '浏览动作库',
                        icon: '🔍',
                        bg: 'rgba(56, 189, 248, 0.16)',
                        color: '#0284c7',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/library')
                        }
                      }
                    ]
                  },
                  me: {
                    title: '个人与偏好',
                    items: [
                      {
                        label: 'AI 教练 · 一句话计划/记录',
                        icon: '✨',
                        bg: 'rgba(107, 133, 248, 0.16)',
                        color: '#4f46e5',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/agent')
                        }
                      },
                      {
                        label: '重新规划目标向导',
                        icon: '🎯',
                        bg: 'rgba(248, 168, 72, 0.16)',
                        color: '#d97706',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/onboarding-gender')
                        }
                      },
                      {
                        label: '数据洞察总览',
                        icon: '📊',
                        bg: 'rgba(16, 185, 129, 0.15)',
                        color: '#059669',
                        act: () => {
                          setMenuOpen(false)
                          navigate('/insights')
                        }
                      }
                    ]
                  }
                }
                const current = menuByTab[active] ?? menuByTab.home
                return (
                  <>
                    <div className="tb-group-title">{current.title}</div>
                    {current.items.map((m) => (
                      <button
                        key={m.label}
                        type="button"
                        role="menuitem"
                        className="tb-grouped-item"
                        onClick={() => {
                          void triggerHaptic('tick')
                          m.act()
                        }}
                      >
                        <span>{m.label}</span>
                        <span className="tb-grouped-ic" style={{ background: m.bg, color: m.color }}>
                          {m.icon}
                        </span>
                      </button>
                    ))}
                  </>
                )
              })()}
            </div>
          </div>
        </div>
      ) : null}

      <nav className={`tabbar is-${active}${navExpanded ? ' is-expanded' : ' is-collapsed'}`} aria-label="主导航">
        {navExpanded ? (
          <div className="tb-island is-expanded" role="tablist" aria-label="切换页面">
            {items.map((it) => (
              <Link
                key={it.key}
                className={`tb-item tb-${it.key}`}
                to={it.to}
                aria-current={it.key === active ? 'page' : undefined}
                onClick={(e) => {
                  void triggerHaptic('tick')
                  if (it.key === active) {
                    e.preventDefault()
                    setNavExpanded(false)
                  } else {
                    setNavExpanded(false)
                  }
                }}
              >
                <svg width="22" height="22" aria-hidden="true">
                  <use href={`/icons.svg#${it.icon}`}></use>
                </svg>
                <span>{it.label}</span>
              </Link>
            ))}
          </div>
        ) : (
          <button
            type="button"
            className="tb-bubble"
            title={currentItem.label}
            aria-label={`当前在${currentItem.label}，点击展开导航栏`}
            aria-expanded={false}
            onClick={toggleNav}
          >
            <span key={currentItem.key} className="tb-bubble-inner">
              <svg width="24" height="24" aria-hidden="true">
                <use href={`/icons.svg#${currentItem.icon}`}></use>
              </svg>
            </span>
          </button>
        )}

        <button
          type="button"
          className={`tb-add${menuOpen ? ' is-open' : ''}`}
          aria-label="快捷记录"
          aria-expanded={menuOpen}
          onClick={toggleMenu}
        >
          <svg
            width="20"
            height="20"
            aria-hidden="true"
            style={{
              transition: 'transform var(--dur) var(--ease)',
              transform: menuOpen ? 'rotate(45deg)' : 'none'
            }}
          >
            <use href="/icons.svg#plus"></use>
          </svg>
        </button>
      </nav>

      <AiCoachSheet open={coachOpen} onClose={() => setCoachOpen(false)} />
    </>
  )
}

export function SectionHead({ title, href = '/', more }: { title: string; href?: string; more?: string }) {
  return (
    <div className="sec-head">
      <h2 className="sec-title">{title}</h2>
      {more ? (
        <Link className="sec-more" to={href}>
          {more}
          <svg width="14" height="14" aria-hidden="true">
            <use href="/icons.svg#chev"></use>
          </svg>
        </Link>
      ) : null}
    </div>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>
}
