import { useMemo, useState } from 'react'
import { triggerHaptic } from '../lib/native'
import { type PlanDay, type WorkoutLog, type WorkoutPlan } from '../lib/store'

export type ProgramExercise = {
  exerciseId: string
  name: string
  en: string
  img: string
  sets: number
  reps: number
  durationSec?: number
  weightKg: number
  muscle: string
  kcal: number
  restSec: number
  phase: 'warmup' | 'main'
}

export type ProgramDaySpec = {
  day: number
  title: string
  isRest: boolean
  minutes: number
  intensity: number
  tags: string[]
  exercises: ProgramExercise[]
}

export type RecommendedProgram = {
  id: string
  title: string
  level: '初级' | '中级' | '进阶'
  cycleDays: number
  trainDays: number
  usersText: string
  parts: string[]
  equip: string
  accent: string
  muscles: string[]
  previewImgs: string[]
  days: ProgramDaySpec[]
}

export const RECOMMENDED_PROGRAMS: RecommendedProgram[] = [
  {
    id: 'core-7d',
    title: '7天马甲线核心激活',
    level: '初级',
    cycleDays: 7,
    trainDays: 5,
    usersText: '38.7万人使用过',
    parts: ['腹部', '核心', '腰髋', '臀部'],
    equip: '无器械',
    accent: '#76b59d',
    muscles: ['腹直肌', '腹斜肌', '腹横肌', '臀大肌', '竖脊肌', '髂腰肌'],
    previewImgs: ['/assets/ex-stretch.png', '/assets/ex-pushup.png', '/assets/ex-rope.png'],
    days: [
      {
        day: 1,
        title: '深层核心唤醒',
        isRest: false,
        minutes: 15,
        intensity: 1,
        tags: ['居家', '腹部', '核心', '瑜伽垫'],
        exercises: [
          { exerciseId: '0662', name: '腰椎侧屈', en: 'Standing side bend', img: '/assets/ex-stretch.png', sets: 1, reps: 12, durationSec: 30, weightKg: 0, muscle: '腹斜肌', kcal: 3, restSec: 15, phase: 'warmup' },
          { exerciseId: '0662', name: '猫牛式拉伸', en: 'Cat cow stretch', img: '/assets/ex-stretch.png', sets: 1, reps: 8, weightKg: 0, muscle: '竖脊肌', kcal: 2, restSec: 20, phase: 'warmup' },
          { exerciseId: '0662', name: '腹横肌激活交替抬腿', en: 'Alternating leg raise', img: '/assets/ex-pushup.png', sets: 2, reps: 20, weightKg: 0, muscle: '腹横肌', kcal: 14, restSec: 30, phase: 'main' },
          { exerciseId: '0662', name: '死虫式', en: 'Dead bug', img: '/assets/ex-pushup.png', sets: 2, reps: 16, weightKg: 0, muscle: '核心', kcal: 12, restSec: 30, phase: 'main' },
          { exerciseId: '0662', name: '平板支撑', en: 'Forearm plank', img: '/assets/ex-pushup.png', sets: 3, reps: 1, durationSec: 45, weightKg: 0, muscle: '腹直肌', kcal: 18, restSec: 45, phase: 'main' }
        ]
      },
      {
        day: 2,
        title: '上腹基础激活',
        isRest: false,
        minutes: 16,
        intensity: 2,
        tags: ['居家', '上腹', '瑜伽垫'],
        exercises: [
          { exerciseId: '0662', name: '胸椎旋转热身', en: 'Thoracic rotation', img: '/assets/ex-stretch.png', sets: 1, reps: 10, weightKg: 0, muscle: '核心', kcal: 3, restSec: 15, phase: 'warmup' },
          { exerciseId: '0662', name: '卷腹', en: 'Crunch', img: '/assets/ex-pushup.png', sets: 3, reps: 15, weightKg: 0, muscle: '腹直肌', kcal: 16, restSec: 30, phase: 'main' },
          { exerciseId: '0662', name: '摸膝卷腹', en: 'Knee touch crunch', img: '/assets/ex-pushup.png', sets: 3, reps: 15, weightKg: 0, muscle: '上腹', kcal: 15, restSec: 30, phase: 'main' }
        ]
      },
      {
        day: 3,
        title: '下腹与骨盆稳定',
        isRest: false,
        minutes: 18,
        intensity: 2,
        tags: ['居家', '下腹', '臀部'],
        exercises: [
          { exerciseId: '0662', name: '臀桥激活', en: 'Glute bridge', img: '/assets/ex-stretch.png', sets: 2, reps: 15, weightKg: 0, muscle: '臀大肌', kcal: 10, restSec: 20, phase: 'warmup' },
          { exerciseId: '0662', name: '反向卷腹', en: 'Reverse crunch', img: '/assets/ex-pushup.png', sets: 3, reps: 14, weightKg: 0, muscle: '下腹', kcal: 18, restSec: 35, phase: 'main' },
          { exerciseId: '0662', name: '剪刀腿', en: 'Flutter kicks', img: '/assets/ex-rope.png', sets: 3, reps: 20, weightKg: 0, muscle: '下腹', kcal: 20, restSec: 35, phase: 'main' }
        ]
      },
      { day: 4, title: '休息与恢复', isRest: true, minutes: 0, intensity: 0, tags: ['恢复'], exercises: [] },
      {
        day: 5,
        title: '侧腹塑形与抗旋转',
        isRest: false,
        minutes: 21,
        intensity: 3,
        tags: ['居家', '侧腹', '马甲线'],
        exercises: [
          { exerciseId: '0662', name: '侧平板支撑', en: 'Side plank', img: '/assets/ex-pushup.png', sets: 3, reps: 1, durationSec: 30, weightKg: 0, muscle: '腹斜肌', kcal: 16, restSec: 30, phase: 'main' },
          { exerciseId: '0662', name: '俄罗斯转体', en: 'Russian twist', img: '/assets/ex-dumbbell.png', sets: 3, reps: 20, weightKg: 0, muscle: '腹斜肌', kcal: 22, restSec: 35, phase: 'main' }
        ]
      },
      {
        day: 6,
        title: '全核心整合挑战',
        isRest: false,
        minutes: 22,
        intensity: 3,
        tags: ['居家', '全核心', '燃脂'],
        exercises: [
          { exerciseId: '0662', name: '登山跑', en: 'Mountain climber', img: '/assets/ex-rope.png', sets: 3, reps: 24, weightKg: 0, muscle: '核心', kcal: 28, restSec: 30, phase: 'main' },
          { exerciseId: '0662', name: '空中自行车', en: 'Bicycle crunch', img: '/assets/ex-pushup.png', sets: 3, reps: 20, weightKg: 0, muscle: '腹直肌', kcal: 24, restSec: 35, phase: 'main' }
        ]
      },
      { day: 7, title: '完整恢复', isRest: true, minutes: 0, intensity: 0, tags: ['恢复'], exercises: [] }
    ]
  },
  {
    id: 'dorm-fatburn-7d',
    title: '7天学生党宿舍燃脂',
    level: '中级',
    cycleDays: 7,
    trainDays: 5,
    usersText: '24.2万人使用过',
    parts: ['全身', '胸部', '臀腿'],
    equip: '无器械',
    accent: '#6b85f8',
    muscles: ['胸大肌', '股四头肌', '臀大肌', '三角肌', '核心'],
    previewImgs: ['/assets/ex-pushup.png', '/assets/ex-rope.png', '/assets/ex-stretch.png'],
    days: [
      {
        day: 1,
        title: '静音开合与下肢燃脂',
        isRest: false,
        minutes: 20,
        intensity: 2,
        tags: ['宿舍静音', '燃脂', '无器械'],
        exercises: [
          { exerciseId: '0662', name: '徒手深蹲', en: 'Bodyweight squat', img: '/assets/ex-stretch.png', sets: 3, reps: 15, weightKg: 0, muscle: '股四头肌', kcal: 24, restSec: 30, phase: 'main' },
          { exerciseId: '0662', name: '俯卧撑', en: 'Push-up', img: '/assets/ex-pushup.png', sets: 3, reps: 12, weightKg: 0, muscle: '胸大肌', kcal: 22, restSec: 40, phase: 'main' }
        ]
      },
      {
        day: 2,
        title: '上肢塑形与肩背挺拔',
        isRest: false,
        minutes: 18,
        intensity: 2,
        tags: ['宿舍', '肩背'],
        exercises: [
          { exerciseId: '0662', name: '超人背伸展', en: 'Superman hold', img: '/assets/ex-stretch.png', sets: 3, reps: 15, weightKg: 0, muscle: '竖脊肌', kcal: 16, restSec: 30, phase: 'main' }
        ]
      },
      { day: 3, title: '主动拉伸恢复', isRest: true, minutes: 0, intensity: 0, tags: ['恢复'], exercises: [] },
      {
        day: 4,
        title: '臀腿紧致循环',
        isRest: false,
        minutes: 22,
        intensity: 3,
        tags: ['臀腿', '燃脂'],
        exercises: [
          { exerciseId: '0043', name: '弓步蹲', en: 'Alternating lunge', img: '/assets/ex-stretch.png', sets: 3, reps: 16, weightKg: 0, muscle: '臀大肌', kcal: 28, restSec: 35, phase: 'main' }
        ]
      },
      { day: 5, title: '核心代谢强化', isRest: false, minutes: 20, intensity: 3, tags: ['核心'], exercises: [{ exerciseId: '0662', name: '平板支撑', en: 'Plank', img: '/assets/ex-pushup.png', sets: 3, reps: 1, durationSec: 45, weightKg: 0, muscle: '核心', kcal: 20, restSec: 30, phase: 'main' }] },
      { day: 6, title: '全身有氧冲刺', isRest: false, minutes: 25, intensity: 3, tags: ['燃脂'], exercises: [{ exerciseId: '0662', name: '高抬腿', en: 'High knees', img: '/assets/ex-rope.png', sets: 4, reps: 30, weightKg: 0, muscle: '全身', kcal: 36, restSec: 30, phase: 'main' }] },
      { day: 7, title: '完整恢复', isRest: true, minutes: 0, intensity: 0, tags: ['恢复'], exercises: [] }
    ]
  },
  {
    id: 'thin-muscle-4split',
    title: '薄肌四分化塑形计划',
    level: '进阶',
    cycleDays: 7,
    trainDays: 4,
    usersText: '19.5万人使用过',
    parts: ['胸', '背', '肩臂', '臀腿'],
    equip: '哑铃/器械',
    accent: '#f87050',
    muscles: ['胸大肌', '背阔肌', '三角肌', '股四头肌', '肱二头肌'],
    previewImgs: ['/assets/ex-barbell.png', '/assets/ex-dumbbell.png', '/assets/ex-rope.png'],
    days: [
      {
        day: 1,
        title: '上肢推力与胸肩',
        isRest: false,
        minutes: 45,
        intensity: 3,
        tags: ['健身房', '胸', '肩'],
        exercises: [
          { exerciseId: '0025', name: '杠铃卧推', en: 'Barbell bench press', img: '/assets/ex-barbell.png', sets: 4, reps: 10, weightKg: 35, muscle: '胸大肌', kcal: 46, restSec: 75, phase: 'main' },
          { exerciseId: '0334', name: '哑铃侧平举', en: 'Dumbbell lateral raise', img: '/assets/ex-dumbbell.png', sets: 4, reps: 15, weightKg: 8, muscle: '三角肌中束', kcal: 28, restSec: 60, phase: 'main' }
        ]
      },
      { day: 2, title: '休息日', isRest: true, minutes: 0, intensity: 0, tags: ['恢复'], exercises: [] },
      {
        day: 3,
        title: '背部宽度与线条',
        isRest: false,
        minutes: 45,
        intensity: 3,
        tags: ['健身房', '背部'],
        exercises: [
          { exerciseId: '0150', name: '高位下拉', en: 'Lat pulldown', img: '/assets/ex-stretch.png', sets: 4, reps: 12, weightKg: 35, muscle: '背阔肌', kcal: 42, restSec: 75, phase: 'main' },
          { exerciseId: '0292', name: '单臂哑铃划船', en: 'One arm dumbbell row', img: '/assets/ex-dumbbell.png', sets: 3, reps: 12, weightKg: 14, muscle: '背阔肌', kcal: 34, restSec: 60, phase: 'main' }
        ]
      },
      { day: 4, title: '休息日', isRest: true, minutes: 0, intensity: 0, tags: ['恢复'], exercises: [] },
      {
        day: 5,
        title: '臀腿代谢与力量',
        isRest: false,
        minutes: 50,
        intensity: 4,
        tags: ['健身房', '臀腿'],
        exercises: [
          { exerciseId: '0043', name: '杠铃深蹲', en: 'Barbell squat', img: '/assets/ex-barbell.png', sets: 4, reps: 10, weightKg: 50, muscle: '股四头肌', kcal: 62, restSec: 90, phase: 'main' }
        ]
      },
      {
        day: 6,
        title: '肩臂雕刻与核心',
        isRest: false,
        minutes: 40,
        intensity: 3,
        tags: ['肩臂', '核心'],
        exercises: [
          { exerciseId: '0405', name: '哑铃肩上推举', en: 'Shoulder press', img: '/assets/ex-dumbbell.png', sets: 4, reps: 10, weightKg: 12, muscle: '三角肌', kcal: 36, restSec: 60, phase: 'main' }
        ]
      },
      { day: 7, title: '完整恢复', isRest: true, minutes: 0, intensity: 0, tags: ['恢复'], exercises: [] }
    ]
  }
]

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

