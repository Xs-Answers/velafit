import { useSyncExternalStore } from 'react'
import { getAuthHeaders } from './auth'

export type MealType = '早餐' | '午餐' | '晚餐' | '加餐'
export const MEAL_TYPES: MealType[] = ['早餐', '午餐', '晚餐', '加餐']

export type FoodNutrient = {
  id: string
  name: string
  aliases?: string[]
  cat?: string
  kcal: number // per 100g
  carb: number
  protein: number
  fat: number
}

export type MealItem = {
  id: string
  foodId?: string
  name: string
  en?: string
  portion_g: number
  kcal: number
  carb: number
  protein: number
  fat: number
  fiber?: number
  per100: { kcal: number; carb: number; protein: number; fat: number }
  img: string
  matched: boolean
  confidence?: number | null
  /** Normalized [x%, y%] anchor on photo (0-100) for Liquid Glass floating tags */
  anchor?: [number, number]
}

export type PlogStyle = 'nosh' | 'editorial' | 'polaroid' | 'film' | 'pop'
export type RoastPersona = 'spicy' | 'coach' | 'gentle'

export type MealRoast = {
  persona: RoastPersona
  score: number
  badge: string
  text: string
  tip: string
  userReply?: string
  aiCounter?: string
  reaction?: 'like' | 'defense'
  pinned?: boolean
}

export type MealGroup = {
  mealType: MealType
  time: string
  dish?: string
  photoUrl?: string
  gcsUri?: string
  tintColor?: string
  note?: string
  plogStyle?: PlogStyle
  plogTags?: string[]
  roast?: MealRoast
  items: MealItem[]
}

export type MealTemplate = {
  id: string
  name: string
  mealType: MealType
  kcal: number
  img: string
  items: Omit<MealItem, 'id'>[]
}

export type PendingScan = {
  date: string
  mealType: MealType
  photoDataUrl: string
  gcsUri?: string
  tintColor?: string
  dish: string
  items: MealItem[]
  note: string
  provider?: string
  model?: string
  escalated?: boolean
  elapsedMs?: number
  costUsd?: number
}

export type PlanExercise = {
  exerciseId: string
  name: string
  en?: string
  img: string
  sets: number
  reps: number
  weightKg: number
  muscle: string
}

export type PlanDay = {
  dayIndex: number // 0=周一 .. 6=周日
  weekday: string // '一'..'日'
  enabled: boolean
  title: string
  level: string
  estimatedMin: number
  exercises: PlanExercise[]
}

export type WorkoutPlan = {
  id: string
  name: string
  mode: 'fixed' | 'cycle'
  defaultRestSec: number
  note: string
  weekNumber: number
  totalWeeks: number
  completedSessions: number
  totalSessions: number
  days: PlanDay[]
}

export type CompletedSet = {
  weightKg: number
  reps: number
  durationSec: number
}

export type ActiveSessionExercise = PlanExercise & {
  completedSets: CompletedSet[]
}

export type ActiveSession = {
  date: string
  title: string
  exerciseIdx: number
  exercises: ActiveSessionExercise[]
  currentWeightKg: number
  currentReps: number
  startedAt: number
  elapsedSec: number
  setElapsedSec: number
  paused: boolean
  followAlong: boolean
  restSecLeft: number
  restTotalSec: number
  intensity: 1 | 2 | 3 | 4 | 5
}

export type WorkoutLog = {
  id: string
  date: string // YYYY-MM-DD
  weekdayLabel: string
  title: string
  kind: 'strength' | 'walk' | 'cardio'
  durationMin: number
  durationSec?: number
  completedSets: number
  totalVolumeKg: number
  kcal: number
  distanceKm?: number
  avgHr?: number
  sportIcon?: string
  sportCategory?: string
  intensity: 1 | 2 | 3 | 4 | 5
  exerciseIds?: string[]
}

export type DailyMetric = {
  steps: number
  waterMl: number
  sleepMin: number
  weightKg: number
  extraBurnKcal: number
}

export type UserProfile = {
  name: string
  avatarText: string
  gender: 'female' | 'male'
  age: number
  heightCm: number
  initialWeightKg: number
  currentWeightKg: number
  goalWeightKg: number
  activityLevel: 'sedentary' | 'light' | 'moderate' | 'active'
  unit: 'metric' | 'imperial'
  theme: 'system' | 'light' | 'dark'
  appIcon: string
  healthConnectSynced: boolean
  cloudSyncEnabled: boolean
  notificationsEnabled: boolean
  reminderTimes: string[]
  joinedDays: number
  customKcalLimit?: number
  weightUnit?: 'kg' | 'jin'
  goalType?: 'lose' | 'maintain' | 'gain' | 'muscle'
  weeklyPaceKg?: number
  customStepGoal?: number
  customWaterGoalMl?: number
  customMacros?: { carb: number; protein: number; fat: number }
  dynamicKcalBudget?: boolean
  homeModules?: {
    workout: boolean
    steps: boolean
    water: boolean
    weight: boolean
    deficit: boolean
  }
  bodyFatPct?: number
  waistCm?: number
  weekStartsOn?: 'mon' | 'sun'
  use24Hour?: boolean
  hapticsEnabled?: boolean
  language?: 'zh' | 'en'
  avatarPhotoUrl?: string
}

export function formatWeightDisplay(
  kg: number,
  profile?: Pick<UserProfile, 'unit' | 'weightUnit'>
): { value: string; unitLabel: string; full: string } {
  if (profile?.weightUnit === 'jin') {
    const jin = (kg * 2).toFixed(1)
    return { value: jin, unitLabel: '斤', full: `${jin} 斤` }
  }
  if (profile?.unit === 'imperial') {
    const lb = (kg * 2.20462).toFixed(1)
    return { value: lb, unitLabel: 'lb', full: `${lb} lb` }
  }
  const v = kg.toFixed(1)
  return { value: v, unitLabel: 'kg', full: `${v} kg` }
}

export type FuturePlanDish = {
  id: string
  mealType: MealType
  name: string
  kcal: number
}

export type OreaState = {
  selectedDate: string // '2026-09-18' default baseline
  profile: UserProfile
  mealsByDate: Record<string, MealGroup[]>
  calendarCoverByDate?: Record<string, string>
  futureMealPlan?: Record<string, FuturePlanDish[]>
  mealTemplates: MealTemplate[]
  pendingScan: PendingScan | null
  plan: WorkoutPlan
  activeSession: ActiveSession | null
  workoutLogs: WorkoutLog[]
  personalRecords: Record<string, { weightKg: number; reps: number; date: string }>
  favoriteExercises: string[]
  metricsByDate: Record<string, DailyMetric>
  pickerContext: null | { source: 'plan-editor' | 'workout' | 'session'; dayIndex?: number; replaceIdx?: number }
}

