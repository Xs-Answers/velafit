import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { isNativeAndroid, triggerHaptic } from './lib/native'
import { useVelaFitStore } from './lib/store'
import Home from './pages/Home'

// Route-level code splitting: keeps initial bundle lightweight (<200KB) for fast Android WebView cold start
const Nutrition = lazy(() => import('./pages/Nutrition'))
const Scan = lazy(() => import('./pages/Scan'))
const Workout = lazy(() => import('./pages/Workout'))
const Session = lazy(() => import('./pages/Session'))
const Exercise = lazy(() => import('./pages/Exercise'))
const Library = lazy(() => import('./pages/Library'))
const Insights = lazy(() => import('./pages/Insights'))
const Me = lazy(() => import('./pages/Me'))
const MealsCalendar = lazy(() => import('./pages/MealsCalendar'))
const PlanEditor = lazy(() => import('./pages/PlanEditor'))
const OnboardingGender = lazy(() => import('./pages/OnboardingGender'))
const OnboardingHeight = lazy(() => import('./pages/OnboardingHeight'))
const OnboardingGoalweight = lazy(() => import('./pages/OnboardingGoalweight'))
const OnboardingActivity = lazy(() => import('./pages/OnboardingActivity'))
const Agent = lazy(() => import('./pages/Agent'))

function NotFound(): ReactNode {
  return (
    <div className="screen p-home" style={{ display: 'grid', placeItems: 'center', minHeight: '844px' }}>
      <div style={{ display: 'grid', gap: '12px', justifyItems: 'center' }}>
        <strong>页面不存在</strong>
        <Link className="btn btn-primary" to="/">
          回到首页
        </Link>
      </div>
    </div>
  )
}

function isInsideHorizontalInteractive(el: EventTarget | null): boolean {
  let node = el as HTMLElement | null
  while (node && node !== document.body) {
    const tag = node.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
    const style = window.getComputedStyle(node)
    if (
      (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
      node.scrollWidth > node.clientWidth + 4
    ) {
      return true
    }
    node = node.parentElement
  }
  return false
}

function SwipeLeftBackHandler() {
  const navigate = useNavigate()
  const location = useLocation()
  const [swipeProgress, setSwipeProgress] = useState(0)
  const startRef = useRef<{ x: number; y: number; blocked: boolean } | null>(null)

  useEffect(() => {
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return
      const t = e.touches[0]
      startRef.current = {
        x: t.clientX,
        y: t.clientY,
        blocked: isInsideHorizontalInteractive(e.target)
      }
      setSwipeProgress(0)
    }

    const onTouchMove = (e: TouchEvent) => {
      const s = startRef.current
      if (!s || s.blocked || e.touches.length !== 1) return
      const t = e.touches[0]
      const dx = t.clientX - s.x
      const dy = t.clientY - s.y
      // 左滑（dx 为负）且近似水平时显示返回指示
      if (dx < -22 && Math.abs(dx) > Math.abs(dy) * 1.6 && Math.abs(dy) < 56) {
        setSwipeProgress(Math.min(1, Math.abs(dx) / 92))
      } else {
        setSwipeProgress(0)
      }
    }

    const onTouchEnd = (e: TouchEvent) => {
      const s = startRef.current
      startRef.current = null
      setSwipeProgress(0)
      if (!s || s.blocked || e.changedTouches.length !== 1) return
      const t = e.changedTouches[0]
      const dx = t.clientX - s.x
      const dy = t.clientY - s.y
      if (dx < -76 && Math.abs(dx) > Math.abs(dy) * 1.65 && Math.abs(dy) < 56) {
        void triggerHaptic('light')
        if (window.history.length > 1) {
          navigate(-1)
        } else if (location.pathname !== '/') {
          navigate('/')
        }
      }
    }

    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    return () => {
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
    }
  }, [navigate, location.pathname])

  if (swipeProgress <= 0) return null

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        right: '14px',
        top: '50%',
        transform: `translateY(-50%) scale(${0.86 + swipeProgress * 0.14})`,
        opacity: Math.min(1, swipeProgress * 1.15),
        zIndex: 95,
        padding: '8px 14px',
        borderRadius: '999px',
        background: 'rgba(20, 22, 26, 0.86)',
        color: '#ffffff',
        fontSize: '12px',
        fontWeight: 700,
        backdropFilter: 'blur(12px)',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
        pointerEvents: 'none'
      }}
    >
      {swipeProgress >= 0.82 ? '松手返回上一页 ›' : '左滑返回上一页'}
    </div>
  )
}

