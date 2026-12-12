/**
 * 目标计算与训练计划生成。
 *
 * 热量：Mifflin-St Jeor 基础代谢 × 活动系数 ± 目标速度（1kg 脂肪 ≈ 7700 kcal）。
 * 宏量：蛋白质按体重给（减脂 1.8 / 增肌 1.6 / 维持 1.2 g/kg），脂肪占 25%，
 *       碳水吃剩下的部分 —— 这是健身圈最常用的一套分配，也方便事后调。
 *
 * 训练计划：按每周天数选分化模板，再从动作库里按目标部位取动作（纯函数，动作库由调用方传入）。
 */

export type Gender = 'male' | 'female' | 'other';
export type ActivityLevel = 'inactive' | 'light' | 'moderate' | 'active' | 'very_active';
export type GoalType = 'lose' | 'gain' | 'maintain' | 'build_muscle';

export const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  inactive: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9
};

export const ACTIVITY_LABEL: Record<ActivityLevel, string> = {
  inactive: '基本不活跃',
  light: '轻度活跃',
  moderate: '中度活跃',
  active: '高度活跃',
  very_active: '非常活跃'
};

export const GOAL_LABEL: Record<GoalType, string> = {
  lose: '减脂',
  gain: '增重',
  maintain: '维持',
  build_muscle: '增肌'
};

export type Profile = {
  gender: Gender;
  age: number;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  goalType: GoalType;
  /** 每周变化公斤数（减脂/增重才有意义），默认 0.5 */
  speedKgWeek?: number;
};

export type Targets = {
  bmr: number;
  tdee: number;
  calorieGoal: number;
  proteinG: number;
  fatG: number;
  carbG: number;
  clamped: boolean;
  notes: string[];
};

export function ageFromBirthday(birthday: string, today = new Date()): number {
  const b = new Date(birthday);
  if (Number.isNaN(b.getTime())) return 30;
  let age = today.getFullYear() - b.getFullYear();
  const m = today.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < b.getDate())) age -= 1;
  return Math.max(10, age);
}

/** Mifflin-St Jeor */
export function basalMetabolicRate(p: Pick<Profile, 'gender' | 'age' | 'heightCm' | 'weightKg'>): number {
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  if (p.gender === 'male') return base + 5;
  if (p.gender === 'female') return base - 161;
  return base - 78; // other：取男女中值
}

export function computeTargets(p: Profile): Targets {
  const bmr = basalMetabolicRate(p);
  const tdee = bmr * ACTIVITY_FACTOR[p.activityLevel];
  const speed = p.speedKgWeek ?? 0.5;
  const dailyDelta = (speed * 7700) / 7;
  const notes: string[] = [];

  let raw = tdee;
  if (p.goalType === 'lose') raw = tdee - dailyDelta;
  else if (p.goalType === 'gain') raw = tdee + dailyDelta;
  else if (p.goalType === 'build_muscle') raw = tdee + dailyDelta * 0.6;
  else raw = tdee;

  let calorieGoal = Math.round(raw);
  let clamped = false;
  if (calorieGoal < 1200) {
    calorieGoal = 1200;
    clamped = true;
    notes.push('目标热量低于 1200 kcal，已抬到安全下限（健康指南建议不要长期低于此值）');
  }
  if (calorieGoal > 4500) {
    calorieGoal = 4500;
    clamped = true;
    notes.push('目标热量高于 4500 kcal，已压到上限');
  }

  const proteinPerKg = p.goalType === 'lose' ? 1.8 : p.goalType === 'build_muscle' ? 1.6 : 1.2;
  const proteinG = Math.round(p.weightKg * proteinPerKg);
  const fatG = Math.round((calorieGoal * 0.25) / 9);
  const carbG = Math.max(0, Math.round((calorieGoal - proteinG * 4 - fatG * 9) / 4));

  if (carbG < 50) notes.push('碳水低于 50g，建议降低减重速度或提高目标热量');

  return {
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    calorieGoal,
    proteinG,
    fatG,
    carbG,
    clamped,
    notes
  };
}

// ---------------------------------------------------------------- 训练计划