export const BASE_WEEK_DATES = [
  { date: '2026-09-14', d: '14', w: '一', label: '周一' },
  { date: '2026-09-15', d: '15', w: '二', label: '周二' },
  { date: '2026-09-16', d: '16', w: '三', label: '周三' },
  { date: '2026-09-17', d: '17', w: '四', label: '昨天' },
  { date: '2026-09-18', d: '18', w: '五', label: '今天' },
  { date: '2026-09-19', d: '19', w: '六', label: '周六' },
  { date: '2026-09-20', d: '20', w: '日', label: '周日' }
] as const

export const TODAY_DATE = '2026-09-18'

const round1 = (n: number) => Math.round(n * 10) / 10
const uid = () => Math.random().toString(36).slice(2, 10)

export function makeMealItem(
  name: string,
  img: string,
  portion_g: number,
  kcal: number,
  carb: number,
  protein: number,
  fat: number,
  extra: Partial<MealItem> = {}
): MealItem {
  const factor = portion_g > 0 ? 100 / portion_g : 1
  return {
    id: extra.id ?? uid(),
    name,
    img: img.startsWith('data:') || img.startsWith('/') || img.startsWith('http') ? img : `/assets/${img}.png`,
    portion_g,
    kcal: Math.round(kcal),
    carb: round1(carb),
    protein: round1(protein),
    fat: round1(fat),
    per100: extra.per100 ?? {
      kcal: round1(kcal * factor),
      carb: round1(carb * factor),
      protein: round1(protein * factor),
      fat: round1(fat * factor)
    },
    matched: extra.matched ?? true,
    ...extra
  }
}

export function recalcItemForGrams(item: MealItem, grams: number): MealItem {
  const g = Math.max(1, Math.round(grams))
  const k = g / 100
  return {
    ...item,
    portion_g: g,
    kcal: Math.round(item.per100.kcal * k),
    carb: round1(item.per100.carb * k),
    protein: round1(item.per100.protein * k),
    fat: round1(item.per100.fat * k)
  }
}

export function summarizeMealItems(items: MealItem[]) {
  return {
    kcal: Math.round(items.reduce((s, i) => s + i.kcal, 0)),
    carb: round1(items.reduce((s, i) => s + i.carb, 0)),
    protein: round1(items.reduce((s, i) => s + i.protein, 0)),
    fat: round1(items.reduce((s, i) => s + i.fat, 0))
  }
}

export function summarizeDayMeals(groups: MealGroup[] = []) {
  const all = groups.flatMap((g) => g.items)
  const totals = summarizeMealItems(all)
  const byMeal = MEAL_TYPES.map((m) => {
    const g = groups.find((x) => x.mealType === m)
    return {
      mealType: m,
      kcal: g ? g.items.reduce((s, i) => s + i.kcal, 0) : 0,
      count: g ? g.items.length : 0,
      photoUrl: g?.photoUrl ?? g?.items[0]?.img
    }
  }).filter((x) => x.count > 0)
  return { ...totals, byMeal }
}

export function computeTargets(profile: UserProfile) {
  // Mifflin-St Jeor BMR
  const s = profile.gender === 'male' ? 5 : -161
  const bmr = 10 * profile.currentWeightKg + 6.25 * profile.heightCm - 5 * profile.age + s
  const mult = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725 }[profile.activityLevel]
  const tdee = Math.round(bmr * mult)
  const deficit = profile.goalWeightKg < profile.currentWeightKg ? 300 : profile.goalWeightKg > profile.currentWeightKg ? -250 : 0
  // Preserve 1950 baseline when untouched default profile is active
  const isDefault =
    profile.gender === 'female' &&
    profile.heightCm === 175 &&
    profile.currentWeightKg === 68.4 &&
    profile.goalWeightKg === 65 &&
    profile.activityLevel === 'light' &&
    !profile.customKcalLimit
  const kcalLimit = profile.customKcalLimit ?? (isDefault ? 1950 : Math.max(1200, Math.round((tdee - deficit) / 10) * 10))
  const burnGoal = isDefault
    ? 1380
    : { sedentary: 380, light: 520, moderate: 680, active: 860 }[profile.activityLevel]
  const stepsGoal =
    profile.customStepGoal ??
    ({ sedentary: 5000, light: 8000, moderate: 10000, active: 12000 }[profile.activityLevel])
  const waterGoalL = profile.customWaterGoalMl
    ? Math.round((profile.customWaterGoalMl / 1000) * 10) / 10
    : 2.0
  const carbMax = profile.customMacros?.carb ?? (isDefault ? 220 : Math.round((kcalLimit * 0.45) / 4))
  const proteinMax = profile.customMacros?.protein ?? (isDefault ? 120 : Math.round((kcalLimit * 0.25) / 4))
  const fatMax = profile.customMacros?.fat ?? (isDefault ? 60 : Math.round((kcalLimit * 0.3) / 9))
  const hM = profile.heightCm / 100
  const bmi = round1(profile.currentWeightKg / (hM * hM))
  const bmiLabel = bmi < 18.5 ? '偏瘦' : bmi < 24 ? '标准' : bmi < 28 ? '超重' : '肥胖'
  const suggestedRange: [number, number] = [round1(18.5 * hM * hM), round1(23.9 * hM * hM)]
  return {
    kcalLimit,
    burnGoal,
    stepsGoal,
    waterGoalL,
    sleepGoalMin: 480,
    carbMax,
    proteinMax,
    fatMax,
    bmi,
    bmiLabel,
    suggestedRange,
    bmr: Math.round(bmr),
    tdee
  }
}

