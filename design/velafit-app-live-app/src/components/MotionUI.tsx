import { useEffect, useRef, type ReactNode } from 'react'
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type HTMLMotionProps
} from 'framer-motion'

/**
 * Shared spring physics presets — crisp, calm, utility-first (never bouncy/sluggish).
 */
export const VELAFIT_SPRING = {
  snappy: { type: 'spring' as const, stiffness: 460, damping: 34, mass: 0.8 },
  gentle: { type: 'spring' as const, stiffness: 320, damping: 30, mass: 0.9 },
  pill: { type: 'spring' as const, stiffness: 500, damping: 36, mass: 0.7 }
}

/**
 * AnimatedNumber: smoothly interpolates numeric values with spring physics
 * when switching days, logging water/meals, or updating targets.
 */
export function AnimatedNumber({
  value,
  format = (n) => Math.round(n).toLocaleString('en-US'),
  className = ''
}: {
  value: number
  format?: (n: number) => string
  className?: string
}) {
  const mv = useMotionValue(value)
  const spring = useSpring(mv, { stiffness: 260, damping: 28, mass: 0.6 })
  const display = useTransform(spring, (latest) => format(latest))
  const initialized = useRef(false)

  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true
      mv.jump(value)
      return
    }
    mv.set(value)
  }, [value, mv])

  return <motion.span className={className}>{display}</motion.span>
}

/**
 * MotionCard: calm entrance + subtle tactile press for primary cards.
 */
export function MotionCard({
  children,
  className = '',
  delay = 0,
  interactive = false,
  ...rest
}: HTMLMotionProps<'section'> & {
  children: ReactNode
  delay?: number
  interactive?: boolean
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...VELAFIT_SPRING.gentle, delay }}
      whileTap={interactive ? { scale: 0.985 } : undefined}
      className={`card ${className}`.trim()}
      {...rest}
    >
      {children}
    </motion.section>
  )
}

/**
 * SegmentedControl: declarative segmented tabs with shared-element layoutId sliding pill.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId = 'velafit-seg-pill',
  ariaLabel = '切换选项',
  className = ''
}: {
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (val: T) => void
  layoutId?: string
  ariaLabel?: string
  className?: string
}) {
  return (
    <div className={`segmented ${className}`.trim()} role="tablist" aria-label={ariaLabel}>
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            className={active ? 'is-active has-motion-pill' : 'has-motion-pill'}
            onClick={() => onChange(opt.value)}
          >
            {active ? (
              <motion.span
                layoutId={layoutId}
                className="segmented-motion-bg"
                transition={VELAFIT_SPRING.pill}
              />
            ) : null}
            <span style={{ position: 'relative', zIndex: 1 }}>{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * AnimatedProgressBar: smooth GPU-scaled bar without layout thrashing.
 */
export function AnimatedProgressBar({
  percent,
  barClass = '',
  height
}: {
  percent: number
  barClass?: string
  height?: number
}) {
  const clamped = Math.max(0, Math.min(100, percent))
  return (
    <div className="bar" style={height ? { height } : undefined}>
      <motion.i
        className={barClass}
        initial={{ width: 0 }}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  )
}

/**
 * ToastPill: declarative spring-animated floating toast.
 */
export function ToastPill({ message }: { message: string | null | undefined }) {
  return (
    <AnimatePresence>
      {message ? (
        <motion.div
          role="status"
          initial={{ opacity: 0, y: 14, scale: 0.94, x: '-50%' }}
          animate={{ opacity: 1, y: 0, scale: 1, x: '-50%' }}
          exit={{ opacity: 0, y: 8, scale: 0.96, x: '-50%' }}
          transition={VELAFIT_SPRING.snappy}
          style={{
            position: 'fixed',
            left: '50%',
            bottom: '112px',
            zIndex: 85,
            padding: '10px 16px',
            borderRadius: 'var(--r-pill)',
            background: 'var(--ink)',
            color: 'var(--surface-solid)',
            fontSize: 'var(--fs-12)',
            fontWeight: 600,
            boxShadow: 'var(--shadow-md)',
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          {message}
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}

/**
 * AiOrbMark: crisp, lightweight animated sculptural orb for VelaFit AI Coach.
 */
export function AiOrbMark({ size = 34 }: { size?: number }) {
  return (
    <motion.div
      aria-hidden="true"
      animate={{ scale: [1, 1.04, 1] }}
      transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        position: 'relative',
        flex: `0 0 ${size}px`,
        background: 'radial-gradient(circle at 30% 28%, #93c5fd 0%, #4f6bf6 48%, #312e81 100%)',
        boxShadow: 'inset 0 2px 4px rgba(255,255,255,0.65), 0 6px 16px -4px rgba(79,107,246,0.45)',
        display: 'grid',
        placeItems: 'center'
      }}
    >
      <div
        style={{
          width: size * 0.42,
          height: size * 0.42,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0) 75%)',
          transform: 'translate(-18%, -18%)'
        }}
      />
    </motion.div>
  )
}

/**
 * Trigger a subtle, refined confetti burst for milestones (e.g. workout finished).
 */
export async function fireMilestoneConfetti() {
  try {
    const confetti = (await import('canvas-confetti')).default
    confetti({
      particleCount: 48,
      spread: 62,
      origin: { y: 0.68 },
      colors: ['#4f6bf6', '#10b981', '#0ea5e9', '#f59e0b'],
      disableForReducedMotion: true,
      scalar: 0.85
    })
  } catch {
    // Graceful no-op if unavailable
  }
}