function NativeIntentBridge() {
  const navigate = useNavigate()

  useEffect(() => {
    const handleShared = (dataUrl: string) => {
      if (!dataUrl) return
      try {
        sessionStorage.setItem('velafit:shared-image', dataUrl)
      } catch {
        // ignore quota errors
      }
      navigate('/scan?source=shared')
    }

    const pending = (window as unknown as { __velafitPendingSharedImage?: string }).__velafitPendingSharedImage
    if (pending) {
      ;(window as unknown as { __velafitPendingSharedImage?: string }).__velafitPendingSharedImage = undefined
      handleShared(pending)
    }

    const onSharedEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ dataUrl?: string }>).detail
      if (detail?.dataUrl) handleShared(detail.dataUrl)
    }

    const onNavigateEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ route?: string }>).detail
      if (detail?.route) navigate(detail.route)
    }

    window.addEventListener('velafit:shared-image', onSharedEvent)
    window.addEventListener('velafit:navigate', onNavigateEvent)
    return () => {
      window.removeEventListener('velafit:shared-image', onSharedEvent)
      window.removeEventListener('velafit:navigate', onNavigateEvent)
    }
  }, [navigate])

  return null
}

export default function App() {
  const theme = useVelaFitStore((s) => s.profile.theme)

  useEffect(() => {
    const root = document.documentElement
    if (isNativeAndroid()) {
      root.setAttribute('data-native-android', 'true')
    } else {
      root.removeAttribute('data-native-android')
    }
  }, [])

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'dark' || theme === 'light') {
      root.setAttribute('data-theme', theme)
      return
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const applySystem = () => {
      root.setAttribute('data-theme', mq.matches ? 'dark' : 'light')
    }
    applySystem()
    mq.addEventListener('change', applySystem)
    return () => mq.removeEventListener('change', applySystem)
  }, [theme])

  return (
    <MotionConfig reducedMotion="user">
      <NativeIntentBridge />
      <SwipeLeftBackHandler />
      <Suspense
        fallback={
          <div
            className="screen p-home"
            style={{
              display: 'grid',
              placeItems: 'center',
              minHeight: '100dvh',
              color: 'var(--muted)',
              fontSize: 13,
              fontWeight: 500
            }}
          >
            加载中…
          </div>
        }
      >
        <Routes>
          {/* 设计包 17 屏，一一对应 17 条路由 */}
          <Route path="/" element={<Home />} />
          <Route path="/nutrition" element={<Nutrition />} />
          <Route path="/scan" element={<Scan />} />
          <Route path="/workout" element={<Workout />} />
          <Route path="/session" element={<Session />} />
          <Route path="/session-rest" element={<Session forceState="rest" />} />
          <Route path="/session-done" element={<Session forceState="done" />} />
          <Route path="/exercise" element={<Exercise />} />
          <Route path="/library" element={<Library />} />
          <Route path="/insights" element={<Insights />} />
          <Route path="/me" element={<Me />} />
          <Route path="/meals-calendar" element={<MealsCalendar />} />
          <Route path="/plan-editor" element={<PlanEditor />} />
          <Route path="/onboarding-gender" element={<OnboardingGender />} />
          <Route path="/onboarding-height" element={<OnboardingHeight />} />
          <Route path="/onboarding-goalweight" element={<OnboardingGoalweight />} />
          <Route path="/onboarding-activity" element={<OnboardingActivity />} />
          <Route path="/agent" element={<Agent />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </MotionConfig>
  )
}