function buildInitialState(): OreaState {
  const chestEx: PlanExercise[] = [
    { exerciseId: '0025', name: '杠铃卧推', en: 'Barbell bench press', img: '/assets/ex-barbell.png', sets: 4, reps: 10, weightKg: 40, muscle: '胸大肌' },
    { exerciseId: '0308', name: '哑铃飞鸟', en: 'Dumbbell fly', img: '/assets/ex-dumbbell.png', sets: 4, reps: 12, weightKg: 12, muscle: '胸大肌' },
    { exerciseId: '0314', name: '上斜哑铃推举', en: 'Incline dumbbell press', img: '/assets/ex-pushup.png', sets: 4, reps: 10, weightKg: 16, muscle: '上胸' },
    { exerciseId: '0662', name: '俯卧撑', en: 'Push-up', img: '/assets/ex-pushup.png', sets: 3, reps: 15, weightKg: 0, muscle: '胸大肌' }
  ]
  const legEx: PlanExercise[] = [
    { exerciseId: '0043', name: '杠铃深蹲', en: 'Barbell full squat', img: '/assets/ex-barbell.png', sets: 4, reps: 8, weightKg: 60, muscle: '股四头肌' },
    { exerciseId: '0085', name: '罗马尼亚硬拉', en: 'Barbell romanian deadlift', img: '/assets/ex-barbell.png', sets: 4, reps: 10, weightKg: 50, muscle: '腘绳肌' },
    { exerciseId: '0585', name: '器械腿举', en: 'Sled 45° leg press', img: '/assets/ex-stretch.png', sets: 4, reps: 12, weightKg: 100, muscle: '股四头肌' },
    { exerciseId: '0417', name: '站姿提踵', en: 'Standing calf raise', img: '/assets/ex-rope.png', sets: 4, reps: 15, weightKg: 30, muscle: '小腿' }
  ]
  const backEx: PlanExercise[] = [
    { exerciseId: '0027', name: '杠铃划船', en: 'Barbell bent over row', img: '/assets/ex-barbell.png', sets: 4, reps: 10, weightKg: 20, muscle: '背部' },
    { exerciseId: '0150', name: '高位下拉', en: 'Cable bar lateral pulldown', img: '/assets/ex-stretch.png', sets: 4, reps: 12, weightKg: 35, muscle: '背阔肌' },
    { exerciseId: '0292', name: '单臂哑铃划船', en: 'Dumbbell one arm bent-over row', img: '/assets/ex-dumbbell.png', sets: 4, reps: 10, weightKg: 16, muscle: '背阔肌' },
    { exerciseId: '0203', name: '面拉', en: 'Cable rear delt row', img: '/assets/ex-rope.png', sets: 4, reps: 15, weightKg: 15, muscle: '三角肌后束' }
  ]
  const shoulderEx: PlanExercise[] = [
    { exerciseId: '0405', name: '哑铃肩上推举', en: 'Dumbbell seated shoulder press', img: '/assets/ex-dumbbell.png', sets: 4, reps: 10, weightKg: 14, muscle: '三角肌' },
    { exerciseId: '0334', name: '哑铃侧平举', en: 'Dumbbell lateral raise', img: '/assets/ex-dumbbell.png', sets: 4, reps: 15, weightKg: 8, muscle: '中束' },
    { exerciseId: '0201', name: '绳索下压', en: 'Cable pushdown', img: '/assets/ex-rope.png', sets: 3, reps: 15, weightKg: 20, muscle: '肱三头肌' }
  ]

  const mealsByDate: Record<string, MealGroup[]> = {
    '2026-09-14': [
      { mealType: '早餐', time: '07:20', items: [makeMealItem('希腊酸奶燕麦碗', 'food-yogurt', 250, 248, 34, 18, 4.5), makeMealItem('水煮蛋', 'food-sushi', 50, 54, 0.6, 6.5, 2.8)] },
      { mealType: '午餐', time: '12:30', items: [makeMealItem('鸡胸肉谷物沙拉', 'food-hero', 320, 341, 22, 46.5, 8.5), makeMealItem('照烧鸡便当', 'food-bento', 180, 251, 36, 14, 5.2)] },
      { mealType: '晚餐', time: '18:50', items: [makeMealItem('三文鱼藜麦碗', 'food-salmon', 300, 486, 48, 22, 22)] },
      { mealType: '加餐', time: '21:10', items: [makeMealItem('牛肉汉堡', 'food-burger', 180, 321, 34, 16, 13), makeMealItem('照烧鸡便当', 'food-bento', 90, 141, 23.4, 9, 2)] }
    ],
    '2026-09-15': [
      { mealType: '早餐', time: '07:35', items: [makeMealItem('希腊酸奶燕麦碗', 'food-yogurt', 250, 248, 34, 18, 4.5), makeMealItem('水煮蛋', 'food-sushi', 50, 54, 0.6, 6.5, 2.8)] },
      { mealType: '午餐', time: '12:10', items: [makeMealItem('鸡胸肉谷物沙拉', 'food-hero', 320, 341, 22, 46.5, 8.5), makeMealItem('照烧鸡便当', 'food-bento', 180, 230, 35, 16, 4.2)] },
      { mealType: '晚餐', time: '18:30', items: [makeMealItem('三文鱼藜麦碗', 'food-salmon', 300, 486, 48, 22, 22)] },
      { mealType: '加餐', time: '20:40', items: [makeMealItem('牛肉汉堡', 'food-burger', 180, 321, 34, 16, 11), makeMealItem('希腊酸奶', 'food-yogurt', 80, 80, 14.4, 5, 1)] }
    ],
    '2026-09-16': [
      { mealType: '早餐', time: '07:50', items: [makeMealItem('希腊酸奶燕麦碗', 'food-yogurt', 250, 248, 34, 18, 4.5), makeMealItem('水煮蛋', 'food-sushi', 50, 54, 0.6, 6.5, 2.8)] },
      { mealType: '午餐', time: '12:20', items: [makeMealItem('鸡胸肉谷物沙拉', 'food-hero', 320, 341, 22, 46.5, 8.5), makeMealItem('照烧鸡便当', 'food-bento', 180, 230, 35, 14, 4.2)] },
      { mealType: '晚餐', time: '19:05', items: [makeMealItem('三文鱼藜麦碗', 'food-salmon', 300, 486, 48, 20, 22)] },
      { mealType: '加餐', time: '21:00', items: [makeMealItem('希腊酸奶燕麦碗', 'food-yogurt', 250, 248, 34, 12, 6), makeMealItem('照烧鸡便当', 'food-bento', 90, 135, 22.4, 7, 4)] }
    ],
    '2026-09-17': [
      { mealType: '早餐', time: '07:10', items: [makeMealItem('希腊酸奶燕麦碗', 'food-yogurt', 250, 248, 34, 18, 4.5), makeMealItem('水煮蛋', 'food-sushi', 50, 54, 0.6, 6.5, 2.8)] },
      { mealType: '午餐', time: '12:05', items: [makeMealItem('鸡胸肉谷物沙拉', 'food-hero', 320, 341, 22, 36.5, 8.5), makeMealItem('照烧鸡便当', 'food-bento', 180, 230, 38, 12, 6.2)] },
      { mealType: '晚餐', time: '18:45', items: [makeMealItem('三文鱼藜麦碗', 'food-salmon', 300, 486, 52, 18, 22)] },
      { mealType: '加餐', time: '22:15', items: [makeMealItem('牛肉汉堡', 'food-burger', 180, 321, 34, 12, 13), makeMealItem('照烧鸡便当', 'food-bento', 90, 216, 29.4, 9, 5)] }
    ],
    '2026-09-18': [
      { mealType: '早餐', time: '07:40', items: [makeMealItem('希腊酸奶燕麦碗', 'food-yogurt', 250, 248, 32, 16, 4.5), makeMealItem('水煮蛋', 'food-sushi', 50, 54, 0.6, 6.5, 2.8)] },
      {
        mealType: '午餐',
        time: '12:15',
        items: [
          makeMealItem('鸡胸肉谷物沙拉', 'food-hero', 320, 341, 22, 46.5, 8.5, { anchor: [52, 42] }),
          makeMealItem('照烧鸡便当', 'food-bento', 180, 230, 39.4, 13, 5.2)
        ]
      },
      { mealType: '晚餐', time: '18:40', items: [makeMealItem('三文鱼藜麦碗', 'food-salmon', 300, 486, 56, 16, 21)] },
      { mealType: '加餐', time: '21:30', items: [makeMealItem('牛肉汉堡', 'food-burger', 180, 321, 36, 10, 14)] }
    ]
  }

  // Seed early September days for interactive MealsCalendar
  for (let d = 1; d <= 13; d++) {
    const key = `2026-09-${String(d).padStart(2, '0')}`
    mealsByDate[key] = [
      { mealType: '早餐', time: '07:45', items: [makeMealItem('希腊酸奶燕麦碗', 'food-yogurt', 250, 248, 34, 18, 4.5)] },
      { mealType: '午餐', time: '12:20', items: [makeMealItem('鸡胸肉谷物沙拉', 'food-hero', 320, 341, 22, 46.5, 8.5), makeMealItem('照烧鸡便当', 'food-bento', 200, 260, 38, 16, 5)] },
      ...(d % 3 !== 0 ? [{ mealType: '晚餐' as MealType, time: '18:50', items: [makeMealItem('三文鱼藜麦碗', 'food-salmon', 300, 486, 48, 22, 22)] }] : []),
      ...(d % 4 === 0 ? [{ mealType: '加餐' as MealType, time: '21:00', items: [makeMealItem('牛肉汉堡', 'food-burger', 160, 295, 31, 14, 12)] }] : [])
    ]
  }

  return {
    selectedDate: TODAY_DATE,
    profile: {
      name: 'YS',
      avatarText: 'YS',
      gender: 'female',
      age: 26,
      heightCm: 175,
      initialWeightKg: 72.0,
      currentWeightKg: 68.4,
      goalWeightKg: 65.0,
      activityLevel: 'light',
      unit: 'metric',
      theme: 'system',
      appIcon: 'default',
      healthConnectSynced: true,
      cloudSyncEnabled: true,
      notificationsEnabled: true,
      reminderTimes: ['08:00', '12:30', '18:30', '20:00'],
      joinedDays: 12
    },
    mealsByDate,
    mealTemplates: [
      {
        id: 'tpl-breakfast',
        name: '高蛋白快手早餐',
        mealType: '早餐',
        kcal: 302,
        img: '/assets/food-yogurt.png',
        items: [
          { name: '希腊酸奶燕麦碗', img: '/assets/food-yogurt.png', portion_g: 250, kcal: 248, carb: 32, protein: 16, fat: 4.5, per100: { kcal: 99.2, carb: 12.8, protein: 6.4, fat: 1.8 }, matched: true },
          { name: '水煮蛋', img: '/assets/food-sushi.png', portion_g: 50, kcal: 54, carb: 0.6, protein: 6.5, fat: 2.8, per100: { kcal: 108, carb: 1.2, protein: 13, fat: 5.6 }, matched: true }
        ]
      },
      {
        id: 'tpl-salad',
        name: '减脂鸡胸谷物碗',
        mealType: '午餐',
        kcal: 341,
        img: '/assets/food-hero.png',
        items: [
          { name: '鸡胸肉谷物沙拉', img: '/assets/food-hero.png', portion_g: 320, kcal: 341, carb: 22, protein: 46.5, fat: 8.5, per100: { kcal: 106.6, carb: 6.9, protein: 14.5, fat: 2.7 }, matched: true }
        ]
      },
      {
        id: 'tpl-salmon',
        name: '训练日三文鱼晚餐',
        mealType: '晚餐',
        kcal: 486,
        img: '/assets/food-salmon.png',
        items: [
          { name: '三文鱼藜麦碗', img: '/assets/food-salmon.png', portion_g: 300, kcal: 486, carb: 48, protein: 22, fat: 22, per100: { kcal: 162, carb: 16, protein: 7.3, fat: 7.3 }, matched: true }
        ]
      }
    ],
    pendingScan: null,
    plan: {
      id: 'plan-3split',
      name: '三分化训练',
      mode: 'fixed',
      defaultRestSec: 90,
      note: '每周 4 练，推拉腿 + 肩臂强化，控制组间休息 90 秒。',
      weekNumber: 3,
      totalWeeks: 8,
      completedSessions: 9,
      totalSessions: 32,
      days: [
        { dayIndex: 0, weekday: '一', enabled: true, title: '胸部训练日', level: '中级', estimatedMin: 60, exercises: chestEx },
        { dayIndex: 1, weekday: '二', enabled: false, title: '休息日', level: '恢复', estimatedMin: 0, exercises: [] },
        { dayIndex: 2, weekday: '三', enabled: true, title: '腿部训练日', level: '中级', estimatedMin: 70, exercises: legEx },
        { dayIndex: 3, weekday: '四', enabled: false, title: '休息日', level: '恢复', estimatedMin: 0, exercises: [] },
        { dayIndex: 4, weekday: '五', enabled: true, title: '背部训练日', level: '中级', estimatedMin: 65, exercises: backEx },
        { dayIndex: 5, weekday: '六', enabled: true, title: '肩臂训练日', level: '中级', estimatedMin: 45, exercises: shoulderEx },
        { dayIndex: 6, weekday: '日', enabled: false, title: '休息日', level: '恢复', estimatedMin: 0, exercises: [] }
      ]
    },
    activeSession: null,
    workoutLogs: [
      { id: 'wl-1', date: '2026-09-14', weekdayLabel: '周一', title: '胸部训练日', kind: 'strength', durationMin: 48, completedSets: 15, totalVolumeKg: 3180, kcal: 420, intensity: 3, exerciseIds: ['0025', '0308', '0314', '0662'] },
      { id: 'wl-2', date: '2026-09-16', weekdayLabel: '周三', title: '腿部训练日', kind: 'strength', durationMin: 56, completedSets: 16, totalVolumeKg: 4260, kcal: 512, intensity: 4, exerciseIds: ['0043', '0085', '0585', '0417'] },
      { id: 'wl-3', date: '2026-09-17', weekdayLabel: '周四', title: '室外步行', kind: 'walk', durationMin: 24, completedSets: 1, totalVolumeKg: 0, distanceKm: 2.73, kcal: 136, intensity: 2 },
      { id: 'wl-4', date: '2026-09-18', weekdayLabel: '周五', title: '室外步行', kind: 'walk', durationMin: 24, completedSets: 1, totalVolumeKg: 0, distanceKm: 2.73, kcal: 136, intensity: 2 },
      { id: 'wl-5', date: '2026-09-18', weekdayLabel: '周五', title: '传统力量训练', kind: 'strength', durationMin: 52, completedSets: 16, totalVolumeKg: 3240, kcal: 486, intensity: 3, exerciseIds: ['0027', '0150', '0292', '0203'] }
    ],
    personalRecords: {
      '0027': { weightKg: 20, reps: 10, date: '2026-09-17' },
      '0025': { weightKg: 45, reps: 8, date: '2026-09-14' },
      '0043': { weightKg: 65, reps: 8, date: '2026-09-16' },
      '0150': { weightKg: 40, reps: 12, date: '2026-09-17' }
    },
    favoriteExercises: ['0027', '0025', '0043', '0150'],
    metricsByDate: {
      '2026-09-14': { steps: 9120, waterMl: 1800, sleepMin: 425, weightKg: 68.6, extraBurnKcal: 640 },
      '2026-09-15': { steps: 7430, waterMl: 1600, sleepMin: 442, weightKg: 68.6, extraBurnKcal: 705 },
      '2026-09-16': { steps: 8760, waterMl: 2000, sleepMin: 418, weightKg: 68.5, extraBurnKcal: 610 },
      '2026-09-17': { steps: 11204, waterMl: 2100, sleepMin: 408, weightKg: 68.4, extraBurnKcal: 585 },
      '2026-09-18': { steps: 6842, waterMl: 1400, sleepMin: 432, weightKg: 68.4, extraBurnKcal: 720 },
      '2026-09-19': { steps: 0, waterMl: 0, sleepMin: 0, weightKg: 68.4, extraBurnKcal: 0 },
      '2026-09-20': { steps: 0, waterMl: 0, sleepMin: 0, weightKg: 68.4, extraBurnKcal: 0 }
    },
    pickerContext: null
  }
}

