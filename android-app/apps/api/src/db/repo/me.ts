/** 用户资料与目标 */
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from '../client.ts';
import {
  ageFromBirthday,
  computeTargets,
  type ActivityLevel,
  type Gender,
  type GoalType
} from '../../domain/planner.ts';

export type UserRow = {
  id: number;
  nickname: string | null;
  gender: Gender | null;
  birthday: string | null;
  height_cm: number | null;
  weight_kg: number | null;
  activity_level: ActivityLevel | null;
  goal_type: GoalType | null;
  target_weight_kg: number | null;
  speed_kg_week: number | null;
  calorie_goal: number | null;
  protein_goal_g: number | null;
  fat_goal_g: number | null;
  carb_goal_g: number | null;
  water_goal_ml: number | null;
  step_goal: number | null;
  display_calories: number;
  home_mode: string;
  language: string;
  units_json: string;
};

export function getUser(db: DatabaseSync = getDb()): UserRow {
  const row = db.prepare('SELECT * FROM users WHERE id = 1').get() as UserRow | undefined;
  if (row) return row;
  db.prepare("INSERT INTO users (id, nickname) VALUES (1, 'YS')").run();
  return db.prepare('SELECT * FROM users WHERE id = 1').get() as UserRow;
}

export type UserPatch = Partial<{
  nickname: string;
  gender: Gender;
  birthday: string;
  height_cm: number;
  weight_kg: number;
  activity_level: ActivityLevel;
  goal_type: GoalType;
  target_weight_kg: number;
  speed_kg_week: number;
  water_goal_ml: number;
  step_goal: number;
  display_calories: number;
  home_mode: 'eaten' | 'remaining';
  language: string;
}>;

export function updateUser(patch: UserPatch, db: DatabaseSync = getDb()): UserRow {
  const allowed: Array<keyof UserPatch> = [
    'nickname', 'gender', 'birthday', 'height_cm', 'weight_kg', 'activity_level', 'goal_type',
    'target_weight_kg', 'speed_kg_week', 'water_goal_ml', 'step_goal', 'display_calories', 'home_mode', 'language'
  ];
  const sets: string[] = [];
  const args: Array<string | number> = [];
  for (const key of allowed) {
    if (patch[key] === undefined) continue;
    sets.push(`${key} = ?`);
    args.push(patch[key]);
  }
  if (sets.length > 0) {
    db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = 1`).run(...args);
  }
  return getUser(db);
}

export type TargetsView = {
  calorieGoal: number;
  proteinG: number;
  fatG: number;
  carbG: number;
  bmr: number;
  tdee: number;
  clamped: boolean;
  notes: string[];
  basis: { age: number; heightCm: number; weightKg: number; activityLevel: string; goalType: string; speed: number };
};

/** 按当前档案重算热量与宏量目标，并写回 users */
export function recomputeTargets(db: DatabaseSync = getDb()): TargetsView {
  const u = getUser(db);
  const birthday = u.birthday ?? '1996-05-20';
  const age = ageFromBirthday(birthday);
  const t = computeTargets({
    gender: u.gender ?? 'female',
    age,
    heightCm: u.height_cm ?? 165,
    weightKg: u.weight_kg ?? 58,
    activityLevel: u.activity_level ?? 'moderate',
    goalType: u.goal_type ?? 'lose',
    speedKgWeek: u.speed_kg_week ?? 0.5
  });
  db.prepare(
    'UPDATE users SET calorie_goal = ?, protein_goal_g = ?, fat_goal_g = ?, carb_goal_g = ? WHERE id = 1'
  ).run(t.calorieGoal, t.proteinG, t.fatG, t.carbG);
  return {
    calorieGoal: t.calorieGoal,
    proteinG: t.proteinG,
    fatG: t.fatG,
    carbG: t.carbG,
    bmr: t.bmr,
    tdee: t.tdee,
    clamped: t.clamped,
    notes: t.notes,
    basis: {
      age,
      heightCm: u.height_cm ?? 165,
      weightKg: u.weight_kg ?? 58,
      activityLevel: u.activity_level ?? 'moderate',
      goalType: u.goal_type ?? 'lose',
      speed: u.speed_kg_week ?? 0.5
    }
  };
}