export type ExerciseRow = {
  id: number;
  name_zh: string;
  name_en?: string | null;
  difficulty: string | null;
  training_type: string | null;
  body_parts: string | null;
  equipment: string | null;
};

export type PlanExercise = {
  exerciseId: number;
  name: string;
  sets: number;
  reps: string;
  restSec: number;
  equipment: string | null;
};

export type PlanDay = {
  dayIndex: number;
  kind: 'train' | 'rest';
  title: string;
  focus: string[];
  exercises: PlanExercise[];
  estimatedMinutes: number;
};

export type GeneratedPlan = {
  name: string;
  cycleType: 'weekly';
  goal: GoalType;
  days: PlanDay[];
  notes: string[];
};

const SPLITS: Record<number, Array<{ title: string; focus: string[] }>> = {
  2: [
    { title: '全身 A', focus: ['bp_chest', 'bp_back', 'bp_legs', 'bp_abs'] },
    { title: '全身 B', focus: ['bp_shoulders', 'bp_glutes', 'bp_legs', 'bp_abs'] }
  ],
  3: [
    { title: '推（胸肩三头）', focus: ['bp_chest', 'bp_shoulders', 'bp_triceps'] },
    { title: '拉（背二头）', focus: ['bp_back', 'bp_biceps', 'bp_forearms'] },
    { title: '腿 + 臀', focus: ['bp_legs', 'bp_glutes'] }
  ],
  4: [
    { title: '上半身 A', focus: ['bp_chest', 'bp_back', 'bp_shoulders'] },
    { title: '下半身 A', focus: ['bp_legs', 'bp_glutes', 'bp_abs'] },
    { title: '上半身 B', focus: ['bp_shoulders', 'bp_biceps', 'bp_triceps'] },
    { title: '下半身 B', focus: ['bp_glutes', 'bp_legs', 'bp_abs'] }
  ],
  5: [
    { title: '推', focus: ['bp_chest', 'bp_shoulders', 'bp_triceps'] },
    { title: '拉', focus: ['bp_back', 'bp_biceps'] },
    { title: '腿', focus: ['bp_legs', 'bp_glutes'] },
    { title: '上半身', focus: ['bp_chest', 'bp_back', 'bp_shoulders'] },
    { title: '核心 + 臀', focus: ['bp_abs', 'bp_glutes'] }
  ],
  6: [
    { title: '推 A', focus: ['bp_chest', 'bp_shoulders'] },
    { title: '拉 A', focus: ['bp_back', 'bp_biceps'] },
    { title: '腿 A', focus: ['bp_legs', 'bp_glutes'] },
    { title: '推 B', focus: ['bp_shoulders', 'bp_triceps'] },
    { title: '拉 B', focus: ['bp_back', 'bp_forearms'] },
    { title: '腿 B', focus: ['bp_glutes', 'bp_legs', 'bp_abs'] }
  ]
};

const SET_REP: Record<GoalType, { sets: number; reps: string; restSec: number }> = {
  lose: { sets: 3, reps: '12-15', restSec: 60 },
  gain: { sets: 4, reps: '8-10', restSec: 120 },
  build_muscle: { sets: 4, reps: '8-12', restSec: 90 },
  maintain: { sets: 3, reps: '10-12', restSec: 90 }
};

const DIFFICULTY_RANK: Record<string, number> = { beginner: 1, intermediate: 2, advanced: 3 };

function rankOf(level: string): number {
  return DIFFICULTY_RANK[level] ?? 2;
}

/**
 * 生成一周训练计划。
 * @param exercises 动作库（通常来自 SQLite；这里只要求最小字段，方便单测）
 */