const STORAGE_KEY = 'orea_app_state_v2'
const API_BASE_STORAGE_KEY = 'orea_api_base_v1'
const BUILD_DB_API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? ''
const DB_USER_ID = 'default'

function getDbApiBase(): string {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(API_BASE_STORAGE_KEY)?.trim()
    if (saved) return saved.replace(/\/$/, '')
  }
  return BUILD_DB_API_BASE
}

let dbSyncTimer: number | null = null
let isHydratingFromDb = false

async function pushStateToFastApi(snapshot: OreaState) {
  if (typeof window === 'undefined' || !snapshot.profile.cloudSyncEnabled) return
  try {
    await fetch(`${getDbApiBase()}/api/state`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ userId: DB_USER_ID, state: snapshot }),
      signal: AbortSignal.timeout(5000)
    })
  } catch {
    // Offline or FastAPI not running yet -> keep local cache seamlessly
  }
}

function scheduleDbSync() {
  if (typeof window === 'undefined' || isHydratingFromDb || !state.profile.cloudSyncEnabled) return
  if (dbSyncTimer !== null) window.clearTimeout(dbSyncTimer)
  dbSyncTimer = window.setTimeout(() => {
    dbSyncTimer = null
    void pushStateToFastApi(state)
  }, 500)
}

export async function hydrateFromDatabase(): Promise<boolean> {
  if (typeof window === 'undefined') return false
  try {
    const res = await fetch(`${getDbApiBase()}/api/state?userId=${encodeURIComponent(DB_USER_ID)}`, {
      headers: { ...getAuthHeaders() },
      signal: AbortSignal.timeout(2500)
    })
    if (!res.ok) return false
    const data = (await res.json()) as { ok?: boolean; exists?: boolean; state?: Partial<OreaState> }
    if (data.ok && data.exists && data.state) {
      const base = buildInitialState()
      isHydratingFromDb = true
      state = {
        ...base,
        ...data.state,
        profile: { ...base.profile, ...(data.state.profile ?? {}) },
        plan: { ...base.plan, ...(data.state.plan ?? {}) }
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
      } catch {
        // ignore quota errors
      }
      listeners.forEach((fn) => fn())
      isHydratingFromDb = false
      return true
    }
    if (data.ok && !data.exists) {
      void pushStateToFastApi(state)
      return true
    }
  } catch {
    // FastAPI server unreachable -> continue with localStorage
  } finally {
    isHydratingFromDb = false
  }
  return false
}

