import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  BarChart3,
  BookOpen,
  Camera,
  ChevronRight,
  ClipboardList,
  Droplets,
  Dumbbell,
  FileImage,
  Footprints,
  Home as HomeIcon,
  ImagePlus,
  PenLine,
  Plus,
  Scale,
  Settings,
  Sparkles,
  Utensils,
  UtensilsCrossed
} from 'lucide-react'
import { isNativeAndroid, triggerHaptic } from '../lib/native'
import { oreaActions, useOreaStore } from '../lib/store'
import { AiCoachSheet } from './LiquidVisuals'
import { OREA_SPRING, ToastPill } from './MotionUI'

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

type TbKey = 'home' | 'agent' | 'nutrition' | 'workout'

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

  const items: { key: TbKey; to: string; Icon: typeof HomeIcon; label: string }[] = [
    { key: 'home', to: '/', Icon: HomeIcon, label: '首页' },
    { key: 'agent', to: '/agent', Icon: Sparkles, label: 'AI' },
    { key: 'nutrition', to: '/nutrition', Icon: Utensils, label: '饮食' },
    { key: 'workout', to: '/workout', Icon: Dumbbell, label: '运动' }
  ]

  const currentItem = items.find((i) => i.key === active) ?? items[0]
  const CurrentIcon = currentItem.Icon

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
    setToast(`饮水 +250 ml · 今日 ${(nextMl / 1000).toFixed(2).replace(/0$/, '')} L`)
  }

  type QuickAction = {
    label: string
    Icon: typeof Droplets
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
          Icon: Droplets,
          bg: 'var(--c-water-soft)',
          color: 'var(--c-water)',
          act: handleQuickWater
        },
        {
          label: '记录体重',
          Icon: Scale,
          bg: 'var(--c-burn-soft)',
          color: 'var(--c-burn)',
          act: () => {
            setMenuOpen(false)
            navigate('/insights?quick=weight')
          }
        },
        {
          label: '查看步数统计',
          Icon: Footprints,
          bg: 'var(--c-run-soft)',
          color: 'var(--c-run)',
          act: () => {
            setMenuOpen(false)
            navigate('/insights?metric=steps')
          }
        },
        {
          label: 'AI 教练 · 一句话计划/记录',
          Icon: Sparkles,
          bg: 'var(--primary-soft)',
          color: 'var(--primary)',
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
          Icon: Camera,
          bg: 'var(--c-meal-soft)',
          color: 'var(--c-meal)',
          act: () => {
            setMenuOpen(false)
            navigate('/scan?source=camera')
          }
        },
        {
          label: '文字识别',
          Icon: PenLine,
          bg: 'var(--c-water-soft)',
          color: 'var(--c-water)',
          act: () => {
            setMenuOpen(false)
            navigate('/nutrition?quick=text')
          }
        },
        {
          label: '上传图片识别',
          Icon: ImagePlus,
          bg: 'var(--c-sleep-soft)',
          color: 'var(--c-sleep)',
          act: () => {
            setMenuOpen(false)
            navigate('/scan?source=album')
          }
        },
        {
          label: '饮食模板',
          Icon: UtensilsCrossed,
          bg: 'var(--c-run-soft)',
          color: 'var(--c-run)',
          act: () => {
            setMenuOpen(false)
            navigate('/nutrition?sheet=templates')
          }
        },
        {
          label: '生成饮食 Plog',
          Icon: FileImage,
          bg: 'var(--primary-soft)',
          color: 'var(--primary)',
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
          Icon: Sparkles,
          bg: 'var(--primary-soft)',
          color: 'var(--primary)',
          act: () => {
            setMenuOpen(false)
            navigate('/agent')
          }
        },
        {
          label: '记录自由运动',
          Icon: Activity,
          bg: 'var(--c-run-soft)',
          color: 'var(--c-run)',
          act: () => {
            setMenuOpen(false)
            navigate('/workout?quick=log')
          }
        },
        {
          label: '开始今日力量跟练',
          Icon: Dumbbell,
          bg: 'var(--c-burn-soft)',
          color: 'var(--c-burn)',
          act: () => {
            setMenuOpen(false)
            navigate('/session')
          }
        },
        {
          label: '编辑训练计划',
          Icon: ClipboardList,
          bg: 'var(--c-water-soft)',
          color: 'var(--c-water)',
          act: () => {
            setMenuOpen(false)
            navigate('/plan-editor')
          }
        },
        {
          label: '浏览动作库',
          Icon: BookOpen,
          bg: 'var(--c-sleep-soft)',
          color: 'var(--c-sleep)',
          act: () => {
            setMenuOpen(false)
            navigate('/library')
          }
        }
      ]
    },
    agent: {
      title: 'AI 教练快捷操作',
      items: [
        {
          label: '拍照识别饮食',
          Icon: Camera,
          bg: 'var(--c-meal-soft)',
          color: 'var(--c-meal)',
          act: () => {
            setMenuOpen(false)
            navigate('/scan?source=camera')
          }
        },
        {
          label: '查看训练计划',
          Icon: ClipboardList,
          bg: 'var(--c-water-soft)',
          color: 'var(--c-water)',
          act: () => {
            setMenuOpen(false)
            navigate('/plan-editor')
          }
        },
        {
          label: '数据洞察总览',
          Icon: BarChart3,
          bg: 'var(--c-run-soft)',
          color: 'var(--c-run)',
          act: () => {
            setMenuOpen(false)
            navigate('/insights')
          }
        },
        {
          label: '个人目标与设置',
          Icon: Settings,
          bg: 'var(--primary-soft)',
          color: 'var(--primary)',
          act: () => {
            setMenuOpen(false)
            navigate('/me')
          }
        }
      ]
    }
  }

  const currentMenu = menuByTab[active] ?? menuByTab.home

  return (
    <>
      <ToastPill message={toast} />

      <AnimatePresence>
        {navExpanded ? (
          <motion.div
            key="nav-backdrop"
            className="tb-nav-backdrop"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => {
              void triggerHaptic('tick')
              setNavExpanded(false)
            }}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {menuOpen ? (
          <motion.div
            key="quick-backdrop"
            className="tb-quick-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setMenuOpen(false)}
          >
            <motion.div
              className="tb-quick-anchor"
              role="menu"
              aria-label="快捷记录菜单"
              initial={{ opacity: 0, y: 14, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              transition={OREA_SPRING.snappy}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="tb-grouped-menu">
                <div className="tb-group-title">{currentMenu.title}</div>
                {currentMenu.items.map((m, idx) => {
                  const ItemIcon = m.Icon
                  return (
                    <motion.button
                      key={m.label}
                      type="button"
                      role="menuitem"
                      className="tb-grouped-item"
                      initial={{ opacity: 0, x: 8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ ...OREA_SPRING.snappy, delay: idx * 0.025 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => {
                        void triggerHaptic('tick')
                        m.act()
                      }}
                    >
                      <span>{m.label}</span>
                      <span className="tb-grouped-ic" style={{ background: m.bg, color: m.color }}>
                        <ItemIcon size={16} strokeWidth={2.1} />
                      </span>
                    </motion.button>
                  )
                })}
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <nav className={`tabbar is-${active}${navExpanded ? ' is-expanded' : ' is-collapsed'}`} aria-label="主导航">
        <AnimatePresence mode="popLayout" initial={false}>
          {navExpanded ? (
            <motion.div
              key="tb-island"
              className="tb-island is-expanded"
              role="tablist"
              aria-label="切换页面"
              initial={{ opacity: 0, scaleX: 0.55, x: -12 }}
              animate={{ opacity: 1, scaleX: 1, x: 0 }}
              exit={{ opacity: 0, scaleX: 0.55, x: -12 }}
              transition={OREA_SPRING.snappy}
              style={{ transformOrigin: 'left center' }}
            >
              {items.map((it) => {
                const TabIcon = it.Icon
                const isCur = it.key === active
                return (
                  <Link
                    key={it.key}
                    className={`tb-item tb-${it.key}`}
                    to={it.to}
                    aria-current={isCur ? 'page' : undefined}
                    onClick={(e) => {
                      void triggerHaptic('tick')
                      if (isCur) {
                        e.preventDefault()
                        setNavExpanded(false)
                      } else {
                        setNavExpanded(false)
                      }
                    }}
                  >
                    <TabIcon size={20} strokeWidth={isCur ? 2.25 : 1.85} aria-hidden="true" />
                    <span>{it.label}</span>
                  </Link>
                )
              })}
            </motion.div>
          ) : (
            <motion.button
              key="tb-bubble"
              type="button"
              className="tb-bubble"
              title={currentItem.label}
              aria-label={`当前在${currentItem.label}，点击展开导航栏`}
              aria-expanded={false}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              whileTap={{ scale: 0.9 }}
              transition={OREA_SPRING.snappy}
              onClick={toggleNav}
            >
              <span key={currentItem.key} className="tb-bubble-inner">
                <CurrentIcon size={22} strokeWidth={2.15} aria-hidden="true" />
              </span>
            </motion.button>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          className={`tb-add${menuOpen ? ' is-open' : ''}`}
          aria-label="快捷记录"
          aria-expanded={menuOpen}
          whileTap={{ scale: 0.9 }}
          transition={OREA_SPRING.snappy}
          onClick={toggleMenu}
        >
          <motion.span
            animate={{ rotate: menuOpen ? 45 : 0 }}
            transition={OREA_SPRING.snappy}
            style={{ display: 'grid', placeItems: 'center' }}
          >
            <Plus size={22} strokeWidth={2.2} aria-hidden="true" />
          </motion.span>
        </motion.button>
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
          <ChevronRight size={14} strokeWidth={2.2} aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>
}