export function generateWorkoutPlan(input: {
  goal: GoalType;
  daysPerWeek: number;
  level: 'beginner' | 'intermediate' | 'advanced';
  exercises: ExerciseRow[];
  exercisesPerDay?: number;
  startDay?: number; // 1=周一
}): GeneratedPlan {
  const days = Math.min(6, Math.max(2, Math.round(input.daysPerWeek)));
  const split = SPLITS[days] ?? SPLITS[3]!;
  const perDay = input.exercisesPerDay ?? (days <= 3 ? 6 : 5);
  const maxRank = rankOf(input.level);
  const sets = SET_REP[input.goal];
  const notes: string[] = [];

  const strength = input.exercises.filter((e) => (e.training_type ?? 'strength') === 'strength');
  const warmups = input.exercises.filter((e) => e.training_type === 'warm_up');
  const stretches = input.exercises.filter((e) => e.training_type === 'stretch_relax');

  const eligible = strength.filter((e) => rankOf(e.difficulty ?? 'intermediate') <= maxRank);
  if (eligible.length === 0) {
    notes.push('动作库里没有符合当前水平的动作，已退回全部力量动作');
  }
  const pool = eligible.length > 0 ? eligible : strength;

  const used = new Set<number>();
  const daysOut: PlanDay[] = [];
  const usedFocus = new Set<string>();

  for (let i = 0; i < 7; i += 1) {
    const dayIndex = i + 1;
    const splitIdx = (dayIndex - 1) % days;
    const isTrain = dayIndex <= days; // 训练日排在周初，其余是休息日（可选）
    if (!isTrain) {
      daysOut.push({
        dayIndex,
        kind: 'rest',
        title: '休息日',
        focus: [],
        exercises: [],
        estimatedMinutes: 0
      });
      continue;
    }
    const conf = split[splitIdx]!;
    const picked: PlanExercise[] = [];
    const focusSet = new Set(conf.focus);

    // 先把这一天的目标部位用完，再补不重复的其它力量动作
    const primary = pool.filter((e) => (e.body_parts ?? '').split(';').some((bp) => focusSet.has(bp)));
    const secondary = pool.filter((e) => !primary.includes(e));
    for (const source of [primary, secondary]) {
      for (const ex of source) {
        if (picked.length >= perDay) break;
        if (used.has(ex.id)) continue;
        picked.push({
          exerciseId: ex.id,
          name: ex.name_zh,
          sets: sets.sets,
          reps: sets.reps,
          restSec: sets.restSec,
          equipment: ex.equipment ?? null
        });
        used.add(ex.id);
      }
    }

    // 动作库小的时候会先用光不重复的动作：这时允许复用已有动作，保证每天至少 3 个
    let reused = false;
    if (picked.length < 3) {
      for (const ex of pool) {
        if (picked.length >= Math.max(3, perDay)) break;
        if (picked.some((p) => p.exerciseId === ex.id)) continue;
        picked.push({
          exerciseId: ex.id,
          name: ex.name_zh,
          sets: sets.sets,
          reps: sets.reps,
          restSec: sets.restSec,
          equipment: ex.equipment ?? null
        });
        reused = true;
      }
    }
    if (reused || picked.length < perDay) {
      notes.push(`动作库偏小：「${conf.title}」只有 ${picked.length} 个动作可用，已复用或省略，建议扩充动作库或降低每周天数`);
    }

    const warm = warmups.find((w) => !picked.some((p) => p.exerciseId === w.id));
    if (warm) {
      picked.unshift({
        exerciseId: warm.id,
        name: `${warm.name_zh}（热身）`,
        sets: 1,
        reps: '5 分钟',
        restSec: 0,
        equipment: warm.equipment ?? null
      });
    }
    const stretch = stretches.find((s) => !picked.some((p) => p.exerciseId === s.id));
    if (stretch) {
      picked.push({
        exerciseId: stretch.id,
        name: `${stretch.name_zh}（放松）`,
        sets: 1,
        reps: '3 分钟',
        restSec: 0,
        equipment: stretch.equipment ?? null
      });
    }

    conf.focus.forEach((f) => usedFocus.add(f));
    daysOut.push({
      dayIndex,
      kind: 'train',
      title: conf.title,
      focus: conf.focus,
      exercises: picked,
      estimatedMinutes: Math.round(
        picked.reduce((sum, e) => sum + Math.max(1, e.sets) * (0.7 + e.restSec / 120), 0) + 6
      )
    });
  }

  if (usedFocus.size < 4) notes.push('计划覆盖的部位偏少，建议增加训练天数或放宽动作库过滤');

  return {
    name: `${GOAL_LABEL[input.goal]} · 每周 ${days} 练`,
    cycleType: 'weekly',
    goal: input.goal,
    days: daysOut,
    notes
  };
}