function loadPersistedState(): OreaState {
  const base = buildInitialState()
  if (typeof window === 'undefined') return base
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return base
    const parsed = JSON.parse(raw) as Partial<OreaState>
    return {
      ...base,
      ...parsed,
      profile: { ...base.profile, ...(parsed.profile ?? {}) },
      plan: { ...base.plan, ...(parsed.plan ?? {}) }
    }
  } catch {
    return base
  }
}

let state: OreaState = loadPersistedState()
const listeners = new Set<() => void>()

if (typeof window !== 'undefined') {
  void hydrateFromDatabase()
}

function emit() {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // ignore quota errors on oversized photos
    }
  }
  listeners.forEach((fn) => fn())
  scheduleDbSync()
}

export function getState(): OreaState {
  return state
}

export function setState(updater: (prev: OreaState) => OreaState) {
  state = updater(state)
  emit()
}

export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useOreaStore(): OreaState
export function useOreaStore<T>(selector: (s: OreaState) => T): T
export function useOreaStore<T>(selector?: (s: OreaState) => T): T | OreaState {
  const snap = useSyncExternalStore(subscribe, getState, getState)
  return selector ? selector(snap) : snap
}

const nowTimeStr = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export const oreaActions = {
  setSelectedDate(date: string) {
    setState((s) => ({ ...s, selectedDate: date }))
  },

  updateProfile(patch: Partial<UserProfile>) {
    setState((s) => ({ ...s, profile: { ...s.profile, ...patch } }))
  },

  setPendingScan(scan: PendingScan | null) {
    setState((s) => ({ ...s, pendingScan: scan }))
  },

  addMealRecord(opts: {
    date: string
    mealType: MealType
    time?: string
    items: MealItem[]
    dish?: string
    photoUrl?: string
    gcsUri?: string
    tintColor?: string
    note?: string
    plogStyle?: PlogStyle
    plogTags?: string[]
    roast?: MealRoast
  }) {
    setState((s) => {
      const dayGroups = [...(s.mealsByDate[opts.date] ?? [])]
      const idx = dayGroups.findIndex((g) => g.mealType === opts.mealType)
      const normalizedItems = opts.items.map((it) => ({
        ...it,
        id: it.id || uid(),
        img:
          it.img && (it.img.startsWith('data:') || it.img.startsWith('/') || it.img.startsWith('http'))
            ? it.img
            : opts.photoUrl || '/assets/food-hero.png'
      }))
      if (idx >= 0) {
        const cur = dayGroups[idx]
        dayGroups[idx] = {
          ...cur,
          time: opts.time ?? cur.time,
          dish: opts.dish ?? cur.dish,
          photoUrl: opts.photoUrl ?? cur.photoUrl,
          gcsUri: opts.gcsUri ?? cur.gcsUri,
          tintColor: opts.tintColor ?? cur.tintColor,
          note: opts.note || cur.note,
          plogStyle: opts.plogStyle ?? cur.plogStyle,
          plogTags: opts.plogTags ?? cur.plogTags,
          roast: opts.roast ?? cur.roast,
          items: [...cur.items, ...normalizedItems]
        }
      } else {
        dayGroups.push({
          mealType: opts.mealType,
          time: opts.time || nowTimeStr(),
          dish: opts.dish,
          photoUrl: opts.photoUrl,
          gcsUri: opts.gcsUri,
          tintColor: opts.tintColor,
          note: opts.note,
          plogStyle: opts.plogStyle,
          plogTags: opts.plogTags,
          roast: opts.roast,
          items: normalizedItems
        })
      }
      const order = MEAL_TYPES
      dayGroups.sort((a, b) => order.indexOf(a.mealType) - order.indexOf(b.mealType))
      return {
        ...s,
        mealsByDate: { ...s.mealsByDate, [opts.date]: dayGroups },
        pendingScan: null
      }
    })
  },

  updateMealGroupTime(date: string, mealType: MealType, time: string) {
    setState((s) => {
      const groups = (s.mealsByDate[date] ?? []).map((g) =>
        g.mealType !== mealType ? g : { ...g, time }
      )
      return { ...s, mealsByDate: { ...s.mealsByDate, [date]: groups } }
    })
  },

  updateMealItemPortion(date: string, mealType: MealType, itemId: string, grams: number) {
    setState((s) => {
      const groups = (s.mealsByDate[date] ?? []).map((g) =>
        g.mealType !== mealType
          ? g
          : { ...g, items: g.items.map((it) => (it.id === itemId ? recalcItemForGrams(it, grams) : it)) }
      )
      return { ...s, mealsByDate: { ...s.mealsByDate, [date]: groups } }
    })
  },

  replaceMealItemFood(date: string, mealType: MealType, itemId: string, food: FoodNutrient, grams?: number) {
    setState((s) => {
      const groups = (s.mealsByDate[date] ?? []).map((g) =>
        g.mealType !== mealType
          ? g
          : {
              ...g,
              items: g.items.map((it) => {
                if (it.id !== itemId) return it
                const p = grams ?? it.portion_g
                const k = p / 100
                return {
                  ...it,
                  foodId: food.id,
                  name: food.name,
                  matched: true,
                  portion_g: p,
                  per100: { kcal: food.kcal, carb: food.carb, protein: food.protein, fat: food.fat },
                  kcal: Math.round(food.kcal * k),
                  carb: round1(food.carb * k),
                  protein: round1(food.protein * k),
                  fat: round1(food.fat * k)
                }
              })
            }
      )
      return { ...s, mealsByDate: { ...s.mealsByDate, [date]: groups } }
    })
  },

  removeMealItem(date: string, mealType: MealType, itemId: string) {
    setState((s) => {
      const groups = (s.mealsByDate[date] ?? [])
        .map((g) => (g.mealType !== mealType ? g : { ...g, items: g.items.filter((it) => it.id !== itemId) }))
        .filter((g) => g.items.length > 0)
      return { ...s, mealsByDate: { ...s.mealsByDate, [date]: groups } }
    })
  },

  applyMealTemplate(date: string, templateId: string) {
    const tpl = state.mealTemplates.find((t) => t.id === templateId)
    if (!tpl) return
    oreaActions.addMealRecord({
      date,
      mealType: tpl.mealType,
      photoUrl: tpl.img,
      items: tpl.items.map((it) => ({ ...it, id: uid() }))
    })
  },

  setCalendarCover(date: string, imgUrl: string) {
    setState((s) => ({
      ...s,
      calendarCoverByDate: { ...(s.calendarCoverByDate ?? {}), [date]: imgUrl }
    }))
  },

  addFuturePlanDish(weekday: string, dish: Omit<FuturePlanDish, 'id'>) {
    setState((s) => {
      const prev = s.futureMealPlan ?? {}
      const list = prev[weekday] ?? []
      return {
        ...s,
        futureMealPlan: {
          ...prev,
          [weekday]: [...list, { ...dish, id: `fp-${uid()}` }]
        }
      }
    })
  },

  removeFuturePlanDish(weekday: string, id: string) {
    setState((s) => {
      const prev = s.futureMealPlan ?? {}
      return {
        ...s,
        futureMealPlan: {
          ...prev,
          [weekday]: (prev[weekday] ?? []).filter((d) => d.id !== id)
        }
      }
    })
  },

  saveMealTemplate(name: string, mealType: MealType, items: MealItem[]) {
    const sum = summarizeMealItems(items)
    setState((s) => ({
      ...s,
      mealTemplates: [
        ...s.mealTemplates,
        {
          id: `tpl-${uid()}`,
          name,
          mealType,
          kcal: sum.kcal,
          img: items[0]?.img ?? '/assets/food-hero.png',
          items: items.map(({ id: _id, ...rest }) => rest)
        }
      ]
    }))
  },

  addWater(date: string, deltaMl = 250) {
    setState((s) => {
      const prev = s.metricsByDate[date] ?? {
        steps: 0,
        waterMl: 0,
        sleepMin: 0,
        weightKg: s.profile.currentWeightKg,
        extraBurnKcal: 0
      }
      return {
        ...s,
        metricsByDate: {
          ...s.metricsByDate,
          [date]: { ...prev, waterMl: Math.max(0, prev.waterMl + deltaMl) }
        }
      }
    })
  },

  logWeight(date: string, weightKg: number) {
    const w = round1(Math.max(30, Math.min(250, weightKg)))
    setState((s) => {
      const prev = s.metricsByDate[date] ?? {
        steps: 0,
        waterMl: 0,
        sleepMin: 0,
        weightKg: w,
        extraBurnKcal: 0
      }
      return {
        ...s,
        profile: { ...s.profile, currentWeightKg: w },
        metricsByDate: { ...s.metricsByDate, [date]: { ...prev, weightKg: w } }
      }
    })
  },

  updateDailyMetric(date: string, patch: Partial<DailyMetric>) {
    setState((s) => {
      const prev = s.metricsByDate[date] ?? {
        steps: 0,
        waterMl: 0,
        sleepMin: 0,
        weightKg: s.profile.currentWeightKg,
        extraBurnKcal: 0
      }
      return {
        ...s,
        metricsByDate: { ...s.metricsByDate, [date]: { ...prev, ...patch } }
      }
    })
  },

  startSession(opts?: { dayIndex?: number; singleExercise?: PlanExercise; date?: string }) {
    setState((s) => {
      const dIdx = opts?.dayIndex ?? 4
      const planDay = s.plan.days[dIdx] ?? s.plan.days[4]
      const rawList = opts?.singleExercise
        ? [opts.singleExercise]
        : planDay.exercises.length > 0
          ? planDay.exercises
          : s.plan.days.find((d) => d.exercises.length > 0)?.exercises ?? []
      const exercises: ActiveSessionExercise[] = rawList.map((ex) => ({
        ...ex,
        completedSets: []
      }))
      const first = exercises[0]
      return {
        ...s,
        activeSession: {
          date: opts?.date ?? s.selectedDate,
          title: opts?.singleExercise ? `${opts.singleExercise.name} 专项` : planDay.title,
          exerciseIdx: 0,
          exercises,
          currentWeightKg: first?.weightKg ?? 20,
          currentReps: first?.reps ?? 10,
          startedAt: Date.now(),
          elapsedSec: 0,
          setElapsedSec: 0,
          paused: false,
          followAlong: true,
          restSecLeft: s.plan.defaultRestSec,
          restTotalSec: s.plan.defaultRestSec,
          intensity: 3
        }
      }
    })
  },

  tickSessionTimer() {
    setState((s) => {
      if (!s.activeSession || s.activeSession.paused) return s
      return {
        ...s,
        activeSession: {
          ...s.activeSession,
          elapsedSec: s.activeSession.elapsedSec + 1,
          setElapsedSec: s.activeSession.setElapsedSec + 1
        }
      }
    })
  },

  tickRestTimer(): boolean {
    let finished = false
    setState((s) => {
      if (!s.activeSession) return s
      const next = Math.max(0, s.activeSession.restSecLeft - 1)
      if (s.activeSession.restSecLeft > 0 && next === 0) finished = true
      return {
        ...s,
        activeSession: { ...s.activeSession, restSecLeft: next }
      }
    })
    return finished
  },

  adjustSessionParams(deltaWeight: number, deltaReps: number) {
    setState((s) => {
      if (!s.activeSession) return s
      return {
        ...s,
        activeSession: {
          ...s.activeSession,
          currentWeightKg: Math.max(0, round1(s.activeSession.currentWeightKg + deltaWeight)),
          currentReps: Math.max(1, s.activeSession.currentReps + deltaReps)
        }
      }
    })
  },

  adjustRestSec(delta: number) {
    setState((s) => {
      if (!s.activeSession) return s
      const next = Math.max(5, s.activeSession.restSecLeft + delta)
      return {
        ...s,
        activeSession: {
          ...s.activeSession,
          restSecLeft: next,
          restTotalSec: Math.max(s.activeSession.restTotalSec, next)
        }
      }
    })
  },

  toggleSessionPause() {
    setState((s) =>
      s.activeSession ? { ...s, activeSession: { ...s.activeSession, paused: !s.activeSession.paused } } : s
    )
  },

  toggleFollowAlong() {
    setState((s) =>
      s.activeSession ? { ...s, activeSession: { ...s.activeSession, followAlong: !s.activeSession.followAlong } } : s
    )
  },

  completeCurrentSet(): { allDone: boolean } {
    let allDone = false
    setState((s) => {
      const sess = s.activeSession
      if (!sess) return s
      const exs = sess.exercises.map((ex, i) =>
        i !== sess.exerciseIdx
          ? ex
          : {
              ...ex,
              completedSets: [
                ...ex.completedSets,
                {
                  weightKg: sess.currentWeightKg,
                  reps: sess.currentReps,
                  durationSec: Math.max(15, sess.setElapsedSec)
                }
              ]
            }
      )
      const curEx = exs[sess.exerciseIdx]
      let nextIdx = sess.exerciseIdx
      if (curEx && curEx.completedSets.length >= curEx.sets) {
        if (sess.exerciseIdx + 1 < exs.length) {
          nextIdx = sess.exerciseIdx + 1
        } else {
          allDone = true
        }
      }
      const nextEx = exs[nextIdx]
      return {
        ...s,
        activeSession: {
          ...sess,
          exercises: exs,
          exerciseIdx: nextIdx,
          currentWeightKg: nextIdx !== sess.exerciseIdx ? nextEx.weightKg : sess.currentWeightKg,
          currentReps: nextIdx !== sess.exerciseIdx ? nextEx.reps : sess.currentReps,
          setElapsedSec: 0,
          restSecLeft: s.plan.defaultRestSec,
          restTotalSec: s.plan.defaultRestSec
        }
      }
    })
    return { allDone }
  },

  setSessionIntensity(intensity: 1 | 2 | 3 | 4 | 5) {
    setState((s) => (s.activeSession ? { ...s, activeSession: { ...s.activeSession, intensity } } : s))
  },

  saveFinishedSession() {
    setState((s) => {
      const sess = s.activeSession
      if (!sess) return s
      const allSets = sess.exercises.flatMap((e) => e.completedSets)
      const completedSets = Math.max(1, allSets.length)
      const totalVolumeKg = Math.round(
        allSets.reduce((sum, st) => sum + (st.weightKg > 0 ? st.weightKg : 25) * st.reps, 0)
      )
      const durationSec = Math.max(120, sess.elapsedSec)
      const durationMin = Math.max(1, Math.round(durationSec / 60))
      const kcal = Math.max(60, Math.round(durationMin * (6.5 + sess.intensity * 1.1)))
      const dayEntry = BASE_WEEK_DATES.find((d) => d.date === sess.date)
      const newLog: WorkoutLog = {
        id: `wl-${uid()}`,
        date: sess.date,
        weekdayLabel: dayEntry ? `周${dayEntry.w}` : '今天',
        title: sess.title,
        kind: 'strength',
        durationMin,
        durationSec,
        completedSets,
        totalVolumeKg,
        kcal,
        intensity: sess.intensity,
        exerciseIds: sess.exercises.map((e) => e.exerciseId)
      }
      const prs = { ...s.personalRecords }
      for (const ex of sess.exercises) {
        for (const st of ex.completedSets) {
          const curPr = prs[ex.exerciseId]
          if (!curPr || st.weightKg > curPr.weightKg || (st.weightKg === curPr.weightKg && st.reps > curPr.reps)) {
            prs[ex.exerciseId] = { weightKg: st.weightKg, reps: st.reps, date: sess.date }
          }
        }
      }
      const prevMetric = s.metricsByDate[sess.date] ?? {
        steps: 6842,
        waterMl: 1400,
        sleepMin: 432,
        weightKg: s.profile.currentWeightKg,
        extraBurnKcal: 0
      }
      return {
        ...s,
        workoutLogs: [newLog, ...s.workoutLogs],
        personalRecords: prs,
        plan: {
          ...s.plan,
          completedSessions: Math.min(s.plan.totalSessions, s.plan.completedSessions + 1)
        },
        metricsByDate: {
          ...s.metricsByDate,
          [sess.date]: { ...prevMetric, extraBurnKcal: prevMetric.extraBurnKcal + kcal }
        },
        activeSession: null
      }
    })
  },

  abandonSession() {
    setState((s) => ({ ...s, activeSession: null }))
  },

  savePlan(plan: WorkoutPlan) {
    setState((s) => ({ ...s, plan }))
  },

  setPickerContext(ctx: OreaState['pickerContext']) {
    setState((s) => ({ ...s, pickerContext: ctx }))
  },

  pickExerciseForContext(ex: PlanExercise) {
    setState((s) => {
      const ctx = s.pickerContext
      if (!ctx) return s
      if ((ctx.source === 'plan-editor' || ctx.source === 'workout') && typeof ctx.dayIndex === 'number') {
        const days = s.plan.days.map((d) => {
          if (d.dayIndex !== ctx.dayIndex) return d
          const nextList = [...d.exercises]
          if (typeof ctx.replaceIdx === 'number' && nextList[ctx.replaceIdx]) {
            nextList[ctx.replaceIdx] = ex
          } else {
            nextList.push(ex)
          }
          return {
            ...d,
            enabled: true,
            title: d.enabled ? d.title : `${ex.muscle || '综合'}训练日`,
            estimatedMin: Math.max(30, nextList.length * 15),
            exercises: nextList
          }
        })
        return { ...s, plan: { ...s.plan, days }, pickerContext: null }
      }
      if (ctx.source === 'session' && s.activeSession) {
        const list = [...s.activeSession.exercises]
        list[s.activeSession.exerciseIdx] = { ...ex, completedSets: [] }
        return {
          ...s,
          activeSession: {
            ...s.activeSession,
            exercises: list,
            currentWeightKg: ex.weightKg,
            currentReps: ex.reps
          },
          pickerContext: null
        }
      }
      return { ...s, pickerContext: null }
    })
  },

  pickExercisesBatchForContext(items: PlanExercise[]) {
    if (items.length === 0) return
    setState((s) => {
      const ctx = s.pickerContext
      if (!ctx) return s
      if ((ctx.source === 'plan-editor' || ctx.source === 'workout') && typeof ctx.dayIndex === 'number') {
        const days = s.plan.days.map((d) => {
          if (d.dayIndex !== ctx.dayIndex) return d
          const nextList = [...d.exercises]
          if (typeof ctx.replaceIdx === 'number' && nextList[ctx.replaceIdx]) {
            nextList.splice(ctx.replaceIdx, 1, ...items)
          } else {
            nextList.push(...items)
          }
          return {
            ...d,
            enabled: true,
            title: d.enabled ? d.title : `${items[0].muscle || '综合'}训练日`,
            estimatedMin: Math.max(30, nextList.length * 15),
            exercises: nextList
          }
        })
        return { ...s, plan: { ...s.plan, days }, pickerContext: null }
      }
      if (ctx.source === 'session' && s.activeSession) {
        const list = [...s.activeSession.exercises]
        const mapped = items.map((ex) => ({ ...ex, completedSets: [] }))
        list.splice(s.activeSession.exerciseIdx, 1, ...mapped)
        return {
          ...s,
          activeSession: {
            ...s.activeSession,
            exercises: list,
            currentWeightKg: items[0].weightKg,
            currentReps: items[0].reps
          },
          pickerContext: null
        }
      }
      return { ...s, pickerContext: null }
    })
  },

  toggleFavoriteExercise(exerciseId: string) {
    setState((s) => {
      const exists = s.favoriteExercises.includes(exerciseId)
      return {
        ...s,
        favoriteExercises: exists
          ? s.favoriteExercises.filter((id) => id !== exerciseId)
          : [...s.favoriteExercises, exerciseId]
      }
    })
  },

  exportSharePlanCode(): string {
    const payload = {
      v: 1,
      n: state.plan.name,
      m: state.plan.mode,
      r: state.plan.defaultRestSec,
      d: state.plan.days.map((d) => ({
        i: d.dayIndex,
        e: d.enabled ? 1 : 0,
        t: d.title,
        x: d.exercises.map((x) => [x.exerciseId, x.name, x.sets, x.reps, x.weightKg, x.muscle])
      }))
    }
    return 'OREA-' + btoa(encodeURIComponent(JSON.stringify(payload)))
  },

  importSharePlanCode(code: string): boolean {
    try {
      const clean = code.trim().replace(/^OREA-/i, '')
      const parsed = JSON.parse(decodeURIComponent(atob(clean)))
      if (!parsed || !Array.isArray(parsed.d)) return false
      setState((s) => ({
        ...s,
        plan: {
          ...s.plan,
          name: parsed.n || '导入训练计划',
          mode: parsed.m === 'cycle' ? 'cycle' : 'fixed',
          defaultRestSec: Number(parsed.r) || 90,
          days: s.plan.days.map((orig, idx) => {
            const hit = parsed.d.find((x: { i: number }) => x.i === idx)
            if (!hit) return orig
            const exercises: PlanExercise[] = (hit.x ?? []).map(
              (arr: [string, string, number, number, number, string]) => ({
                exerciseId: arr[0] || '0027',
                name: arr[1] || '训练动作',
                img: '/assets/ex-dumbbell.png',
                sets: Number(arr[2]) || 4,
                reps: Number(arr[3]) || 10,
                weightKg: Number(arr[4]) || 20,
                muscle: arr[5] || '综合'
              })
            )
            return {
              ...orig,
              enabled: Boolean(hit.e),
              title: hit.t || (hit.e ? '自定义训练日' : '休息日'),
              estimatedMin: hit.e ? Math.max(30, exercises.length * 15) : 0,
              exercises
            }
          })
        }
      }))
      return true
    } catch {
      return false
    }
  },

  exportFullBackupJson(): string {
    return JSON.stringify({ exportedAt: new Date().toISOString(), app: 'Orea', version: '2.0', state }, null, 2)
  },

  resetAllData() {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(STORAGE_KEY)
    }
    state = buildInitialState()
    emit()
  }
}