export function programToWorkoutPlan(prog: RecommendedProgram): WorkoutPlan {
  const days: PlanDay[] = WEEKDAYS.map((w, idx) => {
    const spec = prog.days[idx]
    if (!spec || spec.isRest) {
      return {
        dayIndex: idx,
        weekday: w,
        enabled: false,
        title: spec?.title || '休息日',
        level: '恢复',
        estimatedMin: 0,
        exercises: []
      }
    }
    return {
      dayIndex: idx,
      weekday: w,
      enabled: true,
      title: spec.title,
      level: prog.level,
      estimatedMin: spec.minutes,
      exercises: spec.exercises.map((e) => ({
        exerciseId: e.exerciseId,
        name: e.name,
        en: e.en,
        img: e.img,
        sets: e.sets,
        reps: e.reps,
        weightKg: e.weightKg,
        muscle: e.muscle
      }))
    }
  })
  return {
    id: `plan-${prog.id}-${Date.now()}`,
    name: prog.title,
    mode: 'fixed',
    defaultRestSec: 45,
    note: `${prog.level} · ${prog.equip} · 覆盖 ${prog.parts.join('、')}`,
    weekNumber: 1,
    totalWeeks: 4,
    completedSessions: 0,
    totalSessions: prog.trainDays * 4,
    days
  }
}

