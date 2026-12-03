/** 训练计划 / 训练记录的读写 */
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from '../client.ts';
import { libraryRows } from './exercises.ts';
import { generateWorkoutPlan, type GoalType, type GeneratedPlan } from '../../domain/planner.ts';

export type PlanRow = {
  id: number;
  name: string;
  status: string;
  cycle_type: string;
  days_json: string;
  goal: string | null;
  created_at: string;
};

export function activePlan(db: DatabaseSync = getDb()): PlanRow | null {
  const row = db
    .prepare("SELECT * FROM workout_plans WHERE status = 'active' ORDER BY id DESC LIMIT 1")
    .get() as PlanRow | undefined;
  return row ?? null;
}

export function getPlan(id: number, db: DatabaseSync = getDb()): PlanRow | null {
  const row = db.prepare('SELECT * FROM workout_plans WHERE id = ?').get(id) as PlanRow | undefined;
  return row ?? null;
}

export function createGeneratedPlan(
  input: { daysPerWeek: number; level: 'beginner' | 'intermediate' | 'advanced'; goal: GoalType; replaceActive?: boolean },
  db: DatabaseSync = getDb()
): { plan: GeneratedPlan; id: number } {
  const plan = generateWorkoutPlan({
    goal: input.goal,
    daysPerWeek: input.daysPerWeek,
    level: input.level,
    exercises: libraryRows(db)
  });
  if (input.replaceActive !== false) {
    db.prepare("UPDATE workout_plans SET status = 'ended' WHERE status = 'active'").run();
  }
  const info = db
    .prepare('INSERT INTO workout_plans (name, status, cycle_type, days_json, goal) VALUES (?,?,?,?,?)')
    .run(plan.name, 'active', plan.cycleType, JSON.stringify(plan.days), plan.goal);
  return { plan, id: Number(info.lastInsertRowid) };
}

export function setPlanStatus(id: number, status: 'active' | 'paused' | 'ended', db: DatabaseSync = getDb()): void {
  if (status === 'active') db.prepare("UPDATE workout_plans SET status = 'paused' WHERE status = 'active'").run();
  db.prepare('UPDATE workout_plans SET status = ? WHERE id = ?').run(status, id);
}

export type SetRow = {
  exerciseId: number;
  exerciseName: string;
  setIndex: number;
  weightKg: number;
  reps: number;
  done: boolean;
};

export type SessionRow = {
  id: number;
  date: string;
  plan_id: number | null;
  day_index: number | null;
  title: string | null;
  started_at: string;
  ended_at: string | null;
  intensity: number | null;
  volume_kg: number;
  sets_json: string | null;
  notes: string | null;
};

export function createSession(
  input: {
    date: string;
    planId?: number | null;
    dayIndex?: number | null;
    title?: string | null;
    startedAt?: string;
    endedAt?: string | null;
    intensity?: number | null;
    sets: SetRow[];
    notes?: string | null;
  },
  db: DatabaseSync = getDb()
): SessionRow {
  const volume = input.sets.reduce((s, x) => s + (x.done ? x.weightKg * x.reps : 0), 0);
  const info = db
    .prepare(`
      INSERT INTO workout_sessions (date, plan_id, day_index, title, started_at, ended_at, intensity, volume_kg, sets_json, notes)
      VALUES (?,?,?,?,?,?,?,?,?,?)
    `)
    .run(
      input.date,
      input.planId ?? null,
      input.dayIndex ?? null,
      input.title ?? null,
      input.startedAt ?? new Date().toISOString(),
      input.endedAt ?? null,
      input.intensity ?? null,
      Math.round(volume),
      JSON.stringify(input.sets),
      input.notes ?? null
    );
  return db.prepare('SELECT * FROM workout_sessions WHERE id = ?').get(Number(info.lastInsertRowid)) as SessionRow;
}

export function listSessions(limit = 20, db: DatabaseSync = getDb()): SessionRow[] {
  return db.prepare('SELECT * FROM workout_sessions ORDER BY date DESC, id DESC LIMIT ?').all(limit) as SessionRow[];
}

export function sessionStats(db: DatabaseSync = getDb()): {
  thisWeek: number;
  thisMonth: number;
  totalVolume: number;
  streakDays: number;
} {
  const now = new Date();
  const monday = new Date(now);
  const day = now.getDay();
  monday.setDate(now.getDate() + (day === 0 ? -6 : 1 - day));
  const mondayIso = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(
    monday.getDate()
  ).padStart(2, '0')}`;
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

  const thisWeek = (db.prepare('SELECT count(*) AS c FROM workout_sessions WHERE date >= ?').get(mondayIso) as { c: number }).c;
  const thisMonth = (db.prepare('SELECT count(*) AS c FROM workout_sessions WHERE date >= ?').get(monthStart) as { c: number }).c;
  const totalVolume = (db.prepare('SELECT coalesce(sum(volume_kg),0) AS v FROM workout_sessions').get() as { v: number }).v;
  const dates = db.prepare('SELECT DISTINCT date FROM workout_sessions ORDER BY date DESC LIMIT 60').all() as Array<{ date: string }>;

  let streak = 0;
  const set = new Set(dates.map((d) => d.date));
  const cursor = new Date();
  for (let i = 0; i < 60; i += 1) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
    if (set.has(key)) streak += 1;
    else if (i > 0) break;
    cursor.setDate(cursor.getDate() - 1);
  }
  return { thisWeek, thisMonth, totalVolume: Math.round(totalVolume), streakDays: streak };
}