/** 1:1 对标小卡-健身「计划详情 Modal」（计划总览 + 正背面肌群热力图 + 每日热身/正式训练流 + 加入我的计划） */
export function ProgramDetailModal({
  program,
  onClose,
  onAdopt
}: {
  program: RecommendedProgram | null
  onClose: () => void
  onAdopt: (prog: RecommendedProgram) => void
}) {
  const [tab, setTab] = useState<'overview' | number>('overview')

  if (!program) return null

  const activeDay = typeof tab === 'number' ? program.days[tab - 1] : null

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'rgba(11, 26, 51, 0.48)',
        backdropFilter: 'blur(10px)',
        display: 'grid',
        alignItems: 'end',
        justifyItems: 'center'
      }}
    >
      <section
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 400,
          maxHeight: '90vh',
          background: '#ffffff',
          borderRadius: '26px 26px 0 0',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        {/* 薄荷绿/主题色顶部头图 */}
        <div
          style={{
            background: `linear-gradient(155deg, ${program.accent} 0%, ${program.accent}cc 100%)`,
            color: '#fff',
            padding: '16px 18px 18px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <b style={{ fontSize: 18 }}>{program.title}</b>
              <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: 'rgba(0,0,0,0.22)' }}>
                {program.level}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(0,0,0,0.2)',
                color: '#fff',
                fontSize: 15,
                cursor: 'pointer'
              }}
            >
              ✕
            </button>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 1.6fr',
              gap: 8,
              background: 'rgba(0,0,0,0.14)',
              borderRadius: 14,
              padding: '10px 12px'
            }}
          >
            <div>
              <span style={{ fontSize: 10, opacity: 0.8, display: 'block' }}>计划周期</span>
              <b className="num" style={{ fontSize: 15 }}>{program.cycleDays} 天</b>
            </div>
            <div>
              <span style={{ fontSize: 10, opacity: 0.8, display: 'block' }}>训练天数</span>
              <b className="num" style={{ fontSize: 15 }}>{program.trainDays} 天</b>
            </div>
            <div>
              <span style={{ fontSize: 10, opacity: 0.8, display: 'block' }}>训练部位</span>
              <b style={{ fontSize: 12 }}>{program.parts.join('、')}</b>
            </div>
          </div>
          <span style={{ fontSize: 11, opacity: 0.88, display: 'block', marginTop: 8 }}>
            👥 {program.usersText} · {program.equip}
          </span>
        </div>

        {/* 横向日期切换条：计划总览 | 第1天..第7天 */}
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '12px 14px 8px', borderBottom: '1px solid #eef1f7' }}>
          <button
            type="button"
            onClick={() => {
              void triggerHaptic('tick')
              setTab('overview')
            }}
            style={{
              flex: '0 0 auto',
              padding: '7px 12px',
              borderRadius: 12,
              border: 'none',
              cursor: 'pointer',
              background: tab === 'overview' ? program.accent : '#f4f6fa',
              color: tab === 'overview' ? '#fff' : '#4b5563',
              fontSize: 12,
              fontWeight: 700
            }}
          >
            计划总览
          </button>
          {program.days.map((d) => {
            const active = tab === d.day
            return (
              <button
                key={d.day}
                type="button"
                onClick={() => {
                  void triggerHaptic('tick')
                  setTab(d.day)
                }}
                style={{
                  flex: '0 0 auto',
                  padding: '6px 12px',
                  borderRadius: 12,
                  border: 'none',
                  cursor: 'pointer',
                  background: active ? program.accent : '#f4f6fa',
                  color: active ? '#fff' : '#4b5563',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 1
                }}
              >
                <b style={{ fontSize: 12 }}>第{d.day}天</b>
                <span style={{ fontSize: 10, opacity: 0.85 }}>{d.isRest ? '休息' : '训练'}</span>
              </button>
            )
          })}
        </div>

        {/* 主内容区 */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {tab === 'overview' ? (
            <>
              <div>
                <b style={{ fontSize: 15, color: '#0b1a33', display: 'block', marginBottom: 6 }}>肌群分布</b>
                <span style={{ fontSize: 12, color: '#687384', lineHeight: 1.5 }}>
                  {program.muscles.join(' | ')}
                </span>
                {/* 正面 / 背面 肌群热力示意图 */}
                <div
                  style={{
                    marginTop: 10,
                    background: '#f7f9fc',
                    borderRadius: 16,
                    padding: '14px 12px',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 12,
                    textAlign: 'center'
                  }}
                >
                  {(['正面', '背面'] as const).map((side) => (
                    <div key={side} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                      <svg viewBox="0 0 80 120" style={{ width: 62, height: 94 }} aria-hidden="true">
                        <circle cx="40" cy="14" r="9" fill="#d1d5db" />
                        <rect x="26" y="26" width="28" height="36" rx="8" fill="#6366f1" fillOpacity="0.82" />
                        <rect x="14" y="28" width="9" height="30" rx="4" fill="#d1d5db" />
                        <rect x="57" y="28" width="9" height="30" rx="4" fill="#d1d5db" />
                        <rect x="27" y="65" width="11" height="44" rx="5" fill={side === '背面' ? '#6366f1' : '#818cf8'} fillOpacity="0.72" />
                        <rect x="42" y="65" width="11" height="44" rx="5" fill={side === '背面' ? '#6366f1' : '#818cf8'} fillOpacity="0.72" />
                      </svg>
                      <span style={{ fontSize: 11, color: '#687384', fontWeight: 600 }}>{side}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <b style={{ fontSize: 15, color: '#0b1a33' }}>计划安排</b>
                {program.days.map((d) => (
                  <button
                    key={d.day}
                    type="button"
                    onClick={() => setTab(d.day)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '10px 12px',
                      borderRadius: 14,
                      border: '1px solid #eef1f7',
                      background: '#f9fafc',
                      textAlign: 'left',
                      cursor: 'pointer'
                    }}
                  >
                    <span
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 12,
                        background: d.isRest ? '#eef1f6' : `${program.accent}24`,
                        color: d.isRest ? '#687384' : '#0b1a33',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 10,
                        fontWeight: 800
                      }}
                    >
                      <span>DAY</span>
                      <b style={{ fontSize: 14, lineHeight: 1 }}>{d.day}</b>
                    </span>
                    <div style={{ flex: 1 }}>
                      <b style={{ fontSize: 14, color: '#0b1a33', display: 'block' }}>{d.title}</b>
                      <span style={{ fontSize: 11, color: '#687384' }}>
                        {d.isRest ? '无训练 · 充分恢复' : `${d.minutes} 分钟 · 强度 ${d.intensity} 级`}
                      </span>
                    </div>
                    <span style={{ color: '#9ca3af' }}>›</span>
                  </button>
                ))}
              </div>
            </>
          ) : activeDay ? (
            <>
              <div>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                  <b style={{ fontSize: 17, color: '#0b1a33' }}>
                    Day{activeDay.day} · {activeDay.title}
                  </b>
                  <span style={{ fontSize: 12, color: '#687384' }}>
                    {activeDay.isRest ? '休息恢复' : `${activeDay.exercises.length} 个动作 · 共 ${activeDay.minutes} 分钟`}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  {activeDay.tags.map((t) => (
                    <span key={t} style={{ fontSize: 11, padding: '3px 9px', borderRadius: 999, background: '#f3f5f9', color: '#4b5563', fontWeight: 600 }}>
                      {t}
                    </span>
                  ))}
                </div>
              </div>

              {activeDay.isRest ? (
                <div style={{ padding: '24px 12px', textAlign: 'center', color: '#687384', fontSize: 13 }}>
                  🧘 今天是恢复日，建议保证充足睡眠与轻度拉伸。
                </div>
              ) : (
                (['warmup', 'main'] as const).map((phase) => {
                  const list = activeDay.exercises.filter((e) => e.phase === phase)
                  if (list.length === 0) return null
                  return (
                    <div key={phase} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <b style={{ fontSize: 13, color: phase === 'warmup' ? '#d97706' : '#4f46e5' }}>
                        ● {phase === 'warmup' ? '热身' : '正式训练'}
                      </b>
                      {list.map((ex, i) => (
                        <div key={`${ex.name}-${i}`} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 12,
                              padding: '10px 12px',
                              borderRadius: 14,
                              background: '#f8fafc',
                              border: '1px solid #eef1f7'
                            }}
                          >
                            <img src={ex.img} alt={ex.name} style={{ width: 46, height: 46, borderRadius: 12, objectFit: 'cover' }} />
                            <div style={{ flex: 1 }}>
                              <b style={{ fontSize: 14, color: '#0b1a33', display: 'block' }}>{ex.name}</b>
                              <span className="num" style={{ fontSize: 12, color: '#687384' }}>
                                {ex.sets} 组 × {ex.durationSec ? `${ex.durationSec} 秒` : `${ex.reps} 次`} · 🔥 ≈ {ex.kcal} kcal
                              </span>
                            </div>
                          </div>
                          <span style={{ fontSize: 11, color: '#9ca3af', paddingLeft: 10 }}>
                            ⏱ 动作间休息 {ex.restSec} 秒
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                })
              )}
            </>
          ) : null}
        </div>

        {/* 底部黑色胶囊 CTA */}
        <div style={{ padding: '12px 16px calc(16px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid #eef1f7' }}>
          <button
            type="button"
            className="btn btn-primary btn-block"
            style={{ background: '#16181d', color: '#fff', height: 46, borderRadius: 999, fontSize: 15, fontWeight: 700 }}
            onClick={() => {
              void triggerHaptic('success')
              onAdopt(program)
              onClose()
            }}
          >
            加入我的计划
          </button>
        </div>
      </section>
    </div>
  )
}

/** 1:1 对标小卡-健身「想练什么？对话式定制计划」弹窗 */
export function AiCustomPlanModal({
  open,
  onClose,
  onGenerate
}: {
  open: boolean
  onClose: () => void
  onGenerate: (prompt: string) => void
}) {
  const [input, setInput] = useState('')
  if (!open) return null

  const prompts = [
    '帮我定制7日减脂计划，每天30分钟',
    '久坐肩颈僵硬，想每天练10分钟',
    '帮我制定一周的薄肌训练计划，每天45分钟'
  ]

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'rgba(11, 26, 51, 0.48)',
        backdropFilter: 'blur(10px)',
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
          maxWidth: 400,
          borderRadius: '26px 26px 0 0',
          padding: '20px 18px calc(24px + env(safe-area-inset-bottom, 0px))',
          display: 'flex',
          flexDirection: 'column',
          gap: 14
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <b style={{ fontSize: 17 }}>定制计划</b>
          <button type="button" className="dot-btn" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>

        <div>
          <b style={{ fontSize: 22, color: 'var(--ink)', display: 'block' }}>想练什么？</b>
          <span style={{ fontSize: 13, color: 'var(--muted)' }}>告诉我你的目标和想法，边聊边生成专属计划</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {prompts.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                void triggerHaptic('medium')
                onGenerate(p)
                onClose()
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '13px 14px',
                borderRadius: 14,
                border: '1px solid var(--line)',
                background: 'var(--surface-2)',
                color: 'var(--ink)',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left'
              }}
            >
              <span>{p}</span>
              <span style={{ color: 'var(--muted)' }}>›</span>
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="你想定制一个怎样的运动计划…"
            style={{
              flex: 1,
              height: 44,
              borderRadius: 999,
              border: '1px solid var(--line-strong)',
              padding: '0 16px',
              font: 'inherit',
              fontSize: 13,
              background: 'var(--surface)'
            }}
          />
          <button
            type="button"
            className="btn btn-primary"
            style={{ height: 44, padding: '0 18px', borderRadius: 999, fontSize: 13 }}
            onClick={() => {
              void triggerHaptic('success')
              onGenerate(input.trim() || prompts[0])
              setInput('')
              onClose()
            }}
          >
            生成
          </button>
        </div>
      </section>
    </div>
  )
}

/** 1:1 对标小卡-健身「月度健身日历弹窗」（健身天数/健身时长/总消耗 + 每日 kcal 网格） */
export function FitnessCalendarModal({
  open,
  onClose,
  workoutLogs
}: {
  open: boolean
  onClose: () => void
  workoutLogs: WorkoutLog[]
}) {
  const summary = useMemo(() => {
    const byDay = new Map<number, number>()
    let totalMin = 0
    let totalKcal = 0
    workoutLogs.forEach((l) => {
      const dayNum = Number(l.date.slice(8, 10))
      if (dayNum >= 1 && dayNum <= 31) {
        byDay.set(dayNum, (byDay.get(dayNum) ?? 0) + l.kcal)
      }
      totalMin += l.durationMin
      totalKcal += l.kcal
    })
    return {
      activeDays: byDay.size,
      totalMin,
      totalKcal,
      byDay
    }
  }, [workoutLogs])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'rgba(11, 26, 51, 0.48)',
        backdropFilter: 'blur(10px)',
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
          maxWidth: 400,
          borderRadius: '26px 26px 0 0',
          padding: '18px 18px calc(24px + env(safe-area-inset-bottom, 0px))',
          display: 'flex',
          flexDirection: 'column',
          gap: 14
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <b style={{ fontSize: 18 }}>
            📅 健身日历 · {new Date().getMonth() + 1} 月 {new Date().getFullYear()}
          </b>
          <button type="button" className="dot-btn" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>

        {/* 三色指标小卡 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <div style={{ background: '#f3e8ff', borderRadius: 14, padding: '10px 10px' }}>
            <span style={{ fontSize: 11, color: '#6b21a8', display: 'block' }}>健身天数</span>
            <b className="num" style={{ fontSize: 17, color: '#581c87' }}>🏋️ {summary.activeDays} 天</b>
          </div>
          <div style={{ background: '#e0f2fe', borderRadius: 14, padding: '10px 10px' }}>
            <span style={{ fontSize: 11, color: '#0369a1', display: 'block' }}>健身时长</span>
            <b className="num" style={{ fontSize: 17, color: '#0c4a6e' }}>🕒 {summary.totalMin} min</b>
          </div>
          <div style={{ background: '#ffedd5', borderRadius: 14, padding: '10px 10px' }}>
            <span style={{ fontSize: 11, color: '#c2410c', display: 'block' }}>总消耗卡路里</span>
            <b className="num" style={{ fontSize: 17, color: '#9a3412' }}>🔥 {summary.totalKcal}</b>
          </div>
        </div>

        {/* 1-30 日月历网格 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, textAlign: 'center' }}>
          {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
            <span key={w} style={{ fontSize: 11, color: 'var(--muted)', paddingBottom: 4 }}>
              周{w}
            </span>
          ))}
          {Array.from({ length: 30 }, (_, i) => i + 1).map((day) => {
            const kcal = summary.byDay.get(day) ?? 0
            return (
              <div
                key={day}
                style={{
                  padding: '6px 2px',
                  borderRadius: 10,
                  background: kcal > 0 ? 'var(--primary-soft)' : 'var(--surface-2)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2
                }}
              >
                <b className="num" style={{ fontSize: 12, color: kcal > 0 ? 'var(--primary)' : 'var(--ink)' }}>
                  {day}
                </b>
                <span className="num" style={{ fontSize: 9, color: kcal > 0 ? 'var(--primary)' : 'var(--muted-2)' }}>
                  {kcal > 0 ? `${kcal}k` : '0kcal'}
                </span>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
